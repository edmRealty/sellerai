import crypto from "crypto";

export type EmailConfirmation = {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  consent: true;
  mode: "test" | "live";
  emailed: boolean;
  createdAt: string;
};

const saved = new Map<string, EmailConfirmation>();

export function resetEmailConfirmationsForTests(): void {
  saved.clear();
}

export function recordEmailConfirmation(input: {
  name: string;
  email: string;
  phone?: string;
  address?: string;
  consent?: boolean;
  liveEmail?: boolean;
}): { ok: true; confirmation: EmailConfirmation } | { ok: false; error: string } {
  const name = input.name?.trim() || "";
  const email = input.email?.trim() || "";
  if (name.length < 2) return { ok: false, error: "name_required" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "email_required" };
  if (input.consent !== true) return { ok: false, error: "consent_required" };
  const confirmation: EmailConfirmation = {
    id: crypto.randomUUID(),
    name,
    email,
    phone: input.phone?.trim() || "",
    address: input.address?.trim() || "",
    consent: true,
    mode: input.liveEmail ? "live" : "test",
    emailed: false,
    createdAt: new Date().toISOString()
  };
  saved.set(confirmation.id, confirmation);
  return { ok: true, confirmation };
}

export type BrokerReview = {
  id: string;
  address: string;
  sellerName: string;
  sellerEmail: string;
  price: number;
  commissionPercent: number;
  feeAmount: number;
  consentText: string;
  mode: "test" | "live";
  notified: boolean;
  delivered: boolean;
  createdAt: string;
};

const reviews = new Map<string, BrokerReview>();

export function resetBrokerReviewsForTests(): void {
  reviews.clear();
}

export function createBrokerReview(input: {
  address: string;
  sellerName: string;
  sellerEmail: string;
  price: number;
  commissionPercent: number;
  feeAmount: number;
  consent: boolean;
  consentText: string;
  liveNotify?: boolean;
}): { ok: true; review: BrokerReview } | { ok: false; error: string } {
  if (!input.address?.trim()) return { ok: false, error: "address_required" };
  if (!input.sellerEmail?.includes("@")) return { ok: false, error: "email_required" };
  if (!input.price || input.price <= 0) return { ok: false, error: "price_required" };
  if (input.consent !== true) return { ok: false, error: "consent_required" };
  const expected = Math.round((input.price * input.commissionPercent) / 100);
  if (expected <= 0 || Math.abs(expected - input.feeAmount) > 1) return { ok: false, error: "fee_mismatch" };
  const review: BrokerReview = {
    id: crypto.randomUUID(),
    address: input.address.trim(),
    sellerName: input.sellerName.trim(),
    sellerEmail: input.sellerEmail.trim(),
    price: input.price,
    commissionPercent: input.commissionPercent,
    feeAmount: expected,
    consentText: input.consentText,
    mode: input.liveNotify ? "live" : "test",
    notified: true,
    delivered: false,
    createdAt: new Date().toISOString()
  };
  reviews.set(review.id, review);
  return { ok: true, review };
}
