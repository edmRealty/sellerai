import { NextResponse } from "next/server";
import { streetViewKey, streetViewStaticUrl } from "@/lib/street-view";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    guardRateLimit({ bucket: "street-view", id: getClientId(req), maxCalls: 20, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ mode: "placeholder", error: "rate_limited" }, { status: 429, headers });
    }
    throw error;
  }
  const url = new URL(req.url);
  const address = url.searchParams.get("address")?.trim() || "";
  const imageUrl = streetViewStaticUrl(address, streetViewKey());
  if (!imageUrl) return NextResponse.json({ mode: "placeholder" });
  if (url.searchParams.get("image") !== "1") return NextResponse.json({ mode: "streetview" });
  try {
    const upstream = await fetch(imageUrl, { signal: AbortSignal.timeout(8000) });
    if (!upstream.ok) return NextResponse.json({ mode: "placeholder" });
    const bytes = await upstream.arrayBuffer();
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) return NextResponse.json({ mode: "placeholder" });
    return new NextResponse(bytes, {
      headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=86400" }
    });
  } catch {
    return NextResponse.json({ mode: "placeholder" });
  }
}
