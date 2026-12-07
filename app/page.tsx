"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Flashlight, RefreshCw, PanelLeft, Menu, ArrowRight, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  isServerAuthAvailable,
  pullServerPaperworkIntoLocal,
  scheduleListingSync,
  sendAuthOtp,
  verifyAuthOtp
} from "@/lib/listing-sync";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { AddressArt, ContinueListing, HousePreview, JourneySidebar, ProgressMeter, StepInfo } from "@/components/seller/flow-bits";
import { AgreementWizard } from "@/components/seller/agreement-wizard";
import { PhotoStudio, type SellerPhoto } from "@/components/seller/photo-studio";
import { AddonPrompt, BrokerSend, ShowingPrep } from "@/components/seller/showing-and-broker";
import { DEFAULT_CHARGES } from "@/lib/listing-charges";
import {
  CONSUMER_NOTICE_LINE,
  ESIGN_PLAIN_HELP,
  LISTING_INTRO_LINE,
  PRICE_REASSURANCE,
  brokerFeeAmount,
  consumerNoticeVideoUrl,
  finalConsentText,
  journeyNav,
  missingBeforeBroker,
  nextRequiredAddon,
  progressForStep,
  propertyGreeting,
  stepHelp,
  youtubeEmbedUrl,
  type ListingChoices
} from "@/lib/seller-journey";
import { clientStreetViewPhoto } from "@/lib/street-view";

const APP_VERSION = "v42";
const VALUATION_CACHE_VERSION = "v43-truthful";

declare global {
  interface Window {
    google?: any;
    initGoogleAutocomplete?: () => void;
  }
}

const RES_FEATURES = [
  "Finished basement",
  "Hardwood floors",
  "Recently renovated",
  "Updated kitchen",
  "Updated bathrooms",
  "Central air",
  "Backyard",
  "Attached garage",
  "Detached garage",
  "Driveway / Parking",
  "Deck",
  "Patio / Porch",
  "Fireplace",
  "Walk-in closets",
  "Laundry room (in-unit)",
  "Pool",
  "Hot tub / spa",
  "Sunroom",
  "Mudroom",
  "Shed",
  "Smart home features",
  "Gated community",
  "EV Car Charger",
  "Solar panels"
];

const COMMERCIAL_FEATURES = [
  "Corner lot",
  "High visibility",
  "On-site parking",
  "Loading dock",
  "Freight elevator",
  "ADA compliant",
  "Sprinkler system",
  "Security system",
  "Signage opportunities",
  "Public transit access",
  "Drive-in doors",
  "Outdoor storage",
  "High ceilings",
  "Recently renovated"
];

const INDUSTRIAL_FEATURES = [
  "Dock high doors",
  "Drive-in doors",
  "Clear height 18ft+",
  "Heavy power",
  "Fenced yard",
  "Trailer parking",
  "Rail access",
  "Cold storage",
  "Sprinkler system",
  "Large yard",
  "Outdoor storage",
  "Secured access",
  "Recent roof"
];

const MULTIFAMILY_DOCS = [
  "Rent roll",
  "Current leases",
  "Pro forma",
  "Utility bills",
  "Capital improvements list",
  "HOA or condo docs (if any)"
];

const COMMERCIAL_DOCS = [
  "Rent roll",
  "Current leases",
  "Operating expenses",
  "Utility copies",
  "Pro forma or T-12",
  "Site or floor plan",
  "Environmental reports (if any)"
];

const ADDONS = [
  { id: "pro_photos", name: "Professional Photography", price: 249 },
  { id: "3d_tour", name: "3D Virtual Tour", price: 349 },
  { id: "floorplan", name: "Floor Plan", price: 129 },
  { id: "staging", name: "Virtual Staging", price: 199 },
  { id: "social", name: "Social Media Boost", price: 99 },
  { id: "video", name: "Listing Video", price: 399 }
];

const TASKS = [
  "Install lockbox",
  "Prepare for showings",
  "Yard sign (yes / no)",
  "Offers",
  "Prepare for closing",
  "Walkthrough",
  "Closing day",
  "After closing"
];

const LISTING_KEY = "seller_ai_listing";
const SESSION_KEY = "seller_ai_session_v2";
const HISTORY_KEY = "seller_ai_history";
const THEME_KEY = "seller_ai_theme";
const THEME_MODE_KEY = "seller_ai_theme_mode";
const uid = () => Math.random().toString(36).slice(2, 10);
const hashString = (input: string) => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16);
};
const VALUATION_COOLDOWN_MS = 45_000;
const MIN_VALUATION_MS = 4_000; // short, honest progress — no artificial 30s wait
const LOCAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PROPERTY_LOOKUP_CACHE_VERSION = "v5-philadelphia-opa";

type AddressSuggestion = {
  id: string;
  label: string;
  placeTypes?: string[];
};

type ListingData = {
  address: string;
  propertyLookupVersion?: string;
  propertyPhoto?: {
    url: string;
    source?: string;
    caption?: string;
    capturedAt?: string;
  };
  census?: {
    stateName?: string;
    countyName?: string;
    tractName?: string;
    stateFips?: string;
    countyFips?: string;
    tractCode?: string;
    acs?: {
      median_household_income?: number | null;
      median_home_value?: number | null;
      median_gross_rent?: number | null;
      owner_occupied?: number | null;
      renter_occupied?: number | null;
      employed?: number | null;
      unemployed?: number | null;
    };
  };
  details: {
    propertyType: "residential" | "commercial" | "industrial";
    bedrooms: number;
    bathrooms: number;
    squareFeet: number;
    yearBuilt: number;
    condition: "new" | "great" | "good" | "fair" | "fixer" | "rehab";
    features: string[];
    useType: "retail" | "office" | "industrial" | "mixed" | "flex" | "medical" | "hospitality";
    units: number;
    occupancy: "owner-occupied" | "leased" | "vacant";
    leaseType: "nnn" | "gross" | "modified" | "n/a";
    clearHeight: number;
    dockDoors: number;
  };
  valuation: {
    gemini?: number;
    openai?: number;
    grok?: number;
    manus?: number;
    free?: number;
    average?: number;
    rangeLow?: number;
    rangeHigh?: number;
    basis?: string;
    report?: string;
    comps?: {
      address: string;
      price: number;
      sqft?: number;
      soldDate?: string;
      listedDate?: string;
      correlation?: number;
      source?: string;
      beds?: number;
      baths?: number;
      daysOnMarket?: number;
      distanceMiles?: number;
      condition?: string;
      features?: string[];
      modeled?: boolean;
    }[];
    rentalComps?: {
      address: string;
      rent: number;
      sqft?: number;
      date?: string;
      leaseType?: string;
      occupancy?: string;
      termMonths?: number;
    }[];
    market?: {
      vacancyRate?: number;
      absorptionRate?: number;
      capRateRange?: string;
      avgDom?: number;
      trendNotes?: string;
      submarket?: string;
      inventoryLevel?: string;
    };
    replacementExamples?: {
      address: string;
      cost: number;
      sqft?: number;
      year?: number;
      distanceMiles?: number;
      type?: string;
    }[];
  };
  addons: string[];
  acknowledgements: {
    agency: boolean;
    fairHousing: boolean;
    mls: boolean;
    tcpa?: boolean;
  };
  listingChoices?: ListingChoices;
  addonDone?: string[];
  photoPlan?: "own" | "pro" | "";
  photoItems?: SellerPhoto[];
  photoConsent?: boolean;
  emailConfirmed?: boolean;
  showingPrepSeen?: boolean;
  finalConsent?: boolean;
  seller: {
    name: string;
    email: string;
    phone: string;
  };
  finalPrice: number | null;
  photos: string[];
  photosDeferred: boolean;
  description: string;
  signed: boolean;
  activated: boolean;
  paperwork: {
    ownerRole: "owner" | "representative" | "";
    officialOwner: boolean | null;
    mailingAddress: string;
    brokerFeeConsent: boolean | null;
    brokerFeePercent?: number;
    dualAgencyConsent: boolean | null;
    builtBefore1978: "yes" | "no" | "";
    consumerNoticeStatus: "not_sent" | "requested" | "sent" | "signed";
    consumerNoticeUrl?: string;
    consumerNoticePackageId?: string;
    consumerNoticeArchiveRef?: string;
    listingAgreementStatus: "not_sent" | "sent" | "signed";
    listingAgreementPackageId?: string;
    listingAgreementArchiveRef?: string;
    isMultiFamily: boolean;
    extraUploads: string[];
  };
};

type ChatMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
};

type ListingHistoryItem = {
  id: string;
  address: string;
  data: ListingData;
  updatedAt: number;
};

type ChatStep =
  | "intro"
  | "confirm"
  | "details"
  | "features"
  | "valuation"
  | "addons"
  | "acknowledgements"
  | "final-price"
  | "activation"
  | "ownership"
  | "consumer-notice"
  | "consumer-wait"
  | "listing-intro"
  | "listing-wizard"
  | "listing-details"
  | "dual-agency"
  | "lead-paint"
  | "listing-wait"
  | "addon-mls"
  | "addon-yard-sign"
  | "addon-lockbox"
  | "marketing-intro"
  | "photos"
  | "showing-prep"
  | "description"
  | "broker-review"
  | "dashboard";

const DEFAULT_DATA: ListingData = {
  address: "",
  propertyLookupVersion: PROPERTY_LOOKUP_CACHE_VERSION,
  census: undefined,
  details: {
    propertyType: "residential",
    bedrooms: 0,
    bathrooms: 0,
    squareFeet: 0,
    yearBuilt: 0,
    condition: "good",
    features: [],
    useType: "retail",
    units: 1,
    occupancy: "owner-occupied",
    leaseType: "n/a",
    clearHeight: 0,
    dockDoors: 0
  },
  valuation: {},
  addons: [],
  acknowledgements: {
    agency: false,
    fairHousing: false,
    mls: false
  },
  seller: {
    name: "",
    email: "",
    phone: ""
  },
  finalPrice: null,
  photos: [],
  photosDeferred: false,
  description: "",
  signed: false,
  activated: false,
  paperwork: {
    ownerRole: "",
    officialOwner: null,
    mailingAddress: "",
    brokerFeeConsent: null,
    dualAgencyConsent: null,
    builtBefore1978: "",
    consumerNoticeStatus: "not_sent",
    consumerNoticeUrl: "",
    listingAgreementStatus: "not_sent",
    isMultiFamily: false,
    extraUploads: []
  }
};

const hydrateListingData = (loaded: Partial<ListingData> | null | undefined) => {
  const merged: ListingData = {
    ...DEFAULT_DATA,
    ...(loaded || {}),
    details: {
      ...DEFAULT_DATA.details,
      ...(loaded?.details || {})
    },
    seller: {
      ...DEFAULT_DATA.seller,
      ...(loaded?.seller || {})
    },
    acknowledgements: {
      ...DEFAULT_DATA.acknowledgements,
      ...(loaded?.acknowledgements || {})
    },
    paperwork: {
      ...DEFAULT_DATA.paperwork,
      ...(loaded?.paperwork || {})
    },
    valuation: {
      ...DEFAULT_DATA.valuation,
      ...(loaded?.valuation || {})
    }
  };

  if (merged.propertyLookupVersion !== PROPERTY_LOOKUP_CACHE_VERSION) {
    return {
      ...merged,
      propertyLookupVersion: PROPERTY_LOOKUP_CACHE_VERSION,
      details: merged.details
    };
  }

  return merged;
};

const INTRO_TEXT =
  "Hi, I am Ben's online assistant, and I can take you step by step toward listing your property with Quinn & Wilson. Your listing agent is Benny Hen, Associate Broker, Pennsylvania license #AB069631.";

function TypewriterText({
  text,
  onDone
}: {
  text: string;
  onDone?: () => void;
}) {
  const [visibleText, setVisibleText] = useState("");
  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    setVisibleText("");
    let idx = 0;
    const timer = setInterval(() => {
      idx += 1;
      setVisibleText(text.slice(0, idx));
      if (idx >= text.length) {
        clearInterval(timer);
        onDoneRef.current?.();
      }
    }, 18);
    return () => clearInterval(timer);
  }, [text]);

  return (
    <p className="typewriter-text">
      {visibleText}
      {visibleText.length < text.length && <span className="typing-caret" />}
    </p>
  );
}

export default function Home() {
  const router = useRouter();
  const [view, setView] = useState<"landing" | "chat">("landing");
  const [step, setStep] = useState<ChatStep>("confirm");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [postStepMessages, setPostStepMessages] = useState<ChatMessage[]>([]);
  const [data, setData] = useState<ListingData>(DEFAULT_DATA);
  const [addressInput, setAddressInput] = useState("");
  const [listingHistory, setListingHistory] = useState<ListingHistoryItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [sideQuestion, setSideQuestion] = useState(false);
  const [valuationRunning, setValuationRunning] = useState(false);
  const [valuationLog, setValuationLog] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activationLink, setActivationLink] = useState<string | null>(null);
  const [activationCode, setActivationCode] = useState<string | null>(null);
  const [activationInput, setActivationInput] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [supabaseOtpActive, setSupabaseOtpActive] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [reportEmail, setReportEmail] = useState("");
  const [reportSending, setReportSending] = useState(false);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(252);
  const [desktopSidebarClosed, setDesktopSidebarClosed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sellerInfoAttempted, setSellerInfoAttempted] = useState(false);
  const sellerNameRef = useRef<HTMLInputElement>(null);
  const sellerEmailRef = useRef<HTMLInputElement>(null);
  const ownerAnswerRef = useRef<HTMLButtonElement>(null);
  const enrichedAddressRef = useRef("");

  useEffect(() => {
    const savedWidth = Number(localStorage.getItem("seller_sidebar_width"));
    if (savedWidth >= 220 && savedWidth <= 440) setSidebarWidth(savedWidth);
    setDesktopSidebarClosed(localStorage.getItem("seller_sidebar_closed") === "true");
  }, []);

  useEffect(() => {
    if (!data.address || enrichedAddressRef.current === data.address ||
      [data.details.bedrooms, data.details.bathrooms, data.details.squareFeet, data.details.yearBuilt].every(value => value > 0)) return;
    enrichedAddressRef.current = data.address;
    const address = data.address;
    fetch("/api/property", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) })
      .then(response => response.ok ? response.json() : null)
      .then(result => {
        if (!result?.details) return;
        setData(prev => {
          if (prev.address !== address) return prev;
          const details = { ...prev.details };
          for (const key of ["bedrooms", "bathrooms", "squareFeet", "yearBuilt"] as const) {
            if (!details[key] && result.details[key] > 0) details[key] = result.details[key];
          }
          return { ...prev, details };
        });
      }).catch(() => undefined);
  }, [data.address]);
  const [noticeRecoveryPdf, setNoticeRecoveryPdf] = useState<string | null>(null);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [showAllFeatures, setShowAllFeatures] = useState(false);
  const [consumerPdfExpanded, setConsumerPdfExpanded] = useState(false);
  const [consumerNoticeToken, setConsumerNoticeToken] = useState("");
  const [consumerNoticeSigning, setConsumerNoticeSigning] = useState(false);
  const [consumerNoticeError, setConsumerNoticeError] = useState<string | null>(null);
  const [consumerSignatureReady, setConsumerSignatureReady] = useState(false);
  const [consumerSignatureDrawing, setConsumerSignatureDrawing] = useState(false);
  const [listingAgreementExplainerOpen, setListingAgreementExplainerOpen] = useState(false);
  const [infoPrompt, setInfoPrompt] = useState<{
    id: string;
    followUp: string;
    moreDetails: string;
  } | null>(null);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [placeTypes, setPlaceTypes] = useState<string[]>([]);
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [addressSearching, setAddressSearching] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [themeMode, setThemeMode] = useState<"auto" | "manual">("auto");
  const [valuationSkipped, setValuationSkipped] = useState(false);
  const [lastValuationAt, setLastValuationAt] = useState<number | null>(null);
  const [valuationStage, setValuationStage] = useState<
    "idle" | "running" | "result" | "details" | "custom" | "reason"
  >("idle");
  const [valuationProgress, setValuationProgress] = useState(0);
  const [customPriceInput, setCustomPriceInput] = useState("");
  const [customReasonInput, setCustomReasonInput] = useState("");
  const [customPriceError, setCustomPriceError] = useState<string | null>(null);
  const [customReasonError, setCustomReasonError] = useState<string | null>(null);
  const [introComplete, setIntroComplete] = useState(false);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const consumerSignatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const consumerSignatureCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const autocompleteRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const valuationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const postStepMessagesRef = useRef<ChatMessage[]>([]);
  const previousStepRef = useRef<ChatStep | null>(null);
  const lastPromptSnapshotRef = useRef<{ step: ChatStep; prompt: string } | null>(null);
  const autocompleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autocompleteAbortRef = useRef<AbortController | null>(null);
  const hasSkippedInitialSessionSaveRef = useRef(false);
  const helpMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Supabase email links may return session tokens in the URL fragment.
    // Store that session before the visitor moves into a gated area, then
    // remove credentials from the visible URL.
    const client = getSupabaseBrowserClient();
    if (!client || typeof window === "undefined") return;
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (!accessToken || !refreshToken) {
      void client.auth.getSession();
      return;
    }
    void client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(() => {
      window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}`);
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const storedTheme = localStorage.getItem(THEME_KEY);
    const storedMode = localStorage.getItem(THEME_MODE_KEY);
    if (storedMode === "manual") {
      setThemeMode("manual");
      if (storedTheme === "dark") {
        setTheme("dark");
        document.body.classList.add("dark");
      }
      return;
    }
    setThemeMode("auto");
    const hour = new Date().getHours();
    const nextTheme = hour >= 19 || hour < 6 ? "dark" : "light";
    setTheme(nextTheme);
    if (nextTheme === "dark") {
      document.body.classList.add("dark");
    } else {
      document.body.classList.remove("dark");
    }
    localStorage.setItem(THEME_KEY, nextTheme);
    localStorage.setItem(THEME_MODE_KEY, "auto");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawSession = localStorage.getItem(SESSION_KEY);
    if (rawSession) {
      try {
        const parsed = JSON.parse(rawSession);
        const loadedData = hydrateListingData(parsed?.data);
        if (parsed?.data) setData(loadedData);
        if (parsed?.messages) setMessages(parsed.messages);
        if (parsed?.view) setView(parsed.view);
        if (parsed?.step) setStep(parsed.step);
        if (parsed?.addressInput) setAddressInput(parsed.addressInput);
      } catch {
        // ignore
      }
    } else {
      const listingRaw = localStorage.getItem(LISTING_KEY);
      if (listingRaw) {
        try {
          setData(hydrateListingData(JSON.parse(listingRaw)));
        } catch {
          // ignore
        }
      }
    }

    const historyRaw = localStorage.getItem(HISTORY_KEY);
    if (historyRaw) {
      try {
        const parsed = JSON.parse(historyRaw);
        if (Array.isArray(parsed)) {
          if (parsed.length > 0 && typeof parsed[0] === "string") {
            const normalized = parsed
              .filter((item) => typeof item === "string" && item.trim().length > 0)
              .map((address) => ({
                id: uid(),
                address,
                data: { ...DEFAULT_DATA, address },
                updatedAt: Date.now()
              }));
            setListingHistory(normalized);
          } else {
            const normalized = parsed
              .filter((item) => item && typeof item.address === "string")
              .map((item) => ({
                id: item.id || uid(),
                address: item.address,
                data: item.data
                  ? hydrateListingData({ ...item.data, address: item.address })
                  : { ...DEFAULT_DATA, address: item.address },
                updatedAt: item.updatedAt || Date.now()
              }));
            setListingHistory(normalized);
          }
        }
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hasSkippedInitialSessionSaveRef.current) {
      hasSkippedInitialSessionSaveRef.current = true;
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      data,
      messages,
      view,
      step,
      addressInput
    }));
    localStorage.setItem(LISTING_KEY, JSON.stringify(data));
    // Server persistence (no-op until Supabase is configured and the seller
    // has verified their email; localStorage stays the offline/UI cache).
    scheduleListingSync(step, data);
  }, [data, messages, view, step, addressInput]);

  // While waiting on the agent, also pull released statuses from the server
  // so approvals reach the seller across devices without a refresh. The
  // merge writes into localStorage, which the existing 2s polls pick up.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (step !== "consumer-wait" && step !== "listing-wait") return;
    pullServerPaperworkIntoLocal();
    const interval = window.setInterval(pullServerPaperworkIntoLocal, 4000);
    return () => window.clearInterval(interval);
  }, [step]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(listingHistory));
  }, [listingHistory]);

  useEffect(() => {
    if (typeof window === "undefined" || step !== "consumer-wait") return;

    const releaseIfAgentConfirmed = () => {
      try {
        const raw = localStorage.getItem(LISTING_KEY);
        if (!raw) return;
        const latest = hydrateListingData(JSON.parse(raw));
        if (latest.paperwork.consumerNoticeStatus !== "signed") return;
        if (!latest.paperwork.consumerNoticeArchiveRef) return;
        if (data.paperwork.consumerNoticeStatus === "signed") return;

        setData(latest);
        setStep("listing-intro");
        addMessage(
          "assistant",
          "Great! Your CN is received. Now let’s move on to preparing your Listing Agreement."
        );
      } catch {
        // ignore local demo sync issues
      }
    };

    releaseIfAgentConfirmed();
    const interval = window.setInterval(releaseIfAgentConfirmed, 2000);
    return () => window.clearInterval(interval);
  }, [data.paperwork.consumerNoticeStatus, step]);

  useEffect(() => {
    if (typeof window === "undefined" || step !== "listing-wait") return;

    const releaseIfListingAgreementSigned = () => {
      try {
        const raw = localStorage.getItem(LISTING_KEY);
        if (!raw) return;
        const latest = hydrateListingData(JSON.parse(raw));
        if (latest.paperwork.listingAgreementStatus !== "signed") return;
        if (!latest.paperwork.listingAgreementArchiveRef) return;
        if (data.paperwork.listingAgreementStatus === "signed") return;

        setData(latest);
        const nextAddon = nextRequiredAddon(latest.listingChoices, latest.addonDone);
        setStep(nextAddon || "marketing-intro");
        addMessage(
          "assistant",
          "Signed, thank you. The listing agreement is on file."
        );
      } catch {
        // ignore local demo sync issues
      }
    };

    releaseIfListingAgreementSigned();
    const interval = window.setInterval(releaseIfListingAgreementSigned, 2000);
    return () => window.clearInterval(interval);
  }, [data.paperwork.listingAgreementStatus, step]);

  useEffect(() => {
    if (data.seller.email && !reportEmail) {
      setReportEmail(data.seller.email);
    }
  }, [data.seller.email, reportEmail]);

  useEffect(() => {
    if (!helpMenuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (helpMenuRef.current?.contains(target)) return;
      setHelpMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [helpMenuOpen]);

  useEffect(() => {
    if (!messagesEndRef.current) return;
    messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
  }, [messages, postStepMessages, step, loading, infoPrompt]);

  useEffect(() => {
    postStepMessagesRef.current = postStepMessages;
  }, [postStepMessages]);

  useEffect(() => {
    if (step === "addons") {
      setStep("acknowledgements");
    }
  }, [step]);

  useEffect(() => {
    if (!previousStepRef.current) {
      previousStepRef.current = step;
      return;
    }
    const previousStep = previousStepRef.current;
    if (previousStep === step) return;
    const snapshot = buildStepSnapshot(previousStep);
    const queued = postStepMessagesRef.current;
    if (snapshot || queued.length > 0) {
      setMessages((prev) => [
        ...prev,
        ...(snapshot ? [{ id: uid(), role: "assistant" as const, content: snapshot }] : []),
        ...queued
      ]);
    }
    setPostStepMessages([]);
    previousStepRef.current = step;
    if (infoPrompt) {
      setInfoPrompt(null);
    }
    lastPromptSnapshotRef.current = null;
  }, [step]);

  useEffect(() => {
    if (view !== "landing") return;
    const query = addressInput.trim();
    if (autocompleteTimerRef.current) {
      clearTimeout(autocompleteTimerRef.current);
    }
    if (query.length < 3) {
      setAddressSuggestions([]);
      setMapsError(null);
      return;
    }

    autocompleteTimerRef.current = setTimeout(async () => {
      setAddressSearching(true);
      setMapsError(null);
      try {
        autocompleteAbortRef.current?.abort();
        const controller = new AbortController();
        autocompleteAbortRef.current = controller;
        const res = await fetch("/api/autocomplete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: query }),
          signal: controller.signal
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || "Address suggestions unavailable.");
        }
        const nextSuggestions = Array.isArray(payload?.results)
          ? payload.results
              .map((item: any) => ({
                id: String(item?.id || item?.label || ""),
                label: String(item?.label || ""),
                placeTypes: Array.isArray(item?.placeTypes) ? item.placeTypes.map(String).filter(Boolean) : []
              }))
              .filter((item: AddressSuggestion) => item.id && item.label)
          : [];
        setAddressSuggestions(nextSuggestions);
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setMapsError("Address suggestions unavailable.");
          setAddressSuggestions([]);
        }
      } finally {
        setAddressSearching(false);
      }
    }, 250);

    return () => {
      if (autocompleteTimerRef.current) {
        clearTimeout(autocompleteTimerRef.current);
      }
    };
  }, [addressInput, view]);

  useEffect(() => {
    if (themeMode !== "auto") return;
    const interval = setInterval(() => {
      const hour = new Date().getHours();
      const nextTheme = hour >= 19 || hour < 6 ? "dark" : "light";
      setTheme((prev) => {
        if (prev === nextTheme) return prev;
        if (nextTheme === "dark") {
          document.body.classList.add("dark");
        } else {
          document.body.classList.remove("dark");
        }
        localStorage.setItem(THEME_KEY, nextTheme);
        return nextTheme;
      });
    }, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [themeMode]);

  useEffect(() => {
    if (step !== "valuation") return;
    if (data.valuation.average) {
      setValuationStage("result");
    } else {
      setValuationStage("idle");
      setValuationProgress(0);
      setValuationLog([]);
    }
  }, [step, data.valuation.average]);

  useEffect(() => {
    if (step !== "consumer-notice") return;
    const canvas = consumerSignatureCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const width = rect.width || 420;
    const height = rect.height || 140;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#111827";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    consumerSignatureCtxRef.current = ctx;
  }, [step, consumerPdfExpanded]);

  const addMessage = (role: "assistant" | "user", content: string) => {
    setPostStepMessages((prev) => [...prev, { id: uid(), role, content }]);
  };

  const captureStepPromptSnapshot = () => {
    const prompt = getStepRepeatPrompt(step);
    if (!prompt) return;
    const last = lastPromptSnapshotRef.current;
    if (last && last.step === step && last.prompt === prompt) return;
    setPostStepMessages((prev) => [...prev, { id: uid(), role: "assistant", content: prompt }]);
    lastPromptSnapshotRef.current = { step, prompt };
  };

  const resetSession = () => {
    setView("landing");
    setStep("confirm");
    setMessages([]);
    setPostStepMessages([]);
    setData(DEFAULT_DATA);
    setAddressInput("");
    setPlaceTypes([]);
    setFeedback(null);
    setMapsError(null);
    setActivationLink(null);
    setActivationCode(null);
    setActivationInput("");
    setEmailVerified(false);
    setReportOpen(false);
    setReportMessage("");
    setReportEmail("");
    setReportSending(false);
    setAuthPromptOpen(false);
    setShowAllFeatures(false);
    setConsumerPdfExpanded(false);
    setConsumerNoticeToken("");
    setConsumerNoticeSigning(false);
    setConsumerNoticeError(null);
    setConsumerSignatureReady(false);
    setConsumerSignatureDrawing(false);
    setInfoPrompt(null);
    setValuationSkipped(false);
    setLastValuationAt(null);
    setValuationLog([]);
    setValuationRunning(false);
    setValuationStage("idle");
    setValuationProgress(0);
    setCustomPriceInput("");
    setCustomReasonInput("");
    setCustomPriceError(null);
    setCustomReasonError(null);
    setIntroComplete(false);
    if (valuationTimerRef.current) {
      clearInterval(valuationTimerRef.current);
      valuationTimerRef.current = null;
    }
    if (typeof window !== "undefined" && autocompleteRef.current) {
      const google = (window as any).google;
      if (google?.maps?.event?.clearInstanceListeners) {
        google.maps.event.clearInstanceListeners(autocompleteRef.current);
      }
      autocompleteRef.current = null;
    }
  };

  const handleNewListing = () => {
    resetSession();
    setTimeout(() => {
      addressInputRef.current?.focus();
    }, 50);
  };

  const startChatFlow = (address: string, details?: ListingData["details"]) => {
    setMessages([]);
    setPostStepMessages([]);
    setStep("intro");
    setView("chat");
    setIntroComplete(false);
    setValuationLog([]);
    setValuationRunning(false);
    setValuationSkipped(false);
  };

  const handleAddressLookup = async (overrideAddress?: string, overridePlaceTypes?: string[]) => {
    const addressToLookup = (overrideAddress ?? addressInput).trim();
    if (!addressToLookup || addressToLookup.length < 5) {
      setFeedback("Please enter a full property address.");
      return;
    }
    const lookupPlaceTypes = overridePlaceTypes ?? placeTypes;
    setLoading(true);
    setFeedback("Finding property details...");
    const lookupKey = `seller_ai_property_${PROPERTY_LOOKUP_CACHE_VERSION}_${hashString(`${addressToLookup}:${lookupPlaceTypes.join(",")}`)}`;
    const cachedLookup = (() => {
      if (typeof window === "undefined") return null;
      try {
        const raw = localStorage.getItem(lookupKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.ts || !parsed?.payload) return null;
        if (Date.now() - parsed.ts > LOCAL_CACHE_TTL_MS) {
          localStorage.removeItem(lookupKey);
          return null;
        }
        return parsed.payload;
      } catch {
        return null;
      }
    })();
    if (cachedLookup?.address && cachedLookup?.details) {
      const resolvedAddress = cachedLookup.address;
      const updatedDetails = { ...data.details, ...cachedLookup.details };
      const street = await clientStreetViewPhoto(resolvedAddress).catch(() => null);
      const nextData = {
        ...data,
        address: resolvedAddress,
        propertyLookupVersion: PROPERTY_LOOKUP_CACHE_VERSION,
        details: updatedDetails,
        census: cachedLookup.census || data.census,
        propertyPhoto: street || cachedLookup.propertyPhoto
      };
      setData(nextData);
      setAddressInput(resolvedAddress);
      setListingHistory((prev) => {
        const existing = prev.find((item) => item.address === resolvedAddress);
        const filtered = prev.filter((item) => item.address !== resolvedAddress);
        const entry = existing
          ? { ...existing, address: resolvedAddress, data: nextData, updatedAt: Date.now() }
          : { id: uid(), address: resolvedAddress, data: nextData, updatedAt: Date.now() };
        return [entry, ...filtered].slice(0, 8);
      });
      setFeedback(null);
      startChatFlow(resolvedAddress, updatedDetails);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/property", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: addressToLookup, placeTypes: lookupPlaceTypes })
      });
      const payload = await res.json();
      const resolvedAddress = payload?.address || addressInput.trim();
      const updatedDetails = payload?.details ? { ...data.details, ...payload.details } : data.details;
      const census = payload?.census || undefined;
      const street = await clientStreetViewPhoto(resolvedAddress).catch(() => null);
      const propertyPhoto = street || payload?.propertyPhoto || undefined;
      const nextData = {
        ...data,
        address: resolvedAddress,
        propertyLookupVersion: PROPERTY_LOOKUP_CACHE_VERSION,
        details: updatedDetails,
        census,
        propertyPhoto
      };
      setData(nextData);
      setAddressInput(resolvedAddress);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(lookupKey, JSON.stringify({ ts: Date.now(), payload: { address: resolvedAddress, details: updatedDetails, census, propertyPhoto } }));
        } catch {
          // ignore cache errors
        }
      }
      setListingHistory((prev) => {
        const existing = prev.find((item) => item.address === resolvedAddress);
        const filtered = prev.filter((item) => item.address !== resolvedAddress);
        const entry = existing
          ? { ...existing, address: resolvedAddress, data: nextData, updatedAt: Date.now() }
          : { id: uid(), address: resolvedAddress, data: nextData, updatedAt: Date.now() };
        return [entry, ...filtered].slice(0, 8);
      });
      await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: resolvedAddress })
      }).catch(() => null);
      setFeedback(null);
      startChatFlow(resolvedAddress, updatedDetails);
    } catch {
      setFeedback("Could not fetch details. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddressSelect = (suggestion: AddressSuggestion) => {
    const nextAddress = suggestion.label.trim();
    if (!nextAddress) return;
    const nextPlaceTypes = suggestion.placeTypes || [];
    setAddressInput(nextAddress);
    setAddressSuggestions([]);
    setMapsError(null);
    setPlaceTypes(nextPlaceTypes);
    handleAddressLookup(nextAddress, nextPlaceTypes);
  };

  useEffect(() => {
    if (!data.address) return;
    setListingHistory((prev) => {
      const index = prev.findIndex((item) => item.address === data.address);
      if (index === -1) {
        const entry: ListingHistoryItem = {
          id: uid(),
          address: data.address,
          data,
          updatedAt: Date.now()
        };
        return [entry, ...prev].slice(0, 8);
      }
      const next = [...prev];
      next[index] = { ...next[index], data, updatedAt: Date.now() };
      return next;
    });
  }, [data]);

  const openListing = (item: ListingHistoryItem, mode: "view" | "edit" = "view") => {
    const summary = getPropertySummaryText(item.data.details);
    const baseMessages: ChatMessage[] = [
      {
        id: uid(),
        role: "assistant",
        content: "Hi, I am Ben's online assistant. I can take you step by step toward listing your property with Quinn & Wilson. Your listing agent is Benny Hen, Associate Broker, Pennsylvania license #AB069631."
      },
      {
        id: uid(),
        role: "assistant",
        content: `I found ${item.address} and pulled a few initial property facts: ${summary}. Please confirm them before we continue.`
      }
    ];
    if (mode === "edit") {
      baseMessages.push({
        id: uid(),
        role: "assistant",
        content: "Update the details below — your edits override the findings."
      });
    }
    setData(item.data);
    setAddressInput(item.address);
    setMessages(baseMessages);
    setPostStepMessages([]);
    setStep(mode === "edit" ? "details" : "confirm");
    setView("chat");
    setValuationLog([]);
    setValuationRunning(false);
    setValuationStage(item.data.valuation?.average ? "result" : "idle");
    setValuationProgress(0);
  };

  const deleteListing = (id: string) => {
    setListingHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const runValuation = async (): Promise<number | null> => {
    if (!data.address) return null;
    if (valuationRunning) return null;
    if (lastValuationAt && Date.now() - lastValuationAt < VALUATION_COOLDOWN_MS) {
      setFeedback("Please wait a moment before running another valuation.");
      return null;
    }
    setLoading(true);
    setValuationRunning(true);
    setValuationStage("running");
    setValuationProgress(0);
    setFeedback("Running valuation...");
    let price: number | null = null;
    let progressInterval: ReturnType<typeof setInterval> | null = null;
    try {
      setValuationSkipped(false);
      const valuationCacheKey = `seller_ai_valuation_${VALUATION_CACHE_VERSION}_${hashString(JSON.stringify({ address: data.address, details: data.details, census: data.census }))}`;
      if (typeof window !== "undefined") {
        try {
          const cachedRaw = localStorage.getItem(valuationCacheKey);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached?.ts && cached?.payload && Date.now() - cached.ts < LOCAL_CACHE_TTL_MS) {
              const cachedPayload = cached.payload;
              price = Number(cachedPayload.suggested || cachedPayload.price) || null;
      setData((prev) => ({
        ...prev,
        valuation: {
          gemini: cachedPayload.geminiEstimate,
          openai: cachedPayload.openaiEstimate,
          grok: cachedPayload.grokEstimate,
          manus: cachedPayload.manusEstimate,
          free: cachedPayload.freeEstimate,
          average: price ?? undefined,
          rangeLow: cachedPayload.rangeLow,
          rangeHigh: cachedPayload.rangeHigh,
          basis: cachedPayload.basis,
          report: cachedPayload.report,
          comps: cachedPayload.comps || [],
          rentalComps: cachedPayload.rentalComps || [],
          market: cachedPayload.market || undefined,
          replacementExamples: cachedPayload.replacementExamples || []
        },
        finalPrice: prev.finalPrice ?? price
      }));
              setFeedback(null);
              addMessage("assistant", "Using the most recent valuation on file.");
              setValuationStage("result");
              setLastValuationAt(Date.now());
              return price;
            }
          }
        } catch {
          // ignore cache errors
        }
      }
      const startTime = Date.now();
      if (valuationTimerRef.current) {
        clearInterval(valuationTimerRef.current);
      }
      setValuationLog(["Checking live comparable data and running the pricing models…"]);
      progressInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(100, Math.round((elapsed / MIN_VALUATION_MS) * 100));
        setValuationProgress(progress);
        if (progress >= 100) {
          if (progressInterval) {
            clearInterval(progressInterval);
            progressInterval = null;
          }
        }
      }, 1000);

      const res = await fetch("/api/valuation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: data.address, details: data.details, census: data.census })
      });
      if (!res.ok) {
        const errPayload = await res.json().catch(() => ({}));
        setFeedback(errPayload?.error || "Valuation failed. Please retry.");
        return null;
      }
      const payload = await res.json();
      price = Number(payload.suggested || payload.price) || null;
      setData((prev) => ({
        ...prev,
        valuation: {
          gemini: payload.geminiEstimate,
          openai: payload.openaiEstimate,
          grok: payload.grokEstimate,
          manus: payload.manusEstimate,
          free: payload.freeEstimate,
          average: price ?? undefined,
          rangeLow: payload.rangeLow,
          rangeHigh: payload.rangeHigh,
          basis: payload.basis,
          report: payload.report,
          comps: payload.comps || [],
          rentalComps: payload.rentalComps || [],
          market: payload.market || undefined,
          replacementExamples: payload.replacementExamples || []
        },
        finalPrice: prev.finalPrice ?? price
      }));
      setFeedback(null);
      setValuationStage("result");
      if (typeof window !== "undefined") {
        try {
          const cacheKey = `seller_ai_valuation_${VALUATION_CACHE_VERSION}_${hashString(JSON.stringify({ address: data.address, details: data.details, census: data.census }))}`;
          localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), payload }));
        } catch {
          // ignore cache errors
        }
      }
      setLastValuationAt(Date.now());
    } catch {
      setFeedback("Valuation failed. Please retry.");
    } finally {
      setLoading(false);
      setValuationRunning(false);
      setValuationProgress(100);
      if (progressInterval) {
        clearInterval(progressInterval);
      }
      if (valuationTimerRef.current) {
        clearInterval(valuationTimerRef.current);
        valuationTimerRef.current = null;
      }
    }
    return price;
  };

  const getSuggestedValue = () => data.valuation.average ?? null;

  const handleValuationStart = async () => {
    if (!data.valuation.average) {
      await runValuation();
      return;
    }
    setValuationStage("result");
  };

  const handleValuationAccept = () => {
    const suggested = getSuggestedValue();
    if (!suggested) return;
    setData((prev) => ({ ...prev, finalPrice: suggested }));
    addMessage("user", "Yes! That sounds right.");
    addMessage(
      "assistant",
      PRICE_REASSURANCE
    );
    setStep("acknowledgements");
  };

  const handleValuationDetails = () => {
    if (valuationStage === "result") {
      setMessages((prev) => {
        const next = [...prev];
        const snapshot = buildValuationSnapshot();
        if (snapshot) {
          next.push({ id: uid(), role: "assistant", content: snapshot });
        }
        next.push({ id: uid(), role: "user", content: "Show me the details." });
        return next;
      });
    }
    setValuationStage("details");
  };

  const handleValuationCustom = () => {
    setCustomPriceInput("");
    setCustomReasonInput("");
    setCustomPriceError(null);
    setCustomReasonError(null);
    if (valuationStage === "result") {
      setMessages((prev) => {
        const next = [...prev];
        const snapshot = buildValuationSnapshot();
        if (snapshot) {
          next.push({ id: uid(), role: "assistant", content: snapshot });
        }
        next.push({ id: uid(), role: "user", content: "This is not the right price. I will set myself." });
        return next;
      });
    }
    setValuationStage("custom");
  };

  const submitCustomPrice = () => {
    const suggested = getSuggestedValue();
    const numeric = Number(customPriceInput.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setCustomPriceError("Enter a valid price.");
      return;
    }
    setCustomPriceError(null);
    if (!suggested) {
      setData((prev) => ({ ...prev, finalPrice: numeric }));
      addMessage("user", `My target price is $${numeric.toLocaleString()}.`);
      addMessage(
        "assistant",
        PRICE_REASSURANCE
      );
      setStep("acknowledgements");
      return;
    }
    const delta = Math.abs(numeric - suggested) / suggested;
    if (delta <= 0.2) {
      setData((prev) => ({ ...prev, finalPrice: numeric }));
      addMessage("user", `My target price is $${numeric.toLocaleString()}.`);
      addMessage(
        "assistant",
        PRICE_REASSURANCE
      );
      setStep("acknowledgements");
      return;
    }
    setData((prev) => ({ ...prev, finalPrice: numeric }));
    addMessage("user", `My target price is $${numeric.toLocaleString()}.`);
    addMessage(
      "assistant",
      "That’s quite far from the estimated value. Can I ask what you base your property’s value on? You can share comps, addresses, or your reasoning."
    );
    setValuationStage("reason");
  };

  const isReasoningLogical = (text: string) => {
    const normalized = text.toLowerCase();
    const signals = [
      "comp",
      "sale",
      "sold",
      "address",
      "appraisal",
      "renovation",
      "upgrade",
      "addition",
      "permits",
      "rent",
      "lease",
      "income",
      "cap rate",
      "tax",
      "assessment",
      "zillow",
      "redfin",
      "realtor",
      "agent",
      "market",
      "recent",
      "offer"
    ];
    return signals.some((signal) => normalized.includes(signal));
  };

  const submitCustomReason = () => {
    if (!customReasonInput.trim()) {
      setCustomReasonError("Share a quick explanation or comps to continue.");
      return;
    }
    setCustomReasonError(null);
    const reasoningOk = isReasoningLogical(customReasonInput);
    addMessage("user", customReasonInput);
    if (reasoningOk) {
      addMessage("assistant", "Got it — that’s a solid rationale. We’ll work with your target price.");
    } else {
      addMessage(
        "assistant",
        "Thanks for sharing. Even if the market view is different, we’ll proceed with your target price and can adjust later if needed."
      );
    }
    addMessage("assistant", "We can still adjust later, but we’ll proceed with your target for now.");
    addMessage("assistant", PRICE_REASSURANCE);
    setStep("acknowledgements");
  };

  const submitProblemReport = async () => {
    if (!reportMessage.trim()) {
      setFeedback("Please add a short description of the issue.");
      return;
    }
    setReportSending(true);
    setFeedback(null);
    try {
      const pageUrl = typeof window !== "undefined" ? window.location.href : "";
      const userAgent = typeof window !== "undefined" ? window.navigator.userAgent : "";
      const response = await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "problem_report",
          address: data.address,
          message: `From: ${data.seller.name || "Seller"} <${reportEmail || data.seller.email || "no email"}>\nStep: ${step} (app ${APP_VERSION})\nPage: ${pageUrl}\nBrowser: ${userAgent}\n\n${reportMessage}`
        })
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 401) throw new Error("verify_first");
      if (!response.ok || result?.success !== true) throw new Error("Email delivery unavailable");
      addMessage("assistant", "Thanks — your report was sent to the team.");
      setReportMessage("");
      setReportOpen(false);
    } catch (error: any) {
      setFeedback(
        error?.message === "verify_first"
          ? "Please verify your email first (the activation step), or call/text 215-885-7600 and we'll take the report by phone."
          : "Report delivery is unavailable right now. Please call or text 215-885-7600."
      );
    } finally {
      setReportSending(false);
    }
  };

  const handleInfoPromptYes = () => {
    captureStepPromptSnapshot();
    addMessage("user", "Yes");
    setInfoPrompt(null);
    addMessage("assistant", getStepRepeatPrompt(step));
  };

  const handleInfoPromptNo = () => {
    if (!infoPrompt) return;
    captureStepPromptSnapshot();
    addMessage("user", "No, please tell me more.");
    addMessage("assistant", infoPrompt.moreDetails);
  };

  const sendActivationEmail = async () => {
    if (!data.seller.email) {
      setFeedback("Please enter your email.");
      return;
    }
    setLoading(true);
    setFeedback("Sending activation code...");

    // Prefer Supabase email OTP when configured: same seller experience,
    // but verification creates a real authenticated session.
    if (isServerAuthAvailable()) {
      const otp = await sendAuthOtp(data.seller.email);
      if (otp.sent) {
        setSupabaseOtpActive(true);
        setActivationCode(null);
        setActivationLink(null);
        setActivationInput("");
        setFeedback("Activation code sent.");
        addMessage("assistant", `Activation code sent to ${data.seller.email}.`);
        setLoading(false);
        return;
      }
      setSupabaseOtpActive(false);
    }

    // No fallback sender exists: say so honestly instead of a dead retry loop.
    setActivationCode(null);
    setActivationLink(null);
    setFeedback("Email verification isn't available right now. Use \"Continue without email\" and your agent will confirm your email with you.");
    addMessage(
      "assistant",
      "Email verification isn't available right now. Continue without it and your agent will confirm your email with you directly."
    );
    setLoading(false);
  };

  const verifyActivationCode = async () => {
    if (supabaseOtpActive) {
      if (!activationInput.trim()) {
        setFeedback("Enter the code from your email.");
        return;
      }
      setLoading(true);
      const result = await verifyAuthOtp(data.seller.email, activationInput);
      setLoading(false);
      if (!result.verified) {
        setFeedback("That code doesn’t match. Please try again.");
        return;
      }
      setEmailVerified(true);
      setFeedback("Email verified.");
      handleActivationContinue();
      return;
    }
    if (!activationCode) {
      setFeedback("Send the activation code first.");
      return;
    }
    if (activationInput.trim() !== activationCode.trim()) {
      setFeedback("That code doesn’t match. Please try again.");
      return;
    }
    setEmailVerified(true);
    setFeedback("Email verified.");
    handleActivationContinue();
  };

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    setThemeMode("manual");
    if (nextTheme === "dark") {
      document.body.classList.add("dark");
    } else {
      document.body.classList.remove("dark");
    }
    localStorage.setItem(THEME_KEY, nextTheme);
    localStorage.setItem(THEME_MODE_KEY, "manual");
  };

  const normalizeBedrooms = (value: string | number) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.floor(num));
  };

  const normalizeBathrooms = (value: string | number) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    const rounded = Math.round(num * 2) / 2;
    return Math.max(0, rounded);
  };

  const isLikelyQuestion = (text: string) => {
    const trimmed = text.trim().toLowerCase();
    if (!trimmed) return false;
    if (trimmed.includes("?")) return true;
    return /^(what|why|how|can|do|does|is|are|should|could|would|where|when|who)\b/.test(trimmed);
  };

  const updateDetails = (patch: Partial<ListingData["details"]>) => {
    setData((prev) => ({
      ...prev,
      details: { ...prev.details, ...patch }
    }));
  };

  const handlePropertyTypeChange = (nextType: ListingData["details"]["propertyType"]) => {
    setShowAllFeatures(false);
    const nextFeatures =
      nextType === "industrial"
        ? INDUSTRIAL_FEATURES
        : nextType === "commercial"
        ? COMMERCIAL_FEATURES
        : RES_FEATURES;

    setData((prev) => ({
      ...prev,
      details: {
        ...prev.details,
        propertyType: nextType,
        features: prev.details.features.filter((feature) =>
          nextFeatures.some((item) => item.toLowerCase() === feature.toLowerCase())
        ),
        bedrooms: nextType === "residential" ? prev.details.bedrooms || 0 : 0,
        bathrooms: nextType === "residential" ? prev.details.bathrooms || 0 : 0,
        useType:
          nextType === "industrial"
            ? "industrial"
            : nextType === "commercial"
            ? prev.details.useType || "retail"
            : prev.details.useType,
        units: nextType === "residential" ? 1 : prev.details.units || 1,
        leaseType: nextType === "residential" ? "n/a" : prev.details.leaseType || "gross",
        occupancy: nextType === "residential" ? "owner-occupied" : prev.details.occupancy
      }
    }));
  };

  const formatKnownNumber = (value?: number | null, suffix = "") => {
    if (!value || !Number.isFinite(value) || value <= 0) return "unknown";
    return `${Number(value).toLocaleString()}${suffix}`;
  };

  const getPropertySummaryText = (details: ListingData["details"]) =>
    details.propertyType === "residential"
      ? `${details.propertyType} • ${formatKnownNumber(details.bedrooms)} bd • ${formatKnownNumber(
          details.bathrooms
        )} ba • ${formatKnownNumber(details.squareFeet, " sqft")}`
      : `${details.propertyType} • ${details.useType} • ${formatKnownNumber(details.units)} unit${
          details.units === 1 ? "" : "s"
        } • ${formatKnownNumber(details.squareFeet, " sqft")}`;

  const getFeatureOptions = () => {
    if (data.details.propertyType === "industrial") {
      return { visible: INDUSTRIAL_FEATURES, hidden: [] as string[] };
    }
    if (data.details.propertyType === "commercial") {
      return { visible: COMMERCIAL_FEATURES, hidden: [] as string[] };
    }
    const selected = data.details.features;
    const sqft = data.details.squareFeet || 0;
    const baseCount = sqft >= 4000 ? RES_FEATURES.length : sqft >= 2500 ? 10 : sqft >= 1800 ? 8 : 6;
    const selectedExtras = RES_FEATURES.filter((feature) => selected.includes(feature));
    const ordered = Array.from(new Set([...selectedExtras, ...RES_FEATURES]));
    const visibleCount = showAllFeatures ? ordered.length : baseCount;
    return {
      visible: ordered.slice(0, visibleCount),
      hidden: ordered.slice(visibleCount)
    };
  };

  const toggleFeature = (feature: string) => {
    setData((prev) => {
      const exists = prev.details.features.includes(feature);
      return {
        ...prev,
        details: {
          ...prev.details,
          features: exists
            ? prev.details.features.filter((item) => item !== feature)
            : [...prev.details.features, feature]
        }
      };
    });
  };

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    };
  };

  const startConsumerSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = consumerSignatureCtxRef.current;
    if (!ctx) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const { x, y } = getCanvasPoint(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setConsumerSignatureDrawing(true);
  };

  const drawConsumerSignature = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = consumerSignatureCtxRef.current;
    if (!consumerSignatureDrawing || !ctx) return;
    const { x, y } = getCanvasPoint(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    setConsumerSignatureReady(true);
  };

  const stopConsumerSignature = () => {
    setConsumerSignatureDrawing(false);
  };

  const clearConsumerSignature = () => {
    const canvas = consumerSignatureCanvasRef.current;
    const ctx = consumerSignatureCtxRef.current;
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setConsumerSignatureReady(false);
  };

  // Accessibility fallback: render the typed legal name as the signature for
  // sellers who cannot draw (keyboard-only, motor impairments, broken touch).
  const useTypedConsumerSignature = () => {
    const name = data.seller.name.trim();
    if (!name) {
      setConsumerNoticeError("Add your full name above first, then use the typed signature.");
      return;
    }
    const canvas = consumerSignatureCanvasRef.current;
    const ctx = consumerSignatureCtxRef.current;
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 420;
    const height = rect.height || 140;
    ctx.save();
    ctx.font = "32px 'Playfair Display', 'Segoe Script', cursive";
    ctx.fillStyle = "#111827";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 16, height / 2, width - 32);
    ctx.restore();
    setConsumerSignatureReady(true);
    setConsumerNoticeError(null);
  };

  const extractConsumerNoticeToken = (signUrl: string) => {
    if (!signUrl) return "";
    try {
      const url = new URL(signUrl, typeof window !== "undefined" ? window.location.origin : "http://localhost");
      return url.searchParams.get("token") || "";
    } catch {
      const match = signUrl.match(/[?&]token=([^&]+)/);
      return match ? decodeURIComponent(match[1]) : "";
    }
  };

  const prepareConsumerNoticeToken = async () => {
    if (consumerNoticeToken) return consumerNoticeToken;
    if (!data.seller.email.trim() || !data.seller.email.includes("@")) {
      throw new Error("Please add a valid email before signing.");
    }
    const res = await fetch("/api/consumer-notice/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        delivery: "inline",
        signerEmail: data.seller.email,
        signerName: data.seller.name || "Seller",
        address: data.address,
        listingId:
          typeof window !== "undefined"
            ? window.localStorage.getItem("seller_ai_listing_server_id") || undefined
            : undefined
      })
    });
    const payload = await res.json().catch(() => ({}));
    if (!payload?.signUrl) {
      throw new Error(payload?.error || "Could not prepare the Consumer Notice signing link.");
    }
    const token = extractConsumerNoticeToken(payload.signUrl);
    if (!token) {
      throw new Error("Could not prepare the Consumer Notice signing token.");
    }
    setConsumerNoticeToken(token);
    setData((prev) => ({
      ...prev,
      paperwork: {
        ...prev.paperwork,
        consumerNoticeStatus: payload?.emailSent === false ? "requested" : "sent",
        consumerNoticeUrl: payload.signUrl
      }
    }));
    return token;
  };

  const signConsumerNoticeInline = async () => {
    if (!data.seller.name.trim()) {
      setConsumerNoticeError("Please add your full name before signing.");
      return;
    }
    if (!consumerSignatureReady) {
      setConsumerNoticeError("Please sign in the box before continuing.");
      return;
    }
    setConsumerNoticeSigning(true);
    setConsumerNoticeError(null);
    setFeedback("Signing Consumer Notice...");
    try {
      const created = await fetch("/api/esign/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "consumer_notice",
          sellerName: data.seller.name,
          sellerEmail: data.seller.email,
          address: data.address,
          listingId: window.localStorage.getItem("seller_ai_listing_server_id") || undefined,
          idempotencyKey: `${data.address}:${data.seller.email}:consumer_notice`
        })
      });
      const createdPayload = await created.json().catch(() => ({}));
      const packageId = createdPayload?.package?.id as string | undefined;
      if (packageId) {
        const practice = await fetch("/api/esign/practice-sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packageId,
            signatureDataUrl: consumerSignatureCanvasRef.current?.toDataURL("image/png") || ""
          })
        });
        const practicePayload = await practice.json().catch(() => ({}));
        if (practice.ok && practicePayload?.success) {
          setData((prev) => ({
            ...prev,
            paperwork: {
              ...prev.paperwork,
              consumerNoticeStatus: "signed",
              consumerNoticePackageId: packageId,
              consumerNoticeArchiveRef: practicePayload.archiveRef
            }
          }));
          addMessage("user", "I reviewed and signed the Consumer Notice.");
          addMessage("assistant", "Signed, thank you.");
          setFeedback("Signed, thank you.");
          setStep("listing-intro");
          return;
        }
        if (practice.status !== 403) {
          throw new Error(practicePayload?.error || "The Consumer Notice could not be signed.");
        }
      }
      const token = await prepareConsumerNoticeToken();
      const signatureDataUrl = consumerSignatureCanvasRef.current?.toDataURL("image/png") || "";
      const res = await fetch("/api/consumer-notice/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          signerName: data.seller.name,
          signatureDataUrl
        })
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error || "Failed to sign Consumer Notice.");
      }
      setData((prev) => ({
        ...prev,
        paperwork: { ...prev.paperwork, consumerNoticeStatus: "signed" }
      }));
      addMessage("user", "I reviewed and signed the Consumer Notice.");
      const archiveNote = payload.archived === false
        ? " (Archiving is pending on our side; the emailed copy is the record for now.)"
        : "";
      const noticeMessage = payload.agentEmailSent
        ? "Your Consumer Notice is signed and sent to the agent. You'll receive a copy after the agent signs."
        : "Your Consumer Notice is signed, but we couldn't send it to the agent. Please download your signed copy and contact ben@housingpa.com.";
      setNoticeRecoveryPdf(!payload.agentEmailSent && payload.signedPdfBase64 ? payload.signedPdfBase64 : null);
      addMessage("assistant", noticeMessage + archiveNote);
      setFeedback(noticeMessage);
      setStep("listing-intro");
    } catch (error: any) {
      setConsumerNoticeError(String(error?.message || "Could not sign Consumer Notice. Please try again."));
    } finally {
      setConsumerNoticeSigning(false);
    }
  };

  const handleIntroContinue = () => {
    addMessage("user", "Let’s get started.");
    addMessage(
      "assistant",
      `First, I checked what type of property this appears to be and pulled the basic facts that affect pricing. Here’s what I found for ${data.address}: ${getPropertySummaryText(data.details)}.`
    );
    setStep("confirm");
  };

  const handleConfirmYes = () => {
    addMessage("user", "Yes, that looks correct.");
    addMessage(
      "assistant",
      "Great. Next, we’ll add the value signals a data source might miss: condition, parking, air, finishes, loading access, and other features buyers actually care about."
    );
    setStep("features");
  };

  const handleConfirmNo = () => {
    addMessage("user", "No, I need to correct the details.");
    addMessage("assistant", "No problem — update the details below. Your changes will overwrite the findings.");
    setStep("details");
  };

  const handleDetailsConfirm = () => {
    addMessage("user", `Confirmed details for ${data.address}.`);
    addMessage(
      "assistant",
      "Perfect. Now let’s add the features and condition notes that can move value up or down."
    );
    setStep("features");
  };

  const handleFeaturesContinue = () => {
    addMessage("user", `Selected ${data.details.features.length} feature${data.details.features.length === 1 ? "" : "s"}.`);
    addMessage(
      "assistant",
      "Now I’ll run a pricing estimate. This is not the final listing price. It gives us a realistic working number for the next steps and for preparing the Listing Agreement."
    );
    setStep("valuation");
  };

  const handleAddonsContinue = () => {
    const count = data.addons.length;
    addMessage("user", `Add-ons selected: ${count ? count : "none"}.`);
    addMessage("assistant", "Next, please confirm acknowledgements and seller contact details.");
    setStep("acknowledgements");
  };

  const handleAcknowledgementsContinue = async () => {
    setSellerInfoAttempted(true);
    const officialOwner = data.paperwork.officialOwner;
    if (!data.seller.name.trim()) {
      sellerNameRef.current?.focus();
      sellerNameRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.seller.email.trim())) {
      sellerEmailRef.current?.focus();
      sellerEmailRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (typeof officialOwner !== "boolean") {
      ownerAnswerRef.current?.focus();
      ownerAnswerRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setFeedback(null);
    setSellerInfoAttempted(false);

    addMessage(
      "user",
      `Seller info submitted. Official owner: ${officialOwner ? "yes" : "no"}.`
    );
    const confirmed = await fetch("/api/seller/confirm-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.seller.name,
        email: data.seller.email,
        phone: data.seller.phone,
        address: data.address,
        consent: data.acknowledgements.agency === true && data.acknowledgements.fairHousing === true && data.acknowledgements.tcpa === true
      })
    });
    const confirmation = await confirmed.json().catch(() => ({}));
    if (!confirmed.ok || !confirmation?.success) {
      setFeedback("Check your name, email, and the consent boxes, then try again.");
      return;
    }
    setData((prev) => ({ ...prev, emailConfirmed: true }));
    addMessage("assistant", CONSUMER_NOTICE_LINE);
    setStep("consumer-notice");
  };

  const handleFinalPriceContinue = () => {
    if (!data.finalPrice) {
      setFeedback("Please enter the working estimate for the agreement.");
      return;
    }
    addMessage("user", `Working estimate for agreement: $${data.finalPrice.toLocaleString()}.`);
    addMessage("assistant", "We’re ready to verify your email before paperwork.");
    setStep("activation");
  };

  const handlePhotosContinue = () => {
    addMessage("user", `${(data.photoItems?.length || data.photos.length)} photo${(data.photoItems?.length || data.photos.length) === 1 ? "" : "s"} added.`);
    addMessage("assistant", "Next, a short look at how to get ready for showings.");
    setStep("showing-prep");
  };

  const handleDescriptionContinue = () => {
    addMessage("user", "Description drafted.");
    addMessage("assistant", "When you are ready, send the package to your broker.");
    setStep("broker-review");
  };

  const submitToBroker = async () => {
    const percent = data.listingChoices?.commissionPercent || DEFAULT_CHARGES.commissionPercent;
    const price = Number(data.finalPrice || data.valuation.average || 0);
    const missing = missingBeforeBroker({
      address: data.address,
      price,
      email: data.seller.email,
      consumerNoticeSigned: data.paperwork.consumerNoticeStatus === "signed",
      listingAgreementSigned: data.paperwork.listingAgreementStatus === "signed",
      choices: data.listingChoices,
      completedAddons: data.addonDone,
      photoCount: (data.photoItems?.length || 0) || data.photos.length,
      photoConsent: data.photoConsent === true,
      showingPrepSeen: data.showingPrepSeen === true,
      finalConsent: data.finalConsent === true
    });
    if (missing.length) {
      setFeedback("A few steps are still open before this can go to your broker.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/broker-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: data.address,
          sellerName: data.seller.name,
          sellerEmail: data.seller.email,
          price,
          commissionPercent: percent,
          consent: true
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.success) throw new Error(payload?.error || "Could not send the package.");
      addMessage("assistant", "Your package is with your broker for review.");
      setFeedback("Your package is with your broker for review.");
      setStep("dashboard");
    } catch (error: any) {
      setFeedback(String(error?.message || "Could not send the package."));
    } finally {
      setLoading(false);
    }
  };

  const handleSigningContinue = () => {
    if (!data.seller.name.trim()) {
      setFeedback("Please type your name to sign.");
      return;
    }
    addMessage("user", "Signed and ready to activate.");
    addMessage("assistant", "We’ll send your activation email and then move you to the dashboard.");
    setStep("activation");
  };

  const handleActivationContinue = () => {
    setData((prev) => ({ ...prev, activated: true }));
    addMessage("user", "Email step complete.");
    addMessage(
      "assistant",
      "Before we continue as a licensed agent, Pennsylvania law requires that you read and sign the Consumer Notice. Please review it on screen and sign so we can proceed."
    );
    setStep("consumer-notice");
  };

  const pushInfo = (userText: string, assistantText: string) => {
    addMessage("user", userText);
    addMessage("assistant", assistantText);
  };

  const pushInfoPrompt = (userText: string, assistantText: string, followUp?: string, moreDetails?: string) => {
    addMessage("user", userText);
    addMessage("assistant", assistantText);
    setInfoPrompt({
      id: uid(),
      followUp: followUp || "Shall we continue?",
      moreDetails: moreDetails || assistantText
    });
  };

  const skipValuationToFinalPrice = () => {
    addMessage("user", "I already know my target price.");
    addMessage("assistant", "Perfect — enter it below. We can refine after reviewing comps.");
    setValuationSkipped(true);
    setValuationStage("custom");
  };

  const useSuggestedPrice = () => {
    if (!data.valuation.average) {
      addMessage("assistant", "Run valuation first or enter your own price below.");
      return;
    }
    setData((prev) => ({ ...prev, finalPrice: prev.finalPrice ?? data.valuation.average ?? null }));
    addMessage("user", "Use suggested price.");
    addMessage("assistant", "Applied. Adjust if needed, then continue.");
  };

  const skipAddons = () => {
    setData((prev) => ({ ...prev, addons: [] }));
    addMessage("user", "Skip add-ons for now.");
    addMessage("assistant", "No problem — you can add them later.");
    setStep("acknowledgements");
  };

  const generateDescriptionDraft = () => {
    const typeLabel =
      data.details.propertyType === "residential" ? "home" : `${data.details.useType} ${data.details.propertyType}`;
    const bedBath =
      data.details.propertyType === "residential"
        ? `${formatKnownNumber(data.details.bedrooms)} bed, ${formatKnownNumber(data.details.bathrooms)} bath`
        : `${data.details.units} unit${data.details.units === 1 ? "" : "s"}`;
    const highlights = data.details.features.slice(0, 3).join(", ");
    const conditionNote =
      data.details.condition === "new" || data.details.condition === "great"
        ? "Beautifully maintained"
        : data.details.condition === "fixer" || data.details.condition === "rehab"
        ? "Full of potential"
        : "Well cared for";
    const draft = `${conditionNote} ${typeLabel} at ${data.address} offering ${bedBath}${
      data.details.squareFeet ? ` and about ${formatKnownNumber(data.details.squareFeet, " sqft")}` : ""
    }. ${
      highlights ? `Highlights include ${highlights}. ` : ""
    }Perfect for buyers seeking a smart blend of location, condition, and value.`;
    setData((prev) => ({ ...prev, description: draft }));
    addMessage("assistant", "Drafted a starter description below. Edit it to match your voice.");
  };

  const handleOwnerRoleSelect = (role: "owner" | "representative") => {
    const officialOwner = role === "owner";
    setData((prev) => ({
      ...prev,
      paperwork: {
        ...prev.paperwork,
        ownerRole: role,
        officialOwner
      }
    }));
    addMessage("user", role === "owner" ? "I’m the owner." : "I’m a representative.");
    addMessage(
      "assistant",
      "Before we continue as a licensed agent, Pennsylvania law requires that you read and sign the Consumer Notice."
    );
    setStep("consumer-notice");
  };

  const sendConsumerNotice = async () => {
    if (!data.seller.email) {
      setFeedback("Please add your email so we can send the Consumer Notice.");
      return;
    }
    setLoading(true);
    setFeedback("Sending consumer notice...");
    try {
      const res = await fetch("/api/consumer-notice/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signerEmail: data.seller.email,
          signerName: data.seller.name || "Seller",
          address: data.address,
          listingId: window.localStorage.getItem("seller_ai_listing_server_id") || undefined
        })
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error || "Could not send consumer notice.");
      }
      setData((prev) => ({
        ...prev,
        paperwork: {
          ...prev.paperwork,
          consumerNoticeStatus: "sent",
          consumerNoticeUrl: payload?.signUrl || prev.paperwork.consumerNoticeUrl
        }
      }));
      if (payload?.emailSent === false) {
        addMessage(
          "assistant",
          "Consumer Notice ready to sign. Email delivery failed, so use the signing link below."
        );
      } else {
        addMessage("assistant", "Consumer Notice sent. Please review and sign.");
      }
      setStep("consumer-wait");
      setFeedback(null);
    } catch (error: any) {
      const message = String(error?.message || "Could not send notice. Please retry.");
      setFeedback(message);
      addMessage("assistant", message);
    } finally {
      setLoading(false);
    }
  };

  const markConsumerNoticeSigned = () => {
    setData((prev) => ({
      ...prev,
      paperwork: { ...prev.paperwork, consumerNoticeStatus: "signed" }
    }));
    addMessage(
      "assistant",
      "Great! Your CN is received. Now let’s move on to preparing your Listing Agreement."
    );
    setStep("listing-intro");
  };

  const handleListingIntroContinue = () => {
    addMessage("user", "Send me the agreement now.");
    addMessage("assistant", "I have a few questions… Are you ready?");
    setData((prev) => ({
      ...prev,
      paperwork: {
        ...prev.paperwork,
        mailingAddress: prev.paperwork.mailingAddress || prev.address
      }
    }));
    setStep("listing-wizard");
  };

  const handleWizardSubmit = (choices: ListingChoices) => {
    setData((prev) => ({
      ...prev,
      listingChoices: choices,
      acknowledgements: { ...prev.acknowledgements, mls: choices.mls === true },
      paperwork: {
        ...prev.paperwork,
        brokerFeeConsent: true,
        brokerFeePercent: choices.commissionPercent,
        mailingAddress: prev.paperwork.mailingAddress || prev.address
      }
    }));
    addMessage("user", "The agreement choices are in.");
    addMessage("assistant", "Two short compliance questions, and then the agreement is ready to sign.");
    setStep("dual-agency");
  };

  const advanceAfterAgreement = (packageId: string, archiveRef?: string) => {
    const nextStep = nextRequiredAddon(data.listingChoices, data.addonDone) || "marketing-intro";
    setData((prev) => ({
      ...prev,
      paperwork: {
        ...prev.paperwork,
        listingAgreementStatus: "signed",
        listingAgreementPackageId: packageId,
        listingAgreementArchiveRef: archiveRef || prev.paperwork.listingAgreementArchiveRef
      }
    }));
    addMessage("assistant", "Signed, thank you.");
    setStep(nextStep);
  };

  const finishAddon = (id: string) => {
    const done = Array.from(new Set([...(data.addonDone || []), id]));
    setData((prev) => ({ ...prev, addonDone: done }));
    setStep(nextRequiredAddon(data.listingChoices, done) || "marketing-intro");
  };

  const signListingAgreement = async () => {
    if (!data.seller.name.trim()) {
      setFeedback("Add your name before signing.");
      return;
    }
    setLoading(true);
    try {
      const created = await fetch("/api/esign/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "listing_agreement",
          sellerName: data.seller.name,
          sellerEmail: data.seller.email,
          address: data.address,
          listingId: window.localStorage.getItem("seller_ai_listing_server_id") || undefined,
          reusePackageId: data.paperwork.consumerNoticePackageId,
          idempotencyKey: `${data.address}:${data.seller.email}:listing_agreement`
        })
      });
      const createdPayload = await created.json().catch(() => ({}));
      const packageId = createdPayload?.package?.id as string | undefined;
      if (!packageId) throw new Error("The agreement package could not be prepared.");
      const canvas = document.createElement("canvas");
      canvas.width = 420;
      canvas.height = 120;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not prepare the signature.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, 420, 120);
      ctx.fillStyle = "#111827";
      ctx.font = "36px serif";
      ctx.fillText(data.seller.name, 16, 72);
      const practice = await fetch("/api/esign/practice-sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId, signatureDataUrl: canvas.toDataURL("image/png") })
      });
      const practicePayload = await practice.json().catch(() => ({}));
      if (!practice.ok || !practicePayload?.success) {
        throw new Error(practicePayload?.error || "The agreement could not be signed yet.");
      }
      setFeedback("Signed, thank you.");
      advanceAfterAgreement(packageId, practicePayload.archiveRef);
    } catch (error: any) {
      setFeedback(String(error?.message || "The agreement could not be signed yet."));
    } finally {
      setLoading(false);
    }
  };

  const handleListingDetailsContinue = () => {
    if (!data.finalPrice) {
      setFeedback("Please confirm the final list price.");
      return;
    }
    if (!data.paperwork.mailingAddress.trim()) {
      setFeedback("Please add your mailing address.");
      return;
    }
    if (data.paperwork.brokerFeeConsent === null || data.paperwork.brokerFeePercent !== 5) {
      setFeedback("Please confirm the broker fee.");
      return;
    }
    setFeedback(null);
    addMessage("user", `Listing Agreement requested at $${Number(data.finalPrice).toLocaleString()}.`);
    addMessage(
      "assistant",
      "Got it. Benny prepares the Listing Agreement in the brokerage e-sign system and you'll receive it by email to sign. Two quick compliance questions while that's queued."
    );
    setStep("dual-agency");
    void fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "listing_agreement_request",
        address: data.address,
        listingId: typeof window !== "undefined" ? window.localStorage.getItem("seller_ai_listing_server_id") || undefined : undefined,
        message: `Price: $${Number(data.finalPrice).toLocaleString()} | Mailing: ${data.paperwork.mailingAddress} | Broker fee 5% consent: ${data.paperwork.brokerFeeConsent ? "agreed" : "DECLINED"} | Seller: ${data.seller.name} <${data.seller.email}> ${data.seller.phone}`
      })
    }).then(async (res) => {
      if (!res.ok) {
        addMessage(
          "assistant",
          "Heads up: the automatic office notification didn't go through, so please also call or text 215-885-7600 to let us know the agreement details are ready."
        );
      }
    }).catch(() => {
      addMessage(
        "assistant",
        "Heads up: the automatic office notification didn't go through, so please also call or text 215-885-7600 to let us know the agreement details are ready."
      );
    });
  };

  const handleDualAgencyContinue = () => {
    if (data.paperwork.dualAgencyConsent === null) {
      setFeedback("Please acknowledge the dual agency item.");
      return;
    }
    setFeedback(null);
    addMessage("assistant", "One last question about lead-based paint.");
    setStep("lead-paint");
  };

  const handleLeadPaintContinue = (answer: "yes" | "no") => {
    setData((prev) => ({
      ...prev,
      paperwork: { ...prev.paperwork, builtBefore1978: answer }
    }));
    if (answer === "yes") {
      addMessage(
        "assistant",
        "You will receive a lead-based paint brochure and disclosure as mandated by law for homes built before 1978."
      );
      void fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "lead_paint",
          address: data.address,
          listingId: typeof window !== "undefined" ? window.localStorage.getItem("seller_ai_listing_server_id") || undefined : undefined,
          message: `Seller: ${data.seller.name || "Seller"} <${data.seller.email || "no email"}> — home reported built before 1978.`
        })
      }).catch(() => null);
    }
    addMessage(
      "assistant",
      "Thanks. Benny is preparing your Listing Agreement for e-signature — watch your email for the signing request. This screen updates when it's released."
    );
    setStep("listing-wait");
  };

  const markListingAgreementSigned = () => {
    setData((prev) => ({
      ...prev,
      paperwork: { ...prev.paperwork, listingAgreementStatus: "signed" }
    }));
    addMessage(
      "assistant",
      "Congrats! You’ve completed the major part of listing your property with an agent for much less."
    );
    addMessage(
      "assistant",
      "Now that we’ve established formal agency, it’s time to start marketing the property online and offline."
    );
    setStep("marketing-intro");
  };

  const handleWaitingConversation = (topic: "buying" | "ask1031" | "notSure" | "no") => {
    captureStepPromptSnapshot();
    if (topic === "buying") {
      addMessage("user", "I’m planning to buy another property.");
      addMessage(
        "assistant",
        "Good to know. A 1031 exchange may let you defer capital gains if you reinvest into another investment property within set timelines. Want the quick overview?"
      );
      return;
    }
    if (topic === "ask1031") {
      addMessage("user", "Tell me about a 1031 exchange.");
      addMessage(
        "assistant",
        "A 1031 exchange can defer capital gains taxes when you sell an investment property and buy another qualified property within IRS timelines. We can outline the basics and connect you with a specialist if you want."
      );
      return;
    }
    if (topic === "notSure") {
      addMessage("user", "Not sure yet.");
      addMessage(
        "assistant",
        "No worries. If you decide to buy again, I can walk you through options like 1031 exchanges."
      );
      return;
    }
    addMessage("user", "Not right now.");
    addMessage("assistant", "Got it. If anything comes up while we wait, just ask.");
  };

  const handleUploadFiles = (files: FileList | null) => {
    const names = Array.from(files || []).map((file) => file.name);
    if (!names.length) return;
    setData((prev) => ({
      ...prev,
      paperwork: { ...prev.paperwork, extraUploads: [...prev.paperwork.extraUploads, ...names] }
    }));
    addMessage("assistant", `Noted ${names.length} file${names.length === 1 ? "" : "s"} for review.`);
  };

  const notifyDocumentUpload = async () => {
    if (!data.paperwork.extraUploads.length) {
      setFeedback("Please add files first.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "document_upload",
          address: data.address,
          listingId: typeof window !== "undefined" ? window.localStorage.getItem("seller_ai_listing_server_id") || undefined : undefined,
          documents: data.paperwork.extraUploads,
          message: `Seller: ${data.seller.name || "Seller"} <${data.seller.email || "no email"}> | Type: ${data.details.propertyType}${data.paperwork.isMultiFamily ? " (multi-family)" : ""}`
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success !== true) throw new Error("Email delivery unavailable");
      addMessage("assistant", "Thanks — I notified the team about the uploaded documents.");
      setFeedback(null);
    } catch {
      setFeedback("Document notification is unavailable right now. Please call or text 215-885-7600 so the team knows.");
    } finally {
      setLoading(false);
    }
  };

  const handleMarketingIntroContinue = () => {
    addMessage("user", "Let’s talk photos.");
    addMessage("assistant", "Great. Upload a few photos to get the listing ready.");
    setStep("photos");
  };

  function buildValuationSnapshot() {
    if (!data.valuation.average) return null;
    const rangeLow = data.valuation.rangeLow ?? data.valuation.average ?? 0;
    const rangeHigh = data.valuation.rangeHigh ?? data.valuation.average ?? 0;
    const lines: string[] = [
      "Pricing input & comps",
      `Estimated range: ${formatCurrency(rangeLow)} – ${formatCurrency(rangeHigh)}`,
      `Suggested pricing input: ${formatCurrency(data.valuation.average)}`
    ];

    if (data.valuation.comps && data.valuation.comps.length > 0) {
      lines.push("Comps:");
      data.valuation.comps.slice(0, 6).forEach((comp) => {
        const parts = [
          comp.address,
          formatCurrency(comp.price),
          comp.sqft ? `${comp.sqft} sqft` : "",
          typeof comp.beds === "number" ? `${comp.beds} bd` : "",
          typeof comp.baths === "number" ? `${comp.baths} ba` : "",
          comp.soldDate ? `Sold ${comp.soldDate}` : "",
          typeof comp.daysOnMarket === "number" ? `DOM ${comp.daysOnMarket}` : "",
          typeof comp.distanceMiles === "number" ? `${comp.distanceMiles} mi` : "",
          comp.condition ? `Condition ${comp.condition}` : "",
          comp.features && comp.features.length ? `Features ${comp.features.slice(0, 3).join(", ")}` : ""
        ].filter(Boolean);
        lines.push(`• ${parts.join(" · ")}`);
      });
    }

    if (data.details.propertyType === "commercial" && data.valuation.market) {
      const market = data.valuation.market;
      lines.push("Commercial market snapshot:");
      if (typeof market.vacancyRate === "number") lines.push(`• Vacancy: ${market.vacancyRate}%`);
      if (typeof market.absorptionRate === "number") lines.push(`• Absorption: ${market.absorptionRate}%`);
      if (market.capRateRange) lines.push(`• Cap rate range: ${market.capRateRange}`);
      if (typeof market.avgDom === "number") lines.push(`• Avg DOM: ${market.avgDom} days`);
      if (market.inventoryLevel) lines.push(`• Inventory: ${market.inventoryLevel}`);
      if (market.submarket) lines.push(`• Submarket: ${market.submarket}`);
      if (market.trendNotes) lines.push(`• ${market.trendNotes}`);
    }

    if (data.details.propertyType === "industrial" && data.valuation.replacementExamples?.length) {
      lines.push("Replacement cost examples:");
      data.valuation.replacementExamples.slice(0, 4).forEach((example) => {
        const parts = [
          example.address,
          formatCurrency(example.cost),
          example.sqft ? `${example.sqft} sqft` : "",
          example.year ? `Year ${example.year}` : "",
          typeof example.distanceMiles === "number" ? `${example.distanceMiles} mi` : ""
        ].filter(Boolean);
        lines.push(`• ${parts.join(" · ")}`);
      });
    }

    return lines.join("\n");
  }

  function buildStepSnapshot(stepToCapture: ChatStep) {
    if (stepToCapture === "valuation") {
      return buildValuationSnapshot();
    }
    if (stepToCapture === "final-price" && data.finalPrice) {
      return `Working agreement estimate set: ${formatCurrency(data.finalPrice)}.`;
    }
    if (stepToCapture === "activation") {
      return "Activation step: Send activation email or skip to continue.";
    }
    if (stepToCapture === "ownership" && data.paperwork.ownerRole) {
      return `Ownership role confirmed: ${data.paperwork.ownerRole}.`;
    }
    if (stepToCapture === "acknowledgements" && typeof data.paperwork.officialOwner === "boolean") {
      return `Seller info captured. Official owner: ${data.paperwork.officialOwner ? "yes" : "no"}.`;
    }
    return null;
  }

  function getStepRepeatPrompt(currentStep: ChatStep) {
    switch (currentStep) {
      case "intro":
        return "Start the seller-readiness review when you are ready.";
      case "valuation":
        if (valuationStage === "custom") {
          return "What price did you have in mind? Enter it below.";
        }
        if (valuationStage === "reason") {
          return "Can you share what you’re basing that value on? Use the box below.";
        }
        if (data.valuation.average) {
          return "Valuation is ready. Choose one of the options below to continue.";
        }
        return "Ready to run pricing? Choose one of the options below to continue.";
      case "final-price":
        return "Confirm the working estimate for the agreement below.";
      case "features":
        return "Select standout features and condition notes below.";
      case "confirm":
        return "Is the property summary correct? Choose an option below.";
      case "details":
        return "Review the property details and confirm below.";
      case "acknowledgements":
        return "Complete the seller info, acknowledgements, and official-owner confirmation below.";
      case "activation":
        return "Send the activation email or choose an option below to continue.";
      case "ownership":
        return "Please choose whether you are the owner or representative below.";
      case "consumer-notice":
        return "Please read and sign the Consumer Notice below.";
      case "consumer-wait":
        return "Consumer Notice is pending. Open the on-screen notice and sign before the workflow continues.";
      case "listing-intro":
        return "Ready to prep the listing agreement? Choose below.";
      case "listing-details":
        return "Finalize the listing agreement details below.";
      case "dual-agency":
        return "Please acknowledge dual agency below.";
      case "lead-paint":
        return "Was the home built before 1978? Choose below.";
      case "listing-wait":
        return "Waiting for the listing agreement signature. Use the options below or ask anything while we wait.";
      case "marketing-intro":
        return "Ready to start marketing? Choose below.";
      case "photos":
        return "Upload photos when you’re ready.";
      case "description":
        return "Add a short property description below.";
      default:
        return "Please choose one of the options below to continue.";
    }
  }

  const handleChatSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = chatInput.trim();
    if (!value) return;
    if (chatting) return;
    const lowerValue = value.toLowerCase();
    const cardOnlySteps = new Set([
      "confirm",
      "details",
      "features",
      "valuation",
      "intro",
      "acknowledgements",
      "final-price",
      "activation",
      "ownership",
      "consumer-notice",
      "consumer-wait",
      "listing-intro",
      "listing-details",
      "dual-agency",
      "lead-paint",
      "listing-wait",
      "marketing-intro",
      "listing-wizard",
      "addon-mls",
      "addon-yard-sign",
      "addon-lockbox",
      "photos",
      "showing-prep",
      "broker-review",
      "description"
    ]);

    if (step === "intro" && /(start|begin|go|ready|yes|continue)/.test(lowerValue)) {
      setChatInput("");
      handleIntroContinue();
      return;
    }
    if (step === "features" && /(continue|next|done|run|pricing)/.test(lowerValue)) {
      setChatInput("");
      handleFeaturesContinue();
      return;
    }
    if (step === "valuation" && /(continue|next|go|run)/.test(lowerValue)) {
      setChatInput("");
      handleValuationStart();
      return;
    }
    if (step === "final-price" && /(suggested|use suggested)/.test(lowerValue)) {
      setChatInput("");
      useSuggestedPrice();
      return;
    }
    if (infoPrompt && /(yes|yep|yeah|sure|ok|okay)/.test(lowerValue)) {
      setChatInput("");
      handleInfoPromptYes();
      return;
    }
    if (infoPrompt && /(no|nope|not yet|tell me more|more)/.test(lowerValue)) {
      setChatInput("");
      handleInfoPromptNo();
      return;
    }
    if (cardOnlySteps.has(step) && !isLikelyQuestion(value)) {
      captureStepPromptSnapshot();
      addMessage("user", value);
      addMessage("assistant", getStepRepeatPrompt(step));
      setChatInput("");
      return;
    }

    const combinedHistory = [...messages, ...postStepMessages];
    const history = [
      ...combinedHistory.slice(-6).map((message) => ({ role: message.role, content: message.content })),
      { role: "user", content: value }
    ];
    addMessage("user", value);
    setChatInput("");
    setChatting(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: value,
          history,
          context: {
            step,
            address: data.address,
            details: data.details,
            addons: data.addons,
            finalPrice: data.finalPrice,
            valuation: data.valuation,
            seller: data.seller
          }
        })
      });
      const payload = await res.json();
      const reply = payload?.reply || "Thanks! I captured that. Let me know if you want to continue.";
      addMessage("assistant", reply);
      setSideQuestion(true);
    } catch {
      addMessage(
        "assistant",
        "Thanks! I captured that note. If you have a question, ask away or use the step card to continue."
      );
      setSideQuestion(true);
    } finally {
      setChatting(false);
    }
  };

  const totalAddonCost = data.addons.reduce((sum, id) => {
    const addon = ADDONS.find((item) => item.id === id);
    return sum + (addon?.price || 0);
  }, 0);

  const formatCurrency = (value?: number | null) => {
    if (!value || !Number.isFinite(value)) return "—";
    return `$${Number(value).toLocaleString()}`;
  };

  const renderStepCard = () => {
    switch (step) {
      case "intro":
        return (
          <div className="message assistant">
            <div className="card-bubble intro-bubble">
              <div className="assistant-intro-profile">
                <img src="/Ben-Hen-Head.jpg" alt="Benny Hen" />
                <span>Benny Hen</span>
              </div>
              <h3>
                Welcome <StepInfo label="About this step" text={stepHelp("intro", data.listingChoices)} />
              </h3>
              <TypewriterText text={INTRO_TEXT} onDone={() => setIntroComplete(true)} />
              <div className="subject-property-intro">
                <span>Subject property</span>
                <strong>{data.address}</strong>
                <p>
                  {propertyGreeting({
                    address: data.address,
                    propertyType: data.details.propertyType,
                    squareFeet: data.details.squareFeet,
                    bedrooms: data.details.bedrooms
                  })}
                </p>
                <p>
                  I found this property and pulled a few initial details: {getPropertySummaryText(data.details)}.
                  We&apos;ll verify those facts together before preparing pricing inputs, paperwork, and listing next steps.
                </p>
              </div>
              <HousePreview url={data.propertyPhoto?.url} caption={data.propertyPhoto?.caption} address={data.address} />
              <div className="quick-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleIntroContinue}
                >
                  Let’s get started
                </button>
              </div>
            </div>
          </div>
        );
      case "confirm":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Is this correct?</h3>
              <p className="step-intro">
                First, let’s confirm the basics I pulled. Property type, size, age, and use shape the entire seller workflow.
              </p>
              <div className="step-explainer">
                A clean property profile saves time later: better comps, cleaner paperwork, and fewer back-and-forth corrections before a licensed agent reviews the file.
              </div>
              <div className="summary-text">
                <strong>{data.address}</strong>
                <div style={{ marginTop: 6 }}>
                  {data.details.propertyType} · {formatKnownNumber(data.details.squareFeet, " sqft")} · built {formatKnownNumber(data.details.yearBuilt)}
                  {data.details.propertyType === "residential" && (
                    <> · {formatKnownNumber(data.details.bedrooms)} bd · {formatKnownNumber(data.details.bathrooms)} ba</>
                  )}
                  {data.details.propertyType !== "residential" && (
                    <> · {data.details.useType} · {formatKnownNumber(data.details.units)} units</>
                  )}
                </div>
              </div>
              <HousePreview url={data.propertyPhoto?.url} caption={data.propertyPhoto?.caption} address={data.address} />
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleConfirmYes}>
                  Looks right — continue
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why do we confirm this first?",
                      "Property type, size, and condition drive pricing models and comps. A quick confirmation saves time later."
                    )
                  }
                >
                  Why this matters
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleConfirmNo}>
                  Edit details
                </button>
              </div>
            </div>
          </div>
        );
      case "details":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Confirm property details</h3>
              <p className="step-intro">
                Update anything that’s off. This is where you correct the AI before it starts making pricing and paperwork assumptions.
              </p>
              <div className="step-explainer">
                These details feed the estimate and the Listing Agreement draft. If something is unknown, a reasonable estimate is fine for now.
              </div>
              <div className="form-grid form-grid-wide">
                <label>
                  Property Type
                  <select
                    className="select"
                    value={data.details.propertyType}
                    onChange={(e) =>
                      handlePropertyTypeChange(
                        e.target.value as "residential" | "commercial" | "industrial"
                      )
                    }
                  >
                    <option value="residential">Residential</option>
                    <option value="commercial">Commercial</option>
                    <option value="industrial">Industrial</option>
                  </select>
                </label>
                <label>
                  Year Built
                  <input
                    className="input"
                    type="number"
                    value={data.details.yearBuilt || ""}
                    placeholder="Unknown"
                    onChange={(e) => updateDetails({ yearBuilt: Number(e.target.value) })}
                  />
                </label>
                {data.details.propertyType === "residential" && (
                  <>
                    <label>
                      Bedrooms
                      <input
                        className="input"
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={data.details.bedrooms || ""}
                        placeholder="Unknown"
                        onChange={(e) => updateDetails({ bedrooms: normalizeBedrooms(e.target.value) })}
                      />
                    </label>
                    <label>
                      Bathrooms
                      <input
                        className="input"
                        type="number"
                        min={0}
                        step={0.5}
                        inputMode="decimal"
                        value={data.details.bathrooms || ""}
                        placeholder="Unknown"
                        onChange={(e) => updateDetails({ bathrooms: normalizeBathrooms(e.target.value) })}
                      />
                    </label>
                  </>
                )}
                <label>
                  Square Feet
                  <input
                    className="input"
                    type="number"
                    value={data.details.squareFeet || ""}
                    placeholder="Unknown"
                    onChange={(e) => updateDetails({ squareFeet: Number(e.target.value) })}
                  />
                </label>
                {data.details.propertyType !== "residential" && (
                  <>
                    <label>
                      Use Type
                      <select
                        className="select"
                        value={data.details.useType}
                        onChange={(e) =>
                          updateDetails({
                            useType: e.target.value as ListingData["details"]["useType"]
                          })
                        }
                      >
                        <option value="retail">Retail</option>
                        <option value="office">Office</option>
                        <option value="industrial">Industrial</option>
                        <option value="mixed">Mixed-use</option>
                        <option value="flex">Flex</option>
                        <option value="medical">Medical</option>
                        <option value="hospitality">Hospitality</option>
                      </select>
                    </label>
                    <label>
                      Units / Suites
                      <input
                        className="input"
                        type="number"
                        value={data.details.units}
                        onChange={(e) => updateDetails({ units: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Occupancy
                      <select
                        className="select"
                        value={data.details.occupancy}
                        onChange={(e) =>
                          updateDetails({
                            occupancy: e.target.value as ListingData["details"]["occupancy"]
                          })
                        }
                      >
                        <option value="owner-occupied">Owner-occupied</option>
                        <option value="leased">Leased</option>
                        <option value="vacant">Vacant</option>
                      </select>
                    </label>
                    <label>
                      Lease Type
                      <select
                        className="select"
                        value={data.details.leaseType}
                        onChange={(e) =>
                          updateDetails({
                            leaseType: e.target.value as ListingData["details"]["leaseType"]
                          })
                        }
                      >
                        <option value="n/a">N/A</option>
                        <option value="nnn">NNN</option>
                        <option value="gross">Gross</option>
                        <option value="modified">Modified Gross</option>
                      </select>
                    </label>
                  </>
                )}
                {data.details.propertyType === "industrial" && (
                  <>
                    <label>
                      Clear Height (ft)
                      <input
                        className="input"
                        type="number"
                        value={data.details.clearHeight}
                        onChange={(e) => updateDetails({ clearHeight: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      Dock Doors
                      <input
                        className="input"
                        type="number"
                        value={data.details.dockDoors}
                        onChange={(e) => updateDetails({ dockDoors: Number(e.target.value) })}
                      />
                    </label>
                  </>
                )}
                <label>
                  Condition
                  <select
                    className="select"
                    value={data.details.condition}
                    onChange={(e) =>
                      updateDetails({ condition: e.target.value as ListingData["details"]["condition"] })
                    }
                  >
                    <option value="new">New / Renovated</option>
                    <option value="great">Great</option>
                    <option value="good">Good</option>
                    <option value="fair">Fair</option>
                    <option value="fixer">Fixer</option>
                    <option value="rehab">Rehab</option>
                  </select>
                </label>
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleDetailsConfirm}>
                  Save updates
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why does property type matter?",
                      "Residential, commercial, and industrial follow different valuation methods and data sources."
                    )
                  }
                >
                  Why property type matters
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    addMessage("user", "No changes for now.");
                    addMessage("assistant", "All set — moving on to features.");
                    setStep("features");
                  }}
                >
                  Skip changes
                </button>
              </div>
            </div>
          </div>
        );
      case "features":
        {
          const featureOptions = getFeatureOptions();
          const hiddenFeatureCount = featureOptions.hidden.length;
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Features & condition highlights</h3>
              <p className="step-intro">
                Pick standout features so we can compare the property more intelligently and later turn the strongest points into marketing.
              </p>
              <div className="step-explainer">
                These features are sent into the pricing/comps review, so pick what is true. The app starts with the most common value signals and opens more options for larger or more complex properties.
              </div>
              <div className="feature-selected-summary">
                {data.details.features.length
                  ? `${data.details.features.length} selected: ${data.details.features.slice(0, 5).join(", ")}${data.details.features.length > 5 ? "..." : ""}`
                  : "No features selected yet."}
              </div>
              <div className="option-grid">
                {featureOptions.visible.map((feature) => (
                  <label
                    key={feature}
                    className={
                      data.details.features.includes(feature) ? "option-chip active" : "option-chip"
                    }
                  >
                    <input
                      type="checkbox"
                      checked={data.details.features.includes(feature)}
                      onChange={() => toggleFeature(feature)}
                    />
                    {feature}
                  </label>
                ))}
              </div>
              <div className="quick-actions">
                {hiddenFeatureCount > 0 && (
                  <button type="button" className="btn btn-ghost" onClick={() => setShowAllFeatures(true)}>
                    Show more features ({hiddenFeatureCount})
                  </button>
                )}
                {showAllFeatures && data.details.propertyType === "residential" && (
                  <button type="button" className="btn btn-ghost" onClick={() => setShowAllFeatures(false)}>
                    Show fewer
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={handleFeaturesContinue}>
                  Continue to pricing
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why do features matter?",
                      "Features help explain the property story and support better comp review."
                    )
                  }
                >
                  Why features matter
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleFeaturesContinue}>
                  Not sure yet
                </button>
              </div>
            </div>
          </div>
        );
        }
      case "valuation":
        const valuationSteps = [
          { icon: "🏠", label: "Property facts" },
          { icon: "🏘️", label: "Live comp data" },
          { icon: "📊", label: "Census context" },
          { icon: "🧠", label: "AI opinions" },
          { icon: "🔍", label: "Range check" },
          { icon: "✅", label: "Finalize" }
        ];
        const rangeLow = data.valuation.rangeLow ?? data.valuation.average ?? 0;
        const rangeHigh = data.valuation.rangeHigh ?? data.valuation.average ?? 0;
        const progressIndex = Math.min(
          valuationSteps.length - 1,
          Math.floor((valuationProgress / 100) * valuationSteps.length)
        );
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Pricing input & comps</h3>
              <p className="step-intro">
                Next, let’s organize a working pricing input using comps, local market context, and the property details we just confirmed.
              </p>
              <div className="step-explainer">
                This is not a final valuation or sale-price recommendation. It helps prepare the next review step with the licensed agent.
              </div>

              {valuationStage === "idle" && (
                <>
                  <div className="quick-actions">
                    <button type="button" className="btn btn-primary" onClick={handleValuationStart} disabled={loading}>
                      {loading ? "Reviewing..." : "Review pricing input"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() =>
                        pushInfoPrompt(
                          "How should I use this pricing input?",
                          "Use it as a working input for review. The final listing strategy should still be confirmed with property-specific context and broker guidance."
                        )
                      }
                    >
                      How to use this
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={skipValuationToFinalPrice}>
                      I already know my price
                    </button>
                  </div>
                </>
              )}

              {valuationStage === "running" && (
                <div className="valuation-theater">
                  <div className="valuation-progress">
                    <div className="valuation-progress-bar" style={{ width: `${valuationProgress}%` }} />
                  </div>
                  <div className="valuation-steps">
                    {valuationSteps.map((stepItem, idx) => (
                      <div
                        key={stepItem.label}
                        className={`valuation-step${idx <= progressIndex ? " active" : ""}`}
                      >
                        <span className="valuation-step-icon">{stepItem.icon}</span>
                        <span>{stepItem.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="thinking-row">
                    <span>SellerAI is reviewing the inputs</span>
                    <span className="thinking-dots">
                      <span className="thinking-dot" />
                      <span className="thinking-dot" />
                      <span className="thinking-dot" />
                    </span>
                  </div>
                  {valuationLog.length > 0 && (
                    <div className="valuation-log">
                      {valuationLog.map((line, idx) => (
                        <div
                          key={`${line}-${idx}`}
                          className={idx === valuationLog.length - 1 ? "highlight" : undefined}
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {valuationStage === "result" && data.valuation.average && (
                <>
                  <div className="valuation-result">
                    <div className="valuation-result-title">
                      Working pricing input for {data.address || "this property"}:
                    </div>
                    <div className="valuation-range">
                      {formatCurrency(rangeLow)} – {formatCurrency(rangeHigh)}
                    </div>
                    <div className="valuation-suggested">
                      Suggested Pricing Input: {formatCurrency(data.valuation.average)}
                    </div>
                    <div className="comp-meta" style={{ marginTop: 6 }}>
                      {data.valuation.basis === "live_comps"
                        ? "Based on live comparable data (RentCast) — not an appraisal."
                        : "Modeled estimate from property facts and AI opinions — no live comps were available. Not an appraisal."}
                    </div>
                  </div>
                  <div className="step-explainer">
                    Treat this as a working input, not a final valuation or final list price. It can support the Listing Agreement draft and later review.
                  </div>
                  <div className="quick-actions">
                    <button type="button" className="btn btn-primary" onClick={handleValuationAccept}>
                      Use this as working input
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={handleValuationDetails}>
                      Show me the details
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={handleValuationCustom}>
                      I want to enter my own price
                    </button>
                  </div>
                </>
              )}

              {valuationStage === "details" && (
                <>
                  <div className="summary-text">
                    {data.valuation.report ? (
                      <div style={{ whiteSpace: "pre-line" }}>{data.valuation.report}</div>
                    ) : (
                      "Here’s the breakdown behind the working pricing input."
                    )}
                  </div>
                  {data.valuation.comps && data.valuation.comps.length > 0 && (
                    <div className="comps-grid">
                      {data.valuation.comps.map((comp) => (
                        <div key={`${comp.address}-${comp.price}`} className="comp-card">
                          <div className="comp-address">{comp.address}</div>
                          <div className="comp-price">{formatCurrency(comp.price)}</div>
                          <div className="comp-meta">
                            {comp.sqft ? `${comp.sqft} sqft` : "Size n/a"}
                            {typeof comp.beds === "number" ? ` · ${comp.beds} bd` : ""}
                            {typeof comp.baths === "number" ? ` · ${comp.baths} ba` : ""}
                          </div>
                          {comp.soldDate && <div className="comp-meta">Sold: {comp.soldDate}</div>}
                          {comp.listedDate && <div className="comp-meta">Listed: {comp.listedDate}</div>}
                          {typeof comp.daysOnMarket === "number" && (
                            <div className="comp-meta">Days on market: {comp.daysOnMarket}</div>
                          )}
                          {typeof comp.distanceMiles === "number" && (
                            <div className="comp-meta">Distance: {comp.distanceMiles} mi</div>
                          )}
                          {comp.source && <div className="comp-meta">Source: {comp.source}</div>}
                          {comp.condition && <div className="comp-meta">Condition: {comp.condition}</div>}
                          {comp.features && comp.features.length > 0 && (
                            <div className="comp-meta">Features: {comp.features.slice(0, 4).join(", ")}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {data.details.propertyType === "commercial" && data.valuation.market && (
                    <div className="market-card">
                      <div className="market-title">Commercial market snapshot</div>
                      <div className="market-grid">
                        {typeof data.valuation.market.vacancyRate === "number" && (
                          <div>Vacancy: {data.valuation.market.vacancyRate}%</div>
                        )}
                        {typeof data.valuation.market.absorptionRate === "number" && (
                          <div>Absorption: {data.valuation.market.absorptionRate}%</div>
                        )}
                        {data.valuation.market.capRateRange && (
                          <div>Cap rate range: {data.valuation.market.capRateRange}</div>
                        )}
                        {typeof data.valuation.market.avgDom === "number" && (
                          <div>Avg DOM: {data.valuation.market.avgDom} days</div>
                        )}
                        {data.valuation.market.inventoryLevel && (
                          <div>Inventory: {data.valuation.market.inventoryLevel}</div>
                        )}
                        {data.valuation.market.submarket && (
                          <div>Submarket: {data.valuation.market.submarket}</div>
                        )}
                      </div>
                      {data.valuation.market.trendNotes && (
                        <div className="market-notes">{data.valuation.market.trendNotes}</div>
                      )}
                    </div>
                  )}
                  {data.valuation.rentalComps && data.valuation.rentalComps.length > 0 && (
                    <div className="comps-grid">
                      {data.valuation.rentalComps.map((comp) => (
                        <div key={`${comp.address}-${comp.rent}`} className="comp-card">
                          <div className="comp-address">{comp.address}</div>
                          <div className="comp-price">{formatCurrency(comp.rent)} / mo</div>
                          {comp.sqft && <div className="comp-meta">{comp.sqft} sqft</div>}
                          {comp.date && <div className="comp-meta">{comp.date}</div>}
                          {comp.leaseType && <div className="comp-meta">Lease: {comp.leaseType}</div>}
                          {comp.occupancy && <div className="comp-meta">Occupancy: {comp.occupancy}</div>}
                          {typeof comp.termMonths === "number" && (
                            <div className="comp-meta">Term: {comp.termMonths} months</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {data.details.propertyType === "industrial" &&
                    data.valuation.replacementExamples &&
                    data.valuation.replacementExamples.length > 0 && (
                      <div className="replacement-grid">
                        {data.valuation.replacementExamples.map((example) => (
                          <div key={`${example.address}-${example.cost}`} className="comp-card">
                            <div className="comp-address">{example.address}</div>
                            <div className="comp-price">{formatCurrency(example.cost)}</div>
                            {example.sqft && <div className="comp-meta">{example.sqft} sqft</div>}
                            {example.year && <div className="comp-meta">Year: {example.year}</div>}
                            {typeof example.distanceMiles === "number" && (
                              <div className="comp-meta">Distance: {example.distanceMiles} mi</div>
                            )}
                            {example.type && <div className="comp-meta">Type: {example.type}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  <div className="quick-actions">
                    <button type="button" className="btn btn-primary" onClick={handleValuationAccept}>
                      Looks good — continue
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={handleValuationCustom}>
                      I will set my price
                    </button>
                  </div>
                </>
              )}

              {valuationStage === "custom" && (
                <>
                  <div className="summary-text">What price did you have in mind?</div>
                  <label>
                    Enter your target price
                    <input
                      className="input"
                      value={customPriceInput}
                      onChange={(e) => setCustomPriceInput(e.target.value)}
                      placeholder="$700,000"
                    />
                  </label>
                  {customPriceError && <div className="summary-text">{customPriceError}</div>}
                  <div className="quick-actions">
                    <button type="button" className="btn btn-primary" onClick={submitCustomPrice}>
                      Use this price
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={handleValuationAccept}>
                      Use suggested value instead
                    </button>
                  </div>
                </>
              )}

              {valuationStage === "reason" && (
                <>
                  <div className="summary-text">
                    Can you share what you’re basing that value on? Comps, recent offers, upgrades, or any context is
                    helpful.
                  </div>
                  <label>
                    Your reasoning
                    <textarea
                      className="textarea"
                      value={customReasonInput}
                      onChange={(e) => setCustomReasonInput(e.target.value)}
                      placeholder="Share comps, upgrades, offers, or any reasoning…"
                    />
                  </label>
                  {customReasonError && <div className="summary-text">{customReasonError}</div>}
                  <div className="quick-actions">
                    <button type="button" className="btn btn-primary" onClick={submitCustomReason}>
                      Submit reasoning
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={handleValuationAccept}>
                      Use suggested value instead
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      case "acknowledgements":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Acknowledgements & seller info</h3>
              <p className="step-intro">
                Quick compliance and contact details so the licensed agent has a clean file to review.
              </p>
              <div className="step-explainer">
                This is the part FSBO sellers usually have to chase manually. We collect it early so the listing can move faster without losing the protections of agency and MLS compliance.
              </div>
              <div className="seller-info-panel">
                <div className="seller-info-header">
                  <span className="seller-info-kicker">Seller file</span>
                  <strong>Where should the brokerage team reach you?</strong>
                </div>
                <div className="seller-info-grid">
                  <label className="seller-info-field">
                    Full Name
                    <input
                      className="input"
                      ref={sellerNameRef}
                      autoComplete="name"
                      aria-invalid={sellerInfoAttempted && !data.seller.name.trim()}
                      aria-describedby="seller-name-error"
                      value={data.seller.name}
                      placeholder="Seller name"
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          seller: { ...prev.seller, name: e.target.value }
                        }))
                      }
                    />
                    {sellerInfoAttempted && !data.seller.name.trim() && <span id="seller-name-error" role="alert" className="field-error">Enter your full name to continue.</span>}
                  </label>
                  <label className="seller-info-field">
                    Email
                    <input
                      className="input"
                      type="email"
                      ref={sellerEmailRef}
                      autoComplete="email"
                      aria-describedby="seller-email-error"
                      value={data.seller.email}
                      placeholder="name@email.com"
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          seller: { ...prev.seller, email: e.target.value }
                        }))
                      }
                    />
                    {sellerInfoAttempted && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.seller.email.trim()) && <span id="seller-email-error" role="alert" className="field-error">Enter a valid email to continue.</span>}
                  </label>
                  <label className="seller-info-field">
                    Phone
                    <input
                      className="input"
                      value={data.seller.phone}
                      placeholder="(555) 555-5555"
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          seller: { ...prev.seller, phone: e.target.value }
                        }))
                      }
                    />
                  </label>
                  <p className="tcpa-consent">
                    By entering your phone number and email and continuing, you agree that Benny Hen and Quinn &amp; Wilson, Inc. REALTORS® may contact you about this property and your listing by phone call, text message, and email, including with automated technology. Consent is not a condition of any service. Message and data rates may apply; reply STOP to opt out of texts.{" "}
                    <a href="https://housingpa.com/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
                  </p>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={data.acknowledgements.tcpa === true}
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          acknowledgements: { ...prev.acknowledgements, tcpa: e.target.checked }
                        }))
                      }
                    />
                    I agree to be contacted as described above.
                  </label>
                </div>
                <div className="owner-confirm-panel">
                  <div>
                    <strong>Are you the official owner of the property?</strong>
                    <p>This tells the brokerage who can sign, and whether someone else has authority to act for the owner.</p>
                  </div>
                  <div className="owner-toggle-group" role="group" aria-label="Official owner confirmation">
                    <button
                      type="button"
                      className={data.paperwork.officialOwner === true ? "owner-toggle active" : "owner-toggle"}
                      ref={ownerAnswerRef}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: { ...prev.paperwork, officialOwner: true, ownerRole: "owner" }
                        }))
                      }
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className={data.paperwork.officialOwner === false ? "owner-toggle active" : "owner-toggle"}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: {
                            ...prev.paperwork,
                            officialOwner: false,
                            ownerRole: "representative"
                          }
                        }))
                      }
                    >
                      No
                    </button>
                  </div>
                </div>
                {sellerInfoAttempted && typeof data.paperwork.officialOwner !== "boolean" && <p role="alert" className="field-error">Choose Yes or No for property ownership.</p>}
                <div className="ack-list">
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={data.acknowledgements.agency}
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          acknowledgements: { ...prev.acknowledgements, agency: e.target.checked }
                        }))
                      }
                    />
                    I understand that Benny Hen, Associate Broker, and Quinn &amp; Wilson, Inc. REALTORS® will act as my listing (seller) agent, and that before any listing agreement I will review and sign the Pennsylvania Consumer Notice, which explains the business relationships available to me.{" "}
                    <a href="/docs/consumer-notice.pdf" target="_blank" rel="noopener noreferrer">Read the PA Consumer Notice</a>.
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={data.acknowledgements.fairHousing}
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          acknowledgements: { ...prev.acknowledgements, fairHousing: e.target.checked }
                        }))
                      }
                    />
                    I understand that federal, Pennsylvania, and local fair housing laws prohibit discrimination in the sale or advertising of housing based on race, color, religion, sex (including sexual orientation and gender identity), disability, familial status, national origin, ancestry, age, or use of a support or guide animal, and I will not ask my agent to act in a discriminatory way.{" "}
                    <a href="/fair-housing" target="_blank" rel="noopener noreferrer">Fair Housing Statement</a>.
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={data.acknowledgements.mls}
                      onChange={(e) =>
                        setData((prev) => ({
                          ...prev,
                          acknowledgements: { ...prev.acknowledgements, mls: e.target.checked }
                        }))
                      }
                    />
                    I consent to MLS entry.
                  </label>
                </div>
                <div className="notice-next-step">
                  <span className="notice-badge">Next</span>
                  <div>
                    <strong>Read and sign the PA Consumer Notice</strong>
                    <p>
                      After you proceed, the Consumer Notice opens on screen so you can read it and sign with your finger, stylus, or mouse. This is not a contract. It is a mandatory Pennsylvania disclosure step.
                    </p>
                  </div>
                </div>
              </div>
              <div className="quick-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleAcknowledgementsContinue}
                >
                  Confirm my email
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why do we need this?",
                      "Regulations require disclosures and contact info before we can list or activate the property."
                    )
                  }
                >
                  Why do we need this?
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Can I finish this later?",
                      "Yes — but we’ll need these checked before activation."
                    )
                  }
                >
                  Finish later
                </button>
              </div>
            </div>
          </div>
        );
      case "final-price":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Comps & working price estimate</h3>
              <p className="step-intro">
                Confirm the working estimate we’ll carry into the Listing Agreement draft.
              </p>
              <div className="step-explainer">{PRICE_REASSURANCE}</div>
              <div className="summary-text">
                {(data.valuation.comps || []).length === 0
                  ? "No comps loaded yet."
                  : data.valuation.comps?.map((comp, idx) => (
                      <div key={`${comp.address}-${idx}`}>
                        {comp.address} — ${comp.price.toLocaleString()}
                      </div>
                    ))}
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={useSuggestedPrice}>
                  Use suggested price
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "I want to enter my own price.",
                      "Go for it — type the price below and we’ll adjust the strategy around it."
                    )
                  }
                >
                  Enter my own price
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Any pricing strategy tips?",
                      "Pricing slightly below market can drive competition; pricing at market balances speed and value."
                    )
                  }
                >
                  Pricing strategy tips
                </button>
              </div>
              <label>
                Working estimate for agreement
                <input
                  className="input"
                  type="number"
                  value={data.finalPrice || ""}
                  onChange={(e) =>
                    setData((prev) => ({
                      ...prev,
                      finalPrice: Number(e.target.value)
                    }))
                  }
                />
              </label>
              <div className="card-actions">
                <button type="button" className="btn btn-primary" onClick={handleFinalPriceContinue}>
                  Continue
                </button>
              </div>
            </div>
          </div>
        );
      case "photos":
        return (
          <PhotoStudio
            plan={data.photoPlan === "pro" ? "pro" : "own"}
            items={data.photoItems || []}
            consent={data.photoConsent === true}
            photographerFee={DEFAULT_CHARGES.photographer}
            onChange={(items) => setData((prev) => ({ ...prev, photoItems: items, photos: items.map((item) => item.name), photosDeferred: false }))}
            onConsent={(value) => setData((prev) => ({ ...prev, photoConsent: value }))}
            onContinue={handlePhotosContinue}
          />
        );
      case "description":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Draft the property description</h3>
              <p className="step-intro">
                Tell me the tone or highlights you want — I can draft it for you.
              </p>
              <div className="step-explainer">
                The description should turn facts into buyer motivation: what the property is, why it matters, and what makes it easy to imagine owning.
              </div>
              <textarea
                className="textarea"
                value={data.description}
                onChange={(e) => setData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Describe highlights, renovations, and neighborhood perks."
              />
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleDescriptionContinue}>
                  Continue
                </button>
                <button type="button" className="btn btn-ghost" onClick={generateDescriptionDraft}>
                  Generate starter draft
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    addMessage("user", "Let’s draft this later.");
                    addMessage("assistant", "No problem — we can circle back anytime.");
                    setStep("dashboard");
                  }}
                >
                  Draft later
                </button>
              </div>
            </div>
          </div>
        );
      case "activation":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Activate listing</h3>
              <p className="step-intro">
                We’ll verify your email so the listing dashboard and paperwork stay tied to the right seller.
              </p>
              <div className="step-explainer">
                This protects the file and keeps future signatures, updates, and agent communication connected to you.
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={sendActivationEmail} disabled={loading}>
                  {loading ? "Sending..." : "Send activation email"}
                </button>
                {!isServerAuthAvailable() && (
                  <button type="button" className="btn btn-ghost" onClick={handleActivationContinue}>
                    Continue without email
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Where is this sent?",
                      "We’ll send it to the email you entered in the seller info step."
                    )
                  }
                >
                  Where is this sent?
                </button>
              </div>
              {activationCode && (
                <div className="form-grid" style={{ marginTop: 12 }}>
                  <label>
                    Activation Code
                    <input
                      className="input"
                      value={activationInput}
                      onChange={(e) => setActivationInput(e.target.value)}
                      placeholder="Enter the 6-digit code"
                    />
                  </label>
                </div>
              )}
              {activationCode && (
                <div className="quick-actions">
                  <button type="button" className="btn btn-primary" onClick={verifyActivationCode}>
                    Verify code
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={sendActivationEmail}>
                    Resend code
                  </button>
                </div>
              )}
              {activationLink && (
                <p className="summary-text">Activation link: {activationLink}</p>
              )}
            </div>
          </div>
        );
      case "ownership":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Paperwork kickoff</h3>
              <p className="step-intro">
                Now that we have a working pricing input, it’s time to approve paperwork sent by eSign.
              </p>
              <div className="step-explainer">
                The goal is to keep this feeling simple while still doing the licensed-agent and compliance work correctly behind the scenes.
              </div>
              <p className="summary-text">Are you the owner of the property or a representative?</p>
              <div className="quick-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleOwnerRoleSelect("owner")}
                >
                  I’m the owner
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleOwnerRoleSelect("representative")}
                >
                  I’m a representative
                </button>
              </div>
            </div>
          </div>
        );
      case "consumer-notice":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>
                Consumer Notice <StepInfo label="How e-signing works" text={ESIGN_PLAIN_HELP} />
              </h3>
              <p className="step-intro">{CONSUMER_NOTICE_LINE}</p>
              <div className="step-explainer">
                Please read the Consumer Notice on screen and sign below so we can continue. This is not a listing agreement or sales contract.
              </div>
              <p className="summary-text">
                <a href={consumerNoticeVideoUrl(process.env.NEXT_PUBLIC_CONSUMER_NOTICE_VIDEO_URL)} target="_blank" rel="noopener noreferrer">Watch a short explainer of the PA Consumer Notice</a>
              </p>
              {youtubeEmbedUrl(consumerNoticeVideoUrl(process.env.NEXT_PUBLIC_CONSUMER_NOTICE_VIDEO_URL)) ? (
                <iframe
                  className="showing-frame"
                  title="PA Consumer Notice explainer"
                  src={youtubeEmbedUrl(consumerNoticeVideoUrl(process.env.NEXT_PUBLIC_CONSUMER_NOTICE_VIDEO_URL)) || undefined}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : null}
              <div className="consumer-notice-panel">
                <div className="consumer-notice-reader">
                  <div className="consumer-notice-reader-header">
                    <strong>PA Consumer Notice</strong>
                    <button
                      type="button"
                      className="consumer-expand-button"
                      onClick={() => setConsumerPdfExpanded(true)}
                      aria-label="Open Consumer Notice large"
                    >
                      □
                    </button>
                  </div>
                  <iframe
                    title="Pennsylvania Consumer Notice"
                    src="/docs/consumer-notice.pdf"
                    className="consumer-notice-iframe"
                  />
                </div>
                <div className="consumer-sign-panel">
                  <div className="sign-field">
                    <label>Signer</label>
                    <div className="sign-value">{data.seller.name || "Add your full name above first"}</div>
                  </div>
                  <div className="sign-field">
                    <label>Property</label>
                    <div className="sign-value">{data.address}</div>
                  </div>
                  <div className="sign-field">
                    <label>Signature</label>
                    <canvas
                      ref={consumerSignatureCanvasRef}
                      className="signature-pad consumer-signature-pad"
                      onPointerDown={startConsumerSignature}
                      onPointerMove={drawConsumerSignature}
                      onPointerUp={stopConsumerSignature}
                      onPointerLeave={stopConsumerSignature}
                      onPointerCancel={stopConsumerSignature}
                    />
                    <div className="consumer-signature-help">Sign with your finger, stylus, or mouse — or use a typed signature.</div>
                  </div>
                  {consumerNoticeError && <p className="sign-error">{consumerNoticeError}</p>}
                </div>
              </div>
              <div className="quick-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={signConsumerNoticeInline}
                  disabled={consumerNoticeSigning}
                >
                  {consumerNoticeSigning ? "Signing..." : "I read it — sign and continue"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={clearConsumerSignature}>
                  Clear signature
                </button>
                <button type="button" className="btn btn-ghost" onClick={useTypedConsumerSignature}>
                  Use typed signature
                </button>
                <a className="btn btn-ghost" href="/docs/consumer-notice.pdf" target="_blank" rel="noreferrer">
                  Open PDF in new tab
                </a>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "What is the Consumer Notice?",
                      "It’s a required disclosure that outlines the consumer relationship and key rights before we proceed."
                    )
                  }
                >
                  What is it?
                </button>
              </div>
            </div>
          </div>
        );
      case "consumer-wait":
        {
          const isCommercialLike =
            data.details.propertyType === "commercial" || data.details.propertyType === "industrial";
          const showMultiFamilyToggle = data.details.propertyType === "residential";
          const showUploads = data.paperwork.isMultiFamily || isCommercialLike;
          const docList = data.paperwork.isMultiFamily ? MULTIFAMILY_DOCS : COMMERCIAL_DOCS;
          return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Pending Consumer Notice</h3>
              <p className="step-intro">
                The app is paused here until the Consumer Notice is reviewed and signed.
              </p>
              <div className="step-explainer">
                This is not a contract. It is a mandatory Pennsylvania disclosure step that must be reviewed before we continue the listing workflow.
              </div>
              <div className="pending-panel">
                <div className="pending-status">
                  <span className="pending-dot" />
                  <div>
                    <strong>Signature needed</strong>
                    <p>Open the Consumer Notice on screen and sign with your finger, stylus, or mouse.</p>
                  </div>
                </div>
                <dl className="pending-details">
                  <div>
                    <dt>Seller</dt>
                    <dd>{data.seller.name || "Not entered"}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{data.seller.email || "Not entered"}</dd>
                  </div>
                  <div>
                    <dt>Official owner</dt>
                    <dd>
                      {data.paperwork.officialOwner === true
                        ? "Yes"
                        : data.paperwork.officialOwner === false
                        ? "No"
                        : "Not confirmed"}
                    </dd>
                  </div>
                  <div>
                    <dt>Working estimate</dt>
                    <dd>{formatCurrency(data.finalPrice || data.valuation.average)}</dd>
                  </div>
                </dl>
              </div>
              <div className="quick-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setStep("consumer-notice")}
                  disabled={loading}
                >
                  Open Consumer Notice
                </button>
              </div>

              <div style={{ marginTop: 16 }}>
                <p className="summary-text">
                  While we wait, want to share more info or ask anything?
                </p>
                <div className="quick-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("buying")}>
                    I plan to buy another property
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("ask1031")}>
                    Tell me about 1031 exchange
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("notSure")}>
                    Not sure yet
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("no")}>
                    Not now
                  </button>
                </div>
              </div>

              {showMultiFamilyToggle && (
                <div style={{ marginTop: 18 }}>
                  <p className="summary-text">Is this a multi-family property?</p>
                  <div className="option-grid">
                    <button
                      type="button"
                      className={data.paperwork.isMultiFamily ? "option-chip active" : "option-chip"}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: { ...prev.paperwork, isMultiFamily: true }
                        }))
                      }
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className={!data.paperwork.isMultiFamily ? "option-chip active" : "option-chip"}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: { ...prev.paperwork, isMultiFamily: false }
                        }))
                      }
                    >
                      No
                    </button>
                  </div>
                </div>
              )}

              {showUploads && (
                <div style={{ marginTop: 18 }}>
                  <p className="summary-text">
                    Optional while we wait: upload or email supporting documents (we’ll automate this later).
                  </p>
                  <div className="doc-tags">
                    {docList.map((doc) => (
                      <span key={doc} className="doc-tag">
                        {doc}
                      </span>
                    ))}
                  </div>
                  <input type="file" multiple onChange={(e) => handleUploadFiles(e.target.files)} />
                  {data.paperwork.extraUploads.length > 0 && (
                    <p className="summary-text">Selected: {data.paperwork.extraUploads.join(", ")}</p>
                  )}
                  <div className="quick-actions">
                    <button type="button" className="btn btn-ghost" onClick={notifyDocumentUpload} disabled={loading}>
                      Notify agent
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          );
        }
      case "listing-intro":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>
                Listing agreement <StepInfo label="About the listing agreement" text={stepHelp("listing-intro", data.listingChoices)} />
              </h3>
              <p className="step-intro">{LISTING_INTRO_LINE}</p>
              <div className="step-explainer">
                It is an exclusive agreement for a period of 6 months. The proposed total broker’s fee is 5%. Broker fees are not set by law and are negotiable between you and the broker.
              </div>
              <p className="summary-text">
                You can preview the blank standard agreement on the next screen, answer a few questions, and then sign.
              </p>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleListingIntroContinue}>
                  Send me the agreement now
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setListingAgreementExplainerOpen(true)}
                >
                  How does this work exactly?
                </button>
              </div>
            </div>
          </div>
        );
      case "listing-details":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Finalize listing agreement details</h3>
              <p className="step-intro">
                Great! Please click here and I will generate that for you and send it to your Agent for review.
              </p>
              <div className="step-explainer">
                This can take between 5-60 minutes. We will notify you when ready.
              </div>
              <div className="form-grid">
                <label>
                  Final Listing Price
                  <input
                    className="input"
                    type="number"
                    value={data.finalPrice || ""}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        finalPrice: Number(e.target.value)
                      }))
                    }
                  />
                </label>
                <label>
                  Mailing Address
                  <input
                    className="input"
                    value={data.paperwork.mailingAddress}
                    onChange={(e) =>
                      setData((prev) => ({
                        ...prev,
                        paperwork: { ...prev.paperwork, mailingAddress: e.target.value }
                      }))
                    }
                    placeholder="Street, City, State, Zip"
                  />
                </label>
              </div>
              <div className="summary-text" style={{ marginTop: 12 }}>
                Proposed broker’s fee at settlement: 5% (commissions are negotiable)
              </div>
              <div className="option-grid" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className={
                    data.paperwork.brokerFeeConsent === true && data.paperwork.brokerFeePercent === 5 ? "option-chip active" : "option-chip"
                  }
                  onClick={() =>
                    setData((prev) => ({
                      ...prev,
                      paperwork: { ...prev.paperwork, brokerFeeConsent: true, brokerFeePercent: 5 }
                    }))
                  }
                >
                  I agree
                </button>
                <button
                  type="button"
                  className={
                    data.paperwork.brokerFeeConsent === false && data.paperwork.brokerFeePercent === 5 ? "option-chip active" : "option-chip"
                  }
                  onClick={() =>
                    setData((prev) => ({
                      ...prev,
                      paperwork: { ...prev.paperwork, brokerFeeConsent: false, brokerFeePercent: 5 }
                    }))
                  }
                >
                  I don’t agree
                </button>
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleListingDetailsContinue}>
                  Generate and send to Agent
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "How does the broker fee work?",
                      "The proposed total broker fee for this SellerAI listing path is 5%, payable at settlement. Commissions are not set by law and are negotiable; you can discuss the fee with your agent before signing."
                    )
                  }
                >
                  How does this work?
                </button>
              </div>
            </div>
          </div>
        );
      case "dual-agency":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Dual agency acknowledgement</h3>
              <p className="step-intro">
                Dual agency happens if we represent both the seller and the buyer in the same transaction.
              </p>
              <div className="step-explainer">
                This is a disclosure step. It helps keep the transaction transparent before any buyer-side relationship exists.
              </div>
              <div className="option-grid">
                <button
                  type="button"
                  className={
                    data.paperwork.dualAgencyConsent === true ? "option-chip active" : "option-chip"
                  }
                  onClick={() =>
                    setData((prev) => ({
                      ...prev,
                      paperwork: { ...prev.paperwork, dualAgencyConsent: true }
                    }))
                  }
                >
                  I acknowledge
                </button>
                <button
                  type="button"
                  className={
                    data.paperwork.dualAgencyConsent === false ? "option-chip active" : "option-chip"
                  }
                  onClick={() =>
                    setData((prev) => ({
                      ...prev,
                      paperwork: { ...prev.paperwork, dualAgencyConsent: false }
                    }))
                  }
                >
                  I do not agree
                </button>
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={handleDualAgencyContinue}>
                  Continue
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why do we disclose dual agency?",
                      "State law requires disclosure if the same brokerage represents both sides."
                    )
                  }
                >
                  Why do we disclose this?
                </button>
              </div>
            </div>
          </div>
        );
      case "lead-paint":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Lead-based paint disclosure</h3>
              <p className="step-intro">Was the home built before 1978?</p>
              <div className="step-explainer">
                If the property may be subject to lead-based paint rules, we need to know before marketing and paperwork move forward.
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={() => handleLeadPaintContinue("yes")}>
                  Yes
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => handleLeadPaintContinue("no")}>
                  No
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    pushInfoPrompt(
                      "Why do we ask?",
                      "Federal law requires lead paint disclosures for homes built before 1978."
                    )
                  }
                >
                  Why do we ask?
                </button>
              </div>
            </div>
          </div>
        );
      case "listing-wait":
        {
          const isCommercialLike =
            data.details.propertyType === "commercial" || data.details.propertyType === "industrial";
          const showMultiFamilyToggle = data.details.propertyType === "residential";
          const showUploads = data.paperwork.isMultiFamily || isCommercialLike;
          const docList = data.paperwork.isMultiFamily ? MULTIFAMILY_DOCS : COMMERCIAL_DOCS;
          return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>Waiting for Agent review</h3>
              <p className="step-intro">
                Your Listing Agreement request was sent to your Agent for review and eSign preparation.
              </p>
              <div className="step-explainer">
                Sign here when you are ready. Benny is also notified to send the same agreement through the brokerage e-sign system.
              </div>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={signListingAgreement} disabled={loading}>
                  {loading ? "Signing..." : "Sign the agreement"}
                </button>
              </div>
              <p className="summary-text">
                You can leave this page open or come back later. The chat moves on after the signature is saved.
              </p>
              <div className="thinking-row">
                <span>Waiting for Agent release</span>
                <span className="thinking-dots">
                  <span className="thinking-dot" />
                  <span className="thinking-dot" />
                  <span className="thinking-dot" />
                </span>
              </div>
              <div style={{ marginTop: 16 }}>
                <p className="summary-text">
                  While we wait, want to share more info or ask anything?
                </p>
                <div className="quick-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("buying")}>
                    I plan to buy another property
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("ask1031")}>
                    Tell me about 1031 exchange
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("notSure")}>
                    Not sure yet
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => handleWaitingConversation("no")}>
                    Not now
                  </button>
                </div>
              </div>

              {showMultiFamilyToggle && (
                <div style={{ marginTop: 18 }}>
                  <p className="summary-text">Is this a multi-family property?</p>
                  <div className="option-grid">
                    <button
                      type="button"
                      className={data.paperwork.isMultiFamily ? "option-chip active" : "option-chip"}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: { ...prev.paperwork, isMultiFamily: true }
                        }))
                      }
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className={!data.paperwork.isMultiFamily ? "option-chip active" : "option-chip"}
                      onClick={() =>
                        setData((prev) => ({
                          ...prev,
                          paperwork: { ...prev.paperwork, isMultiFamily: false }
                        }))
                      }
                    >
                      No
                    </button>
                  </div>
                </div>
              )}

              {showUploads && (
                <div style={{ marginTop: 18 }}>
                  <p className="summary-text">
                    Optional while we wait: upload or email supporting documents (we’ll automate this later).
                  </p>
                  <div className="doc-tags">
                    {docList.map((doc) => (
                      <span key={doc} className="doc-tag">
                        {doc}
                      </span>
                    ))}
                  </div>
                  <input type="file" multiple onChange={(e) => handleUploadFiles(e.target.files)} />
                  {data.paperwork.extraUploads.length > 0 && (
                    <p className="summary-text">Selected: {data.paperwork.extraUploads.join(", ")}</p>
                  )}
                  <div className="quick-actions">
                    <button type="button" className="btn btn-ghost" onClick={notifyDocumentUpload} disabled={loading}>
                      Notify agent
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          );
        }
      case "listing-wizard":
        return (
          <AgreementWizard
            address={data.address}
            price={data.finalPrice || data.valuation.average || null}
            onSubmit={handleWizardSubmit}
          />
        );
      case "addon-mls":
        return (
          <AddonPrompt
            title="MLS and listing websites"
            body="You asked for the MLS and the other listing websites. This step is required before the broker can finish the file."
            help="The brokerage submits the property. You do not have to visit each website yourself."
            onContinue={() => finishAddon("addon-mls")}
          />
        );
      case "addon-yard-sign":
        return (
          <AddonPrompt
            title="Yard sign"
            body="The sign is ordered and shipped to you. When it arrives, place it where buyers can see it from the street."
            help="You do not install a post for the brokerage. You only place the sign that is shipped to you."
            onContinue={() => finishAddon("addon-yard-sign")}
          />
        );
      case "addon-lockbox":
        return (
          <AddonPrompt
            title="Lockbox delivery"
            body={`Someone will bring a lockbox. That visit is its own charge of $${DEFAULT_CHARGES.lockboxInstall}.`}
            help="Using a lockbox you already own does not add this charge. This step exists because you asked for someone to bring one."
            onContinue={() => finishAddon("addon-lockbox")}
          />
        );
      case "marketing-intro":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>
                Photos <StepInfo label="About photos" text={stepHelp("marketing-intro", data.listingChoices)} />
              </h3>
              <p className="step-intro">The agreement is signed. Photos come next.</p>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={() => { setData((prev) => ({ ...prev, photoPlan: "own" })); setStep("photos"); }}>
                  I’ll take my own photos
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => { setData((prev) => ({ ...prev, photoPlan: "pro" })); setStep("photos"); }}>
                  Send me a professional photographer (${DEFAULT_CHARGES.photographer})
                </button>
              </div>
            </div>
          </div>
        );
      case "showing-prep":
        return (
          <ShowingPrep
            videoUrl={process.env.NEXT_PUBLIC_SHOWING_PREP_VIDEO_URL}
            onContinue={() => {
              setData((prev) => ({ ...prev, showingPrepSeen: true }));
              setStep("broker-review");
            }}
          />
        );
      case "broker-review":
        return (
          <BrokerSend
            consentText={finalConsentText(brokerFeeAmount(Number(data.finalPrice || data.valuation.average || 0), data.listingChoices?.commissionPercent || DEFAULT_CHARGES.commissionPercent))}
            checked={data.finalConsent === true}
            busy={loading}
            onCheck={(value) => setData((prev) => ({ ...prev, finalConsent: value }))}
            onSubmit={submitToBroker}
          />
        );
      case "dashboard":
        return (
          <div className="message assistant">
            <div className="card-bubble">
              <h3>With your broker</h3>
              <p className="step-intro">The package is in broker review. It does not go online until that review is finished.</p>
              <div className="step-explainer">
                You can follow the remaining tasks from the dashboard while Benny reviews the file.
              </div>
              <p className="summary-text">Next tasks:</p>
              <ul className="summary-text" style={{ paddingLeft: 16 }}>
                {TASKS.map((task) => (
                  <li key={task}>{task}</li>
                ))}
              </ul>
              <div className="quick-actions">
                <button type="button" className="btn btn-primary" onClick={() => router.push("/dashboard")}>
                  Go to dashboard
                </button>
                <button type="button" className="btn btn-ghost" onClick={handleNewListing}>
                  Start another listing
                </button>
              </div>
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  const workflowProgress = progressForStep(view === "landing" ? "intro" : step, data.listingChoices);
  const navItems = journeyNav(view === "landing" ? "intro" : step, data.listingChoices);
  const addressSidebarItems = listingHistory
    .filter((item) => item.address.trim().length > 0)
    .slice(0, 10);
  const hasActiveAddress = data.address.trim().length > 0;

  const handleRefreshApp = () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ data, messages, view, step, addressInput }));
      localStorage.setItem(LISTING_KEY, JSON.stringify(data));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(listingHistory));
    } catch {
      setRefreshing(false);
      setFeedback("Your browser couldn't save your latest changes. Refresh was cancelled to protect your work.");
      return;
    }
    window.location.reload();
  };

  const resizeSidebar = (width: number) => {
    const nextWidth = Math.min(440, Math.max(220, width));
    setSidebarWidth(nextWidth);
    localStorage.setItem("seller_sidebar_width", String(nextWidth));
  };
  const toggleProperties = () => {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopSidebarClosed(closed => {
        localStorage.setItem("seller_sidebar_closed", String(!closed));
        return !closed;
      });
    } else setPropertiesOpen(open => !open);
    setHelpMenuOpen(false);
  };

  return (
    <div className={`app-shell seller-app ${propertiesOpen ? "properties-open" : ""} ${desktopSidebarClosed ? "desktop-sidebar-closed" : ""}`} style={{ "--seller-sidebar-width": `${desktopSidebarClosed ? 0 : sidebarWidth}px` } as React.CSSProperties}>
      {propertiesOpen && <button className="properties-backdrop" aria-label="Close properties" onClick={() => setPropertiesOpen(false)} />}
      <aside className="seller-address-sidebar" aria-label="Saved properties">
        <div className="seller-address-sidebar-header">
          <div>
            <div className="seller-address-sidebar-title">Properties</div>
            <p>Sell more than one property from one place.</p>
          </div>
          <button type="button" className="seller-address-new" onClick={() => { handleNewListing(); setPropertiesOpen(false); }}>
            New
          </button>
          <button type="button" className="properties-close" aria-label="Close properties" onClick={() => setPropertiesOpen(false)}><X size={20} /></button>
          <button type="button" className="desktop-sidebar-toggle" title="Collapse sidebar" aria-label="Collapse sidebar" onClick={toggleProperties}><PanelLeft size={18} /></button>
        </div>
        <JourneySidebar items={navItems} />
        <div className="seller-address-list">
          {hasActiveAddress && !addressSidebarItems.some((item) => item.address === data.address) && (
            <button type="button" className="seller-address-item active" onClick={() => setView("chat")}>
              <span>{data.address}</span>
              <small>Current property</small>
            </button>
          )}
          {addressSidebarItems.map((item) => (
            <div
              key={item.id}
              className={item.address === data.address ? "seller-address-row active" : "seller-address-row"}
            >
              <button type="button" className="seller-address-item" onClick={() => { openListing(item, "view"); setPropertiesOpen(false); }}>
                <span>{item.address}</span>
                <small>{item.data.finalPrice ? `$${item.data.finalPrice.toLocaleString()}` : "Saved property"}</small>
              </button>
              <button
                type="button"
                className="seller-address-remove"
                onClick={() => deleteListing(item.id)}
                aria-label={`Remove ${item.address}`}
              >
                ×
              </button>
            </div>
          ))}
          {addressSidebarItems.length === 0 && !hasActiveAddress && (
            <div className="seller-address-empty">Your property addresses will appear here.</div>
          )}
        </div>
        <div className="sidebar-resizer" role="separator" aria-label="Resize sidebar" aria-orientation="vertical" aria-valuemin={220} aria-valuemax={440} aria-valuenow={sidebarWidth} tabIndex={0}
          onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) resizeSidebar(event.clientX); }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
          onDoubleClick={() => resizeSidebar(252)}
          onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); resizeSidebar(sidebarWidth + (event.key === "ArrowRight" ? 20 : -20)); } }} />
      </aside>
      <div className="seller-help-menu" ref={helpMenuRef}>
        <button type="button" className="seller-properties-trigger" title="Saved properties" aria-label="Saved properties" onClick={toggleProperties}><PanelLeft size={20} /></button>
        <button type="button" className="seller-sign-in-link" onClick={() => setAuthPromptOpen(true)}>
          Save progress
        </button>
        <button type="button" className="seller-refresh-trigger" onClick={handleRefreshApp} disabled={refreshing} aria-label={refreshing ? "Refreshing" : "Refresh"} title="Refresh">
          <RefreshCw className={refreshing ? "refresh-spinning" : ""} size={16} strokeWidth={2.4} />
        </button>
        <button type="button" className="seller-theme-trigger" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}>
          <Flashlight size={15} strokeWidth={2.2} />
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
        <button type="button" className="seller-help-trigger" aria-label="Menu" title="Menu" aria-expanded={helpMenuOpen} onClick={() => setHelpMenuOpen((prev) => !prev)}>
          <Menu size={20} /><span>Menu</span>
        </button>
        {helpMenuOpen && (
          <div className="seller-help-popover">
            <div className="seller-help-popover-header">
              <span>Menu</span>
              <button type="button" className="seller-help-close" onClick={() => setHelpMenuOpen(false)} aria-label="Close menu">
                ×
              </button>
            </div>
            <a href="/seller-tools">How it works</a>
            <a href="/about">About us</a>
            <a href="mailto:ben@housingpa.com">Contact us</a>
            <button type="button" onClick={handleNewListing}>Start a new listing</button>
            <button type="button" onClick={() => { setFeedback(null); setReportOpen(true); }}>Report a problem</button>
            <a href="https://seller.housingpa.com/">Home value estimate</a>
            <a href="https://housingpa.com/offers/">Offers</a>
            <a href="https://housingpa.com/privacy-policy" target="_blank" rel="noreferrer">Privacy Policy</a>
            <a href="https://housingpa.com/terms" target="_blank" rel="noreferrer">Terms of Use</a>
          </div>
        )}
      </div>
      <main className={`main ${view === "landing" ? "landing" : "chat-view"}`}>
        <div className="main-inner">
          {view === "landing" && (
            <section className="hero">
              <div className="seller-wordmark" aria-label="SellerAI">Seller<span>AI</span></div>
              <AddressArt />
              <h1>What property would you like to sell?</h1>
              <form
                className="search-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddressLookup();
                }}
              >
                <div className="search-bar">
                  <input
                    ref={addressInputRef}
                    value={addressInput}
                    onChange={(e) => {
                      setAddressInput(e.target.value);
                      setPlaceTypes([]);
                    }}
                    placeholder="Enter the property address"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button className="btn btn-primary search-submit" type="submit" disabled={loading} aria-label={loading ? "Searching" : "Continue"} title="Continue">
                    <span>{loading ? "Searching..." : "Continue"}</span><ArrowRight size={22} />
                  </button>
                </div>
                <p className="hero-start-note">
                  Start with an address. SellerAI organizes seller-readiness facts for review; it is not a final valuation.
                </p>
                {addressSuggestions.length > 0 && (
                  <div className="autocomplete-list">
                    {addressSuggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="autocomplete-item"
                        onClick={() => handleAddressSelect(item)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
                {addressSearching && <p className="summary-text">Finding address suggestions…</p>}
                {mapsError && <p className="summary-text">{mapsError}</p>}
                {feedback && <p className="summary-text">{feedback}</p>}
              </form>
            </section>
          )}

          {view === "chat" && (
            <section>
              <div className="chat-header">
                <div>
                  <div className="chat-brand">SellerAI</div>
                  <h2>What property would you like to sell?</h2>
                  <div className="summary-text">{data.address || "Listing conversation"}</div>
                </div>
                <div className="chat-actions">
                  <div className="chat-stage">{workflowProgress.label}</div>
                  <StepInfo label={`About ${workflowProgress.label}`} text={stepHelp(step, data.listingChoices)} />
                </div>
              </div>
              <ProgressMeter label={workflowProgress.label} percent={workflowProgress.percent} />
              {feedback && <p className="summary-text chat-feedback">{feedback}</p>}
              {noticeRecoveryPdf && <a className="chat-feedback" href={`data:application/pdf;base64,${noticeRecoveryPdf}`} download="Seller-Signed-Consumer-Notice.pdf">Download seller-signed notice (awaiting agent signature)</a>}

              <div className="chat-container">
                <div className="messages-area">
                  {messages.map((message) => (
                    <div key={message.id} className={`message ${message.role}`}>
                      <div className="bubble">{message.content}</div>
                    </div>
                  ))}
                  {sideQuestion ? <ContinueListing onContinue={() => setSideQuestion(false)} /> : renderStepCard()}
                  {postStepMessages.map((message) => (
                    <div key={message.id} className={`message ${message.role}`}>
                      <div className="bubble">{message.content}</div>
                    </div>
                  ))}
                  {infoPrompt && (
                    <div className="message assistant">
                      <div className="card-bubble">
                        <p className="step-intro">{infoPrompt.followUp}</p>
                        <div className="quick-actions">
                          <button type="button" className="btn btn-primary" onClick={handleInfoPromptYes}>
                            Yes
                          </button>
                          <button type="button" className="btn btn-ghost" onClick={handleInfoPromptNo}>
                            No, please tell me more
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <form className="chat-input" onSubmit={handleChatSubmit}>
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask the agent or leave a note..."
                  />
                  <button className="btn btn-primary" type="submit" disabled={chatting}>
                    {chatting ? "Thinking..." : "Send"}
                  </button>
                </form>
              </div>
            </section>
          )}
        </div>
      </main>
      <footer className="thin-footer seller-footer">
        <span className="footer-description">
          An AI-assisted listing workflow with Benny Hen, Associate Broker (PA license #AB069631), Quinn &amp; Wilson, Inc. REALTORS®, 1653 The Fairway, Suite 200, Jenkintown, PA 19046.
        </span>
        <span className="footer-links">
          <span className="footer-disclaimer">Info only. Not an appraisal.</span>
          <a href="https://housingpa.com/privacy-policy" target="_blank" rel="noreferrer">Privacy</a>
          <a href="https://housingpa.com/terms" target="_blank" rel="noreferrer">Terms</a>
          <button type="button" className="footer-menu-button" onClick={() => setHelpMenuOpen(true)}>
            Go to Menu
          </button>
        </span>
      </footer>
      <Modal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report a problem"
      >
        <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
          <label>
            Your email (optional)
            <input
              className="input"
              value={reportEmail}
              onChange={(e) => setReportEmail(e.target.value)}
              placeholder="you@email.com"
            />
          </label>
          <label>
            What went wrong?
            <textarea
              className="textarea"
              rows={4}
              value={reportMessage}
              onChange={(e) => setReportMessage(e.target.value)}
              placeholder="Tell us what happened so we can fix it fast."
            />
          </label>
        </div>
        {feedback && <p role="status" className="summary-text">{feedback}</p>}
        <div className="quick-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submitProblemReport}
            disabled={reportSending}
          >
            {reportSending ? "Sending..." : "Send report"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setReportOpen(false)}
          >
            Cancel
          </button>
        </div>
      </Modal>
      <Modal
        isOpen={consumerPdfExpanded}
        onClose={() => setConsumerPdfExpanded(false)}
        title="Pennsylvania Consumer Notice"
      >
        <div className="consumer-notice-expanded">
          <iframe
            title="Pennsylvania Consumer Notice large"
            src="/docs/consumer-notice.pdf"
            className="consumer-notice-expanded-frame"
          />
        </div>
      </Modal>
      <Modal
        isOpen={listingAgreementExplainerOpen}
        onClose={() => setListingAgreementExplainerOpen(false)}
        title="How the SellerAI listing agreement works"
      >
        <p className="summary-text">
          You will take care of a few basic things, such as installing your own lockbox or yard sign if elected, but you will still be represented by our broker. This lets us serve the entire state and save money for our clients.
        </p>
        <div className="quick-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-primary" onClick={() => setListingAgreementExplainerOpen(false)}>
            Got it
          </button>
        </div>
      </Modal>
      <Modal
        isOpen={authPromptOpen}
        onClose={() => setAuthPromptOpen(false)}
        title="Save your history"
      >
        <p className="summary-text">
          Your addresses, notes, and listing progress are saved in this browser for now. Seller accounts that follow you across devices are coming soon. Agents can sign in below.
        </p>
        <div className="quick-actions" style={{ marginTop: 16 }}>
          <a className="btn btn-primary" href="/agent/login">
            Agent sign-in
          </a>
          <button type="button" className="btn btn-ghost" onClick={() => setAuthPromptOpen(false)}>
            Not yet
          </button>
        </div>
      </Modal>
    </div>
  );
}
