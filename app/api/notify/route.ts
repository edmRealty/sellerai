import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";
import { recordListingEvent } from "@/lib/listing-events";
import { sendAgentNotification } from "@/lib/zoho-notify";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type NotifyKind =
  | "listing_agreement_request"
  | "problem_report"
  | "document_upload"
  | "lead_paint"
  | "new_listing_started";

const KIND_SUBJECT: Record<NotifyKind, string> = {
  listing_agreement_request: "SellerAI: Listing Agreement requested",
  problem_report: "SellerAI: problem report",
  document_upload: "SellerAI: seller flagged documents",
  lead_paint: "SellerAI: pre-1978 lead paint disclosure applies",
  new_listing_started: "SellerAI: new seller started"
};

const isKind = (value: unknown): value is NotifyKind =>
  typeof value === "string" && value in KIND_SUBJECT;

/**
 * POST /api/notify
 * Authenticated, server-addressed internal notifications to the brokerage
 * mailbox (recipient comes from env, never the caller). Replaces the dead
 * /api/send-email paths for agent alerts and problem reports.
 */
export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "notify", id: getClientId(req), maxCalls: 6, windowMs: 60_000, blockMs: 120_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { retryAfterSeconds, headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a moment and try again.", retryAfterSeconds }, { status: 429, headers });
    }
    throw error;
  }

  const ctx = await getAuthContext();
  if (!ctx.configured) {
    return NextResponse.json({ success: false, error: "notifications_unavailable" }, { status: 503 });
  }
  if (!ctx.auth) {
    return NextResponse.json({ success: false, error: "unauthenticated" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid body" }, { status: 400 });
  }

  if (!isKind(body?.kind)) {
    return NextResponse.json({ success: false, error: "invalid kind" }, { status: 400 });
  }
  const kind = body.kind as NotifyKind;
  const address = String(body?.address || "").replace(/[\r\n]/g, " ").trim().slice(0, 300);
  const message = String(body?.message || "").trim().slice(0, 2000);
  const documents = Array.isArray(body?.documents)
    ? body.documents.map((name: unknown) => String(name).slice(0, 160)).slice(0, 20)
    : [];
  const requestedListingId = typeof body?.listingId === "string" ? body.listingId.trim() : "";

  // A listing id, when provided, must belong to the caller or staff (RLS).
  let listingId: string | undefined;
  if (requestedListingId) {
    const { data: listing } = await ctx.auth.supabase
      .from("listings")
      .select("id")
      .eq("id", requestedListingId)
      .maybeSingle();
    if (listing?.id) listingId = listing.id;
  }

  const sellerEmail = String(ctx.auth.user.email || "unknown");
  const lines = [
    `Type: ${kind}`,
    `Seller account: ${sellerEmail}`,
    address ? `Property: ${address}` : "Property: (not provided)",
    listingId ? `Listing id: ${listingId}` : "",
    documents.length ? `Documents: ${documents.join(", ")}` : "",
    message ? `Message:\n${message}` : "",
    "",
    "Sent by SellerAI (seller.housingpa.com)."
  ].filter(Boolean);

  try {
    const delivery = await sendAgentNotification({
      subject: `${KIND_SUBJECT[kind]}${address ? ` — ${address}` : ""}`,
      lines
    });
    if (listingId) {
      await recordListingEvent(ctx.auth.supabase, {
        listingId,
        actorId: ctx.auth.user.id,
        actorRole: ctx.auth.role,
        type: "step_advanced",
        payload: { notification: kind, messageId: delivery.messageId }
      });
    }
    return NextResponse.json({ success: true, sent: true });
  } catch (error: any) {
    console.warn("Agent notification failed:", error?.message || error);
    return NextResponse.json(
      { success: false, sent: false, error: "We couldn't notify the office by email right now. Please call 215-885-7600." },
      { status: 503 }
    );
  }
}
