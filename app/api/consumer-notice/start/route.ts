import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { getAuthContext } from "@/lib/auth";
import { escapeHtml } from "@/lib/html";
import { isEsignConfigured, signConsumerNoticeToken } from "@/lib/esign";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";

/**
 * POST /api/consumer-notice/start
 * Issues a short-lived signing token for the authenticated seller's own
 * Consumer Notice. Hardened 2026-10-22: requires a session, binds the token
 * to the session email, verifies listing ownership, and escapes all email
 * interpolations. Unauthenticated access (the old open relay) is gone.
 */
export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "consumer-notice-start", id: getClientId(req), maxCalls: 5, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { retryAfterSeconds, headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: error.message, retryAfterSeconds }, { status: 429, headers });
    }
    throw error;
  }

  if (!isEsignConfigured()) {
    return NextResponse.json(
      { success: false, error: "On-screen signing is not available right now. Your agent will send the Consumer Notice by email." },
      { status: 503 }
    );
  }

  const ctx = await getAuthContext();
  if (!ctx.configured) {
    return NextResponse.json({ success: false, error: "Signing requires the server to be configured." }, { status: 503 });
  }
  if (!ctx.auth) {
    return NextResponse.json({ success: false, error: "Please verify your email before signing." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const signerName = String(body?.signerName || "Seller").trim().slice(0, 120);
    const address = String(body?.address || "").trim().slice(0, 300);
    const requestedListingId = typeof body?.listingId === "string" ? body.listingId.trim() : "";

    // The token is always issued for the session owner's email, never a
    // caller-supplied address.
    const signerEmail = String(ctx.auth.user.email || "").trim();
    if (!signerEmail || !address) {
      return NextResponse.json(
        { success: false, error: "Missing signer email or address." },
        { status: 400 }
      );
    }

    // A listing id, when provided, must belong to the caller (RLS-checked).
    let listingId: string | undefined;
    if (requestedListingId) {
      const { data: listing } = await ctx.auth.supabase
        .from("listings")
        .select("id")
        .eq("id", requestedListingId)
        .eq("seller_id", ctx.auth.user.id)
        .maybeSingle();
      if (!listing) {
        return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });
      }
      listingId = listing.id;
    }

    const now = Date.now();
    const token = signConsumerNoticeToken({
      name: signerName,
      email: signerEmail,
      address,
      listingId,
      issuedAt: now,
      exp: now + 7 * 24 * 60 * 60 * 1000
    });

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL?.trim() || "http://localhost:3000";
    const signUrl = `${baseUrl}/consumer-notice/sign?token=${encodeURIComponent(token)}`;
    if (body?.delivery === "inline") {
      return NextResponse.json({ success: true, signUrl, emailSent: false }, { headers: { "Cache-Control": "no-store" } });
    }

    const smtpHost = process.env.SMTP_HOST || "";
    const smtpUser = process.env.SMTP_USER || "";
    const smtpPass = process.env.SMTP_PASS || "";
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpSecure = smtpPort === 465;

    const adminEmail =
      process.env.ADMIN_EMAIL ||
      process.env.RESEND_FROM_EMAIL ||
      process.env.SMTP_USER ||
      "";

    const safeName = escapeHtml(signerName);
    const safeAddress = escapeHtml(address);
    const subject = `Please Sign: Consumer Notice for ${address.replace(/[\r\n]/g, " ")}`;
    const html = `
      <div style="font-family: Arial, sans-serif; padding: 20px;">
        <h2>Consumer Notice</h2>
        <p>Hi ${safeName},</p>
        <p>Please review and sign the Consumer Notice for <strong>${safeAddress}</strong>.</p>
        <p>
          <a href="${signUrl}" style="background: #2563eb; color: #fff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: 600;">
            Sign Consumer Notice
          </a>
        </p>
        <p style="font-size: 12px; color: #6b7280;">If the button doesn’t work, copy and paste this link:</p>
        <p style="font-size: 12px; color: #6b7280;">${signUrl}</p>
      </div>
    `;

    try {
      if (!smtpHost || !smtpUser || !smtpPass) throw new Error("SMTP is not configured for Consumer Notice delivery.");
      const transporter = nodemailer.createTransport({ host: smtpHost, port: smtpPort, secure: smtpSecure, auth: { user: smtpUser, pass: smtpPass } });
      await transporter.sendMail({
        from: smtpUser,
        to: signerEmail,
        subject,
        html
      });

      if (adminEmail) {
        await transporter.sendMail({
          from: smtpUser,
          to: adminEmail,
          subject: `Consumer Notice sent for ${address.replace(/[\r\n]/g, " ")}`,
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px;">
              <h3>Consumer Notice Sent</h3>
              <p><strong>Seller:</strong> ${safeName} (${escapeHtml(signerEmail)})</p>
              <p><strong>Property:</strong> ${safeAddress}</p>
            </div>
          `
        });
      }
    } catch (err: any) {
      const message = String(err?.message || "Email delivery failed.").slice(0, 300);
      if (listingId) {
        const { error } = await supabaseAdmin.from("listing_events").insert({
          listing_id: listingId,
          actor_role: "admin",
          event_type: "email_failed",
          payload: { recipient: "seller", error: message, context: "consumer_notice_start" }
        });
        if (error) console.warn("Consumer Notice start email failure event insert failed:", error.message);
      }
      return NextResponse.json({ success: false, signUrl, emailSent: false, error: message }, { status: 503 });
    }

    return NextResponse.json({ success: true, signUrl, emailSent: true });
  } catch (error: any) {
    console.error("Consumer Notice Start Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to prepare the consumer notice." },
      { status: 500 }
    );
  }
}
