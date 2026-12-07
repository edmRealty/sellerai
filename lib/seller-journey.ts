export type AddonStepId = "addon-mls" | "addon-yard-sign" | "addon-lockbox";

export type ListingChoices = {
  mls: boolean | null;
  yardSign: boolean | null;
  lockbox: "own" | "install" | null;
  commissionPercent: number;
  reviewedAgreement: boolean;
  feeAck: boolean;
};

export type JourneyNavItem = {
  id: string;
  label: string;
  help: string;
  reached: boolean;
  current: boolean;
  upcoming: boolean;
};

export const PRICE_REASSURANCE =
  "This price is a friendly estimate, not a lock. It can change until the property is listed, and it can be reduced later if you want to.";

export const CONSUMER_NOTICE_LINE = "I'm sending you the Consumer Notice now, please sign.";

export const LISTING_INTRO_LINE =
  "Time to finalize the pricing and terms, so I can prepare the agreement for you to sign.";

export const ESIGN_PLAIN_HELP =
  "E-signing means you sign on the screen with a finger, a stylus, or a mouse. It counts the same as ink on paper. Nothing is finished until you see the words “Signed, thank you.” You can take your time, ask a question, or clear the signature and try again.";

const NAV: { id: string; label: string; help: string; steps: string[] }[] = [
  { id: "address", label: "Address", help: "We start with the property address so every later step is about the right home.", steps: ["intro"] },
  { id: "property", label: "Property", help: "A few facts about the property help the pricing and the paperwork stay accurate.", steps: ["confirm", "details", "features"] },
  { id: "price", label: "Price", help: "Comparable sales and an estimate give you a starting price. You can change it later.", steps: ["valuation", "final-price"] },
  { id: "owner", label: "Your details", help: "Your name, email, and consent let the brokerage reach you and prepare documents in your name.", steps: ["acknowledgements", "activation"] },
  { id: "notice", label: "Consumer Notice", help: ESIGN_PLAIN_HELP, steps: ["consumer-notice", "consumer-wait"] },
  { id: "agreement", label: "Agreement", help: "The listing agreement sets the price, the term, and the broker fee before anything is marketed.", steps: ["listing-intro", "listing-wizard", "listing-details", "dual-agency", "lead-paint", "listing-wait"] },
  { id: "addon-mls", label: "MLS listing", help: "Saying yes means the brokerage will submit the property to the MLS and the listing sites you approved.", steps: ["addon-mls"] },
  { id: "addon-yard-sign", label: "Yard sign", help: "The brokerage orders the sign and ships it. You only place it when it arrives.", steps: ["addon-yard-sign"] },
  { id: "addon-lockbox", label: "Lockbox", help: "If you want someone to bring a lockbox, that visit is its own charge.", steps: ["addon-lockbox"] },
  { id: "photos", label: "Photos", help: "Photos can be yours or a photographer’s. Every photo is watermarked and saved for the listing.", steps: ["marketing-intro", "photos"] },
  { id: "showings", label: "Showing prep", help: "A short video walks through how to get the property ready for buyers.", steps: ["showing-prep"] },
  { id: "broker", label: "Broker review", help: "The whole package goes to your broker for a manual review before the listing can go online.", steps: ["description", "broker-review", "dashboard"] }
];

export function propertyGreeting(input: {
  address?: string;
  propertyType?: string;
  squareFeet?: number;
  bedrooms?: number;
  condo?: boolean;
}): string {
  const place = input.address?.split(",")[0]?.trim() || "This property";
  if (input.propertyType === "commercial" || input.propertyType === "industrial") {
    return `${place} can work for more than one use, and we will shape the listing around the ways a buyer could use the space.`;
  }
  if (input.condo || /\b(condo|unit|apt|apartment)\b/i.test(input.address || "") || /#\s*\d+/.test(input.address || "")) {
    return `${place} is in a location that suits buyers who want an easier lock-and-leave, and we will keep that front and center.`;
  }
  if ((input.squareFeet || 0) >= 2800 || (input.bedrooms || 0) >= 5) {
    return `What a generous home. ${place} has the kind of space people notice right away, and we will price it with that in mind.`;
  }
  return `${place} is a wonderful place to start. I will walk with you, one step at a time, until the broker has everything needed for review.`;
}

export function requiredAddonSteps(choices?: Partial<ListingChoices> | null): AddonStepId[] {
  if (!choices) return [];
  const steps: AddonStepId[] = [];
  if (choices.mls === true) steps.push("addon-mls");
  if (choices.yardSign === true) steps.push("addon-yard-sign");
  if (choices.lockbox === "install") steps.push("addon-lockbox");
  return steps;
}

export function nextRequiredAddon(choices: Partial<ListingChoices> | null | undefined, completed: string[] = []): AddonStepId | null {
  return requiredAddonSteps(choices).find((step) => !completed.includes(step)) ?? null;
}

export function wizardReady(choices: Partial<ListingChoices> | null | undefined): boolean {
  if (!choices) return false;
  return (
    (choices.mls === true || choices.mls === false) &&
    (choices.yardSign === true || choices.yardSign === false) &&
    (choices.lockbox === "own" || choices.lockbox === "install") &&
    choices.reviewedAgreement === true &&
    choices.feeAck === true &&
    typeof choices.commissionPercent === "number" &&
    choices.commissionPercent > 0 &&
    choices.commissionPercent <= 12
  );
}

export function brokerFeeAmount(price: number, percent: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  if (!Number.isFinite(percent) || percent < 0) return 0;
  return Math.round((price * percent) / 100);
}

export function formatUsd(amount: number): string {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function finalConsentText(feeAmount: number): string {
  return `I am of legal age, I am an owner of this property, and I agree to the broker's fee of ${formatUsd(feeAmount)}.`;
}

export function journeyNav(step: string, choices?: Partial<ListingChoices> | null): JourneyNavItem[] {
  const activeAddons = new Set(requiredAddonSteps(choices));
  const visible = NAV.filter((item) => !item.id.startsWith("addon-") || activeAddons.has(item.id as AddonStepId));
  const index = Math.max(0, visible.findIndex((item) => item.steps.includes(step)));
  return visible.map((item, itemIndex) => ({
    id: item.id,
    label: item.label,
    help: item.help,
    reached: itemIndex <= index,
    current: itemIndex === index,
    upcoming: itemIndex > index
  }));
}

export function progressForStep(step: string, choices?: Partial<ListingChoices> | null): { label: string; percent: number } {
  const items = journeyNav(step, choices);
  const index = Math.max(0, items.findIndex((item) => item.current));
  const percent = items.length <= 1 ? 100 : Math.max(6, Math.min(100, Math.round((index / (items.length - 1)) * 100)));
  return { label: items[index]?.label || "Listing", percent };
}

export function stepHelp(step: string, choices?: Partial<ListingChoices> | null): string {
  return journeyNav(step, choices).find((item) => item.current)?.help || "Ask anything in the box below. Your listing step will be right here when you are ready.";
}

export function missingBeforeBroker(input: {
  address?: string;
  price?: number | null;
  email?: string;
  consumerNoticeSigned?: boolean;
  listingAgreementSigned?: boolean;
  choices?: Partial<ListingChoices> | null;
  completedAddons?: string[];
  photoCount?: number;
  photoConsent?: boolean;
  showingPrepSeen?: boolean;
  finalConsent?: boolean;
}): string[] {
  const missing: string[] = [];
  if (!input.address?.trim()) missing.push("address");
  if (!input.price || input.price <= 0) missing.push("price");
  if (!input.email?.trim() || !input.email.includes("@")) missing.push("email");
  if (input.consumerNoticeSigned !== true) missing.push("consumer-notice");
  if (input.listingAgreementSigned !== true) missing.push("listing-agreement");
  for (const addon of requiredAddonSteps(input.choices)) {
    if (!input.completedAddons?.includes(addon)) missing.push(addon);
  }
  if ((input.photoCount || 0) < 1) missing.push("photos");
  if (input.photoConsent !== true) missing.push("photo-consent");
  if (input.showingPrepSeen !== true) missing.push("showing-prep");
  if (input.finalConsent !== true) missing.push("final-consent");
  return missing;
}

export function youtubeEmbedUrl(url: string | undefined | null): string | null {
  const raw = url?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = parsed.searchParams.get("v") || parsed.pathname.split("/").filter(Boolean).pop();
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === "youtube-nocookie.com") return raw;
  } catch {
    return null;
  }
  return null;
}

export const DEFAULT_CONSUMER_NOTICE_VIDEO = "https://www.youtube.com/watch?v=rV6ueJx0UE8";

export function consumerNoticeVideoUrl(envValue?: string): string {
  const configured = envValue?.trim();
  return configured || DEFAULT_CONSUMER_NOTICE_VIDEO;
}
