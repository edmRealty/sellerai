import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { RateLimitError, getCache, getClientId, guardRateLimit, hashString, setCache, withInFlight } from '@/lib/api-safety';
import {
    MAINTENANCE_MESSAGE,
    isAiServiceDownError,
    isMaintenanceError,
    notifyAdminAiIssue
} from '@/lib/ai-service-health';

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2026-10-22 truthfulness rewrite:
// - Comparable sales come ONLY from RentCast (a real data provider). The AI
//   models no longer invent comps, sold dates, or neighbor addresses, and
//   nothing fabricated is shown as a sale.
// - The hidden 1.25x markup on estimates is gone. Numbers shown are the
//   numbers computed.
// - When no live comp data is available, the result is clearly labeled a
//   modeled estimate and ships zero comp cards.

const geminiApiKey = process.env.GEMINI_API_KEY || '';
const openaiApiKey = process.env.OPENAI_API_KEY || '';
const grokApiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY || "";
const grokApiUrl = process.env.XAI_API_URL || process.env.GROK_API_URL || "https://api.x.ai/v1/chat/completions";
const grokModel = process.env.XAI_MODEL || process.env.GROK_MODEL || "grok-4.7";
const genAI = new GoogleGenerativeAI(geminiApiKey);
const geminiModel = process.env.GEMINI_MODEL || "gemini-1.5-flash";
const rentcastApiKey = process.env.RENTCAST_API_KEY || "";
const rentcastBaseUrl = (process.env.RENTCAST_API_BASE_URL || "https://api.rentcast.io/v1").replace(/\/$/, "");
const AI_FREE_MODE = String(process.env.AI_FREE_MODE || "").toLowerCase() === "true";
const RATE_WINDOW_MS = Number(process.env.AI_RATE_WINDOW_MS) || 60_000;
const RATE_BLOCK_MS = Number(process.env.AI_RATE_BLOCK_MS) || 5 * 60_000;
const VALUATION_MAX = Number(process.env.AI_VALUATION_MAX_CALLS) || 6;
const OPENAI_MAX = Number(process.env.AI_OPENAI_MAX_CALLS) || 6;
const GEMINI_MAX = Number(process.env.AI_GEMINI_MAX_CALLS) || 6;
const GROK_MAX = Number(process.env.AI_GROK_MAX_CALLS) || 6;
const CACHE_TTL_MS = Number(process.env.AI_CACHE_TTL_MS) || 24 * 60 * 60 * 1000;
const AI_PROVIDER_TIMEOUT_MS = Number(process.env.AI_PROVIDER_TIMEOUT_MS) || 10_000;
const CACHE_VERSION = "2026-10-22-truthful-1";

interface PropertyDetails {
    propertyType?: "residential" | "commercial" | "industrial" | "lot";
    squareFeet?: number;
    yearBuilt?: number;
    bedrooms?: number;
    bathrooms?: number;
    condition?: string;
    features?: string[];
}

interface CensusSnapshot {
    stateName?: string;
    countyName?: string;
    tractName?: string;
    stateFips?: string;
    countyFips?: string;
    tractCode?: string;
    acs?: Record<string, number | null | undefined>;
}

const ZIP_TIERS: Record<string, number> = {
    '19118': 400, '19119': 320, '19035': 380, '19041': 350,
    '19147': 280, '19123': 275, '19146': 270, '19130': 290,
    '19139': 250, '19104': 180, '19401': 160, '19121': 150,
    '19006': 280, '19132': 150
};

function getStringHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return Math.abs(hash);
}

const roundToThousand = (value: number) => Math.round(value / 1000) * 1000;
const averageNumbers = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const safeNumber = (value: any, fallback = 0) => {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
};
const toEstimate = (value: any) => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num : null;
};

/** Deterministic local heuristic — labeled as a model, never as market data. */
function generateHeuristicEstimate(address: string, details: PropertyDetails = {}): number {
    const hash = getStringHash(address.toLowerCase().trim());
    const zipMatch = address.match(/\b19\d{3}\b/);
    const zip = zipMatch ? zipMatch[0] : '';
    let basePps = 215;
    if (ZIP_TIERS[zip]) {
        basePps = ZIP_TIERS[zip] + ((hash % 15) - 7);
    } else {
        const locationMod = (hash % 100) / 100;
        if (address.match(/(Philadelphia|Phila)/i)) basePps = 180 + (locationMod * 100);
        else if (address.match(/(Ave|St|Rd|Lane)/i)) basePps = 220 + (locationMod * 100);
        else basePps = 200 + (locationMod * 50);
    }
    let sqft = details.squareFeet || 1600;
    if (sqft < 1200) basePps *= 1.1;
    if (sqft > 3000) basePps *= 0.9;
    const bedBonus = (details.bedrooms || 3) * 10000;
    let rawPrice = (sqft * basePps) + bedBonus;
    if (details.yearBuilt) {
        if (details.yearBuilt < 1950) rawPrice *= 0.95;
        else if (details.yearBuilt > 2010) rawPrice *= 1.15;
    }
    switch (details.condition) {
        case 'new': rawPrice *= 1.15; break;
        case 'great': rawPrice *= 1.10; break;
        case 'fair': rawPrice *= 0.90; break;
        case 'fixer': rawPrice *= 0.75; break;
        case 'rehab': rawPrice *= 0.50; break;
    }
    if (Array.isArray(details.features)) {
        details.features.forEach(feat => {
            const f = feat.toLowerCase();
            if (f.includes('central air')) rawPrice += 20000;
            else if (f.includes('deck') || f.includes('patio')) rawPrice += 5000;
            else if (f.includes('recently renovated')) rawPrice += 25000;
            else if (f.includes('updated kitchen')) rawPrice += 18000;
            else if (f.includes('updated bathroom')) rawPrice += 12000;
            else if (f.includes('hardwood')) rawPrice += 7000;
            else if (f.includes('garage')) rawPrice += f.includes('detached') ? 15000 : 12000;
            else if (f.includes('basement') && f.includes('finished')) rawPrice += 15000;
            else if (f.includes('pool') || f.includes('hot tub')) rawPrice += 8000;
            else if (f.includes('sunroom')) rawPrice += 6000;
            else if (f.includes('fireplace')) rawPrice += 3000;
            else if (f.includes('driveway') || f.includes('parking')) rawPrice += 5000;
        });
    }
    return roundToThousand(rawPrice);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = AI_PROVIDER_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function withProviderTimeout<T>(promise: Promise<T>, provider: string, timeoutMs = AI_PROVIDER_TIMEOUT_MS) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${provider} request timed out.`)), timeoutMs);
        });
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

type RentCastComp = {
    address: string;
    price: number;
    sqft?: number;
    beds?: number;
    baths?: number;
    distanceMiles?: number;
    listedDate?: string;
    correlation?: number;
    source: "RentCast";
};

type RentCastValue = {
    price: number | null;
    rangeLow: number | null;
    rangeHigh: number | null;
    comps: RentCastComp[];
};

/** Live value + comparables from RentCast. Null when unconfigured/unavailable. */
async function fetchRentCastValue(address: string, details: PropertyDetails): Promise<RentCastValue | null> {
    if (!rentcastApiKey || !address) return null;
    try {
        const params = new URLSearchParams({ address, compCount: "8" });
        if (details.squareFeet) params.set("squareFootage", String(details.squareFeet));
        if (details.bedrooms) params.set("bedrooms", String(details.bedrooms));
        if (details.bathrooms) params.set("bathrooms", String(details.bathrooms));
        const response = await fetchWithTimeout(`${rentcastBaseUrl}/avm/value?${params}`, {
            headers: { Accept: "application/json", "X-Api-Key": rentcastApiKey }
        }, 12_000);
        if (!response.ok) return null;
        const payload = await response.json();
        const comps: RentCastComp[] = (Array.isArray(payload?.comparables) ? payload.comparables : [])
            .map((comp: any): RentCastComp => ({
                address: String(comp?.formattedAddress || comp?.address || "").trim(),
                price: safeNumber(comp?.price, 0),
                sqft: safeNumber(comp?.squareFootage, 0) || undefined,
                beds: safeNumber(comp?.bedrooms, 0) || undefined,
                baths: safeNumber(comp?.bathrooms, 0) || undefined,
                distanceMiles: Number.isFinite(Number(comp?.distance)) ? Number(Number(comp.distance).toFixed(2)) : undefined,
                listedDate: typeof comp?.listedDate === "string" ? comp.listedDate.slice(0, 10) : undefined,
                correlation: Number.isFinite(Number(comp?.correlation)) ? Number(comp.correlation) : undefined,
                source: "RentCast"
            }))
            .filter((comp: RentCastComp) => comp.address && comp.price > 0)
            .slice(0, 8);
        return {
            price: toEstimate(payload?.price),
            rangeLow: toEstimate(payload?.priceRangeLow),
            rangeHigh: toEstimate(payload?.priceRangeHigh),
            comps
        };
    } catch (error) {
        console.warn("RentCast AVM lookup failed:", (error as any)?.message || error);
        return null;
    }
}

const extractJson = (text: string) => {
    if (!text) return null;
    const match = text.match(/\{[\s\S]*\}/);
    try {
        return JSON.parse(match ? match[0] : text);
    } catch {
        return null;
    }
};

export async function POST(request: Request) {
    let address = "";
    let details: PropertyDetails = {};
    let census: CensusSnapshot | null = null;
    try {
        const body = await request.json();
        address = body?.address || "";
        details = body?.details || {};
        census = body?.census || null;
    } catch {
        // Continue with defaults
    }

    const clientId = getClientId(request);
    try {
        guardRateLimit({
            bucket: "valuation",
            id: clientId,
            maxCalls: VALUATION_MAX,
            windowMs: RATE_WINDOW_MS,
            blockMs: RATE_BLOCK_MS
        });
    } catch (error) {
        const retryAfterMs = error instanceof RateLimitError ? error.retryAfterMs : RATE_BLOCK_MS;
        return NextResponse.json(
            { error: "Valuation temporarily paused due to high usage. Please retry shortly." },
            { status: 429, headers: { "Retry-After": String(Math.ceil(retryAfterMs / 1000)) } }
        );
    }

    const cacheKey = `valuation:${CACHE_VERSION}:${hashString(JSON.stringify({ address, details, census }))}`;
    const cached = getCache<any>(cacheKey);
    if (cached) {
        return NextResponse.json({ ...cached, cached: true });
    }

    try {
        const payload = await withInFlight(cacheKey, async () => {
            const warnings: string[] = [];
            const cleanDetails: PropertyDetails = {
                ...details,
                squareFeet: (details as any)?.squareFeet || (details as any)?.sqft || 0
            };
            const propertyType = cleanDetails.propertyType || "residential";
            const sqft = cleanDetails.squareFeet || 1600;

            // --- Baseline modeled estimate (never presented as a sale) ---
            const heuristicEstimate = generateHeuristicEstimate(address || "Unknown", cleanDetails);
            const censusValue = toEstimate(census?.acs?.median_home_value);
            const modeledEstimate = (() => {
                if (propertyType === "industrial") return roundToThousand((sqft || 5000) * 120);
                if (propertyType === "commercial") return roundToThousand((sqft || 3000) * 180);
                if (censusValue) {
                    const scaler = Math.min(1.35, Math.max(0.75, sqft / 1800));
                    return roundToThousand((roundToThousand(censusValue * scaler) * 0.35) + (heuristicEstimate * 0.65));
                }
                return heuristicEstimate;
            })();

            // --- AI value opinions (clearly labeled, no invented comps) ---
            const opinionPrompt = `
You are asked for a rough value OPINION for the ${propertyType} property at "${address}".
Do NOT invent comparable sales, addresses, or dates. Do not browse the web.
Base the opinion only on the facts below and general knowledge of the area.

PROPERTY DETAILS:
${JSON.stringify(cleanDetails, null, 2)}

LOCAL CENSUS SNAPSHOT (if available):
${JSON.stringify(census || {}, null, 2)}

Return ONLY JSON: { "marketValue": number, "valueDrivers": ["string"], "notes": "string" }
`;

            const callGemini = async () => {
                if (AI_FREE_MODE || !geminiApiKey) return null;
                try {
                    guardRateLimit({ bucket: "gemini", id: clientId, maxCalls: GEMINI_MAX, windowMs: RATE_WINDOW_MS, blockMs: RATE_BLOCK_MS });
                    const model = genAI.getGenerativeModel({ model: geminiModel });
                    const result = await withProviderTimeout(model.generateContent(opinionPrompt), "Gemini");
                    return extractJson((await result.response).text());
                } catch (error) {
                    if (isAiServiceDownError(error)) {
                        await notifyAdminAiIssue({ provider: "Gemini", route: "POST /api/valuation", address, error });
                    }
                    warnings.push("Gemini opinion unavailable.");
                    return null;
                }
            };

            const callOpenAI = async () => {
                if (AI_FREE_MODE || !openaiApiKey) return null;
                try {
                    guardRateLimit({ bucket: "openai", id: clientId, maxCalls: OPENAI_MAX, windowMs: RATE_WINDOW_MS, blockMs: RATE_BLOCK_MS });
                    const response = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
                        method: "POST",
                        headers: { "Authorization": `Bearer ${openaiApiKey}`, "Content-Type": "application/json" },
                        body: JSON.stringify({
                            model: "gpt-4o-mini",
                            temperature: 0.2,
                            response_format: { type: "json_object" },
                            messages: [
                                { role: "system", content: "Return only valid JSON. Use the requested schema." },
                                { role: "user", content: opinionPrompt }
                            ]
                        })
                    });
                    if (!response.ok) throw new Error(`OpenAI error: ${await response.text()}`);
                    const data = await response.json();
                    return extractJson(data?.choices?.[0]?.message?.content || "");
                } catch (error) {
                    if (isAiServiceDownError(error)) {
                        await notifyAdminAiIssue({ provider: "OpenAI", route: "POST /api/valuation", address, error });
                    }
                    warnings.push("OpenAI opinion unavailable.");
                    return null;
                }
            };

            const callGrok = async () => {
                if (AI_FREE_MODE || !grokApiKey || !grokModel) return null;
                try {
                    guardRateLimit({ bucket: "grok", id: clientId, maxCalls: GROK_MAX, windowMs: RATE_WINDOW_MS, blockMs: RATE_BLOCK_MS });
                    const response = await fetchWithTimeout(grokApiUrl, {
                        method: "POST",
                        headers: { "Authorization": `Bearer ${grokApiKey}`, "Content-Type": "application/json" },
                        body: JSON.stringify({
                            model: grokModel,
                            temperature: 0.2,
                            response_format: { type: "json_object" },
                            messages: [
                                { role: "system", content: "Return only valid JSON. Use the requested schema." },
                                { role: "user", content: opinionPrompt }
                            ]
                        })
                    });
                    if (!response.ok) throw new Error(`Grok error: ${await response.text()}`);
                    const data = await response.json();
                    return extractJson(data?.choices?.[0]?.message?.content || data?.output || data?.content || "");
                } catch (error) {
                    if (isAiServiceDownError(error)) {
                        await notifyAdminAiIssue({ provider: "Grok", route: "POST /api/valuation", address, error });
                    }
                    warnings.push("Grok opinion unavailable.");
                    return null;
                }
            };

            const [rentcast, geminiResult, openaiResult, grokResult] = await Promise.all([
                propertyType === "residential" ? fetchRentCastValue(address, cleanDetails) : Promise.resolve(null),
                callGemini(),
                callOpenAI(),
                callGrok()
            ]);

            const geminiEstimate = toEstimate(geminiResult?.marketValue);
            const openaiEstimate = toEstimate(openaiResult?.marketValue);
            const grokEstimate = toEstimate(grokResult?.marketValue);
            const opinionEstimates = [geminiEstimate, openaiEstimate, grokEstimate].filter((v): v is number => !!v);

            const comps = rentcast?.comps ?? [];
            const hasLiveData = Boolean(rentcast && (rentcast.price || comps.length >= 3));

            let suggested: number;
            let rangeLow: number;
            let rangeHigh: number;
            let basis: "live_comps" | "modeled";

            if (hasLiveData && rentcast) {
                basis = "live_comps";
                const compPrices = comps.map((comp) => comp.price).filter((price) => price > 0);
                suggested = roundToThousand(rentcast.price ?? averageNumbers(compPrices));
                rangeLow = roundToThousand(rentcast.rangeLow ?? Math.min(...(compPrices.length ? compPrices : [suggested])));
                rangeHigh = roundToThousand(rentcast.rangeHigh ?? Math.max(...(compPrices.length ? compPrices : [suggested])));
            } else {
                basis = "modeled";
                const estimates = [...opinionEstimates, modeledEstimate];
                const center = averageNumbers(estimates);
                suggested = roundToThousand(center);
                const spread = Math.max(15000, roundToThousand(center * 0.1));
                rangeLow = roundToThousand(Math.min(...estimates, center - spread));
                rangeHigh = roundToThousand(Math.max(...estimates, center + spread));
                if (propertyType === "residential") {
                    warnings.push(rentcastApiKey
                        ? "Live comp data was unavailable for this address; this is a modeled estimate."
                        : "Live comp data is not configured; this is a modeled estimate.");
                }
            }
            if (rangeLow > rangeHigh) [rangeLow, rangeHigh] = [rangeHigh, rangeLow];
            suggested = Math.min(rangeHigh, Math.max(rangeLow, suggested));

            const valueDrivers = [geminiResult, grokResult, openaiResult]
                .find((result) => Array.isArray(result?.valueDrivers) && result.valueDrivers.length)?.valueDrivers;
            const providerNotes = [geminiResult?.notes, grokResult?.notes, openaiResult?.notes]
                .find((note) => typeof note === "string" && note.trim());

            const reportLines: string[] = basis === "live_comps"
                ? [
                    "How this range was set",
                    "The range comes from a live automated valuation (RentCast) with the comparable listings shown below.",
                    "This is a working pricing input, not an appraisal. Your agent reviews it before anything is listed."
                ]
                : [
                    "How this range was set",
                    "No live comparable data was available for this address, so this range is a modeled estimate from property facts, local price-per-square-foot patterns, census data, and AI model opinions.",
                    "No comparable sales are shown because none were verified. This is not an appraisal — your agent will review real comparables with you."
                ];
            if (Array.isArray(valueDrivers) && valueDrivers.length) {
                reportLines.push(`AI-noted value drivers (opinions, verify with your agent): ${valueDrivers.slice(0, 4).map(String).join("; ")}`);
            }
            if (providerNotes) {
                reportLines.push(`AI commentary: ${String(providerNotes).slice(0, 400)}`);
            }

            const responsePayload = {
                suggested,
                rangeLow,
                rangeHigh,
                basis,
                geminiEstimate,
                openaiEstimate,
                grokEstimate,
                manusEstimate: null,
                freeEstimate: modeledEstimate,
                reportLines,
                report: reportLines.join("\n"),
                comps,
                compsSource: hasLiveData ? "RentCast" : null,
                rentalComps: [],
                market: null,
                replacementExamples: [],
                warnings
            };

            setCache(cacheKey, responsePayload, CACHE_TTL_MS);
            return responsePayload;
        });
        return NextResponse.json(payload);
    } catch (error) {
        if (isMaintenanceError(error)) {
            return NextResponse.json({ error: MAINTENANCE_MESSAGE }, { status: 503 });
        }
        console.error("Valuation route failed:", error);
        const fallbackValue = generateHeuristicEstimate(address || "Unknown", details || {});
        return NextResponse.json({
            suggested: fallbackValue,
            rangeLow: roundToThousand(fallbackValue * 0.92),
            rangeHigh: roundToThousand(fallbackValue * 1.08),
            basis: "modeled",
            geminiEstimate: null,
            openaiEstimate: null,
            grokEstimate: null,
            manusEstimate: null,
            freeEstimate: fallbackValue,
            reportLines: [
                "How this range was set",
                "Live services were unavailable, so this is a local modeled estimate from property facts only.",
                "This is not an appraisal — your agent will review real comparables with you."
            ],
            report: "Live services were unavailable, so this is a local modeled estimate from property facts only.",
            comps: [],
            compsSource: null,
            rentalComps: [],
            market: null,
            replacementExamples: [],
            warnings: ["Valuation error fallback used."]
        });
    }
}
