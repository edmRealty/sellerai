import { NextResponse } from "next/server";
import crypto from "crypto";
import { getAuthContext, isStaff } from "@/lib/auth";
import { applyEsignWebhook, isEsignTestMode } from "@/lib/esign-adapter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Staff mark-signed. Production requires a staff session.
 * The adapter still refuses the change unless an archive already exists.
 */
export async function POST(req: Request) {
  const ctx = await getAuthContext();
  if (ctx.configured) {
    if (!ctx.auth) return NextResponse.json({ success: false, error: "unauthenticated" }, { status: 401 });
    if (!isStaff(ctx.auth.role)) return NextResponse.json({ success: false, error: "forbidden" }, { status: 403 });
  } else if (!isEsignTestMode()) {
    return NextResponse.json({ success: false, error: "unavailable" }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const packageId = typeof body?.packageId === "string" ? body.packageId : "";
  if (!packageId) return NextResponse.json({ success: false, error: "package_required" }, { status: 400 });
  const result = await applyEsignWebhook({
    packageId,
    event: "signed",
    eventId: `staff-${crypto.randomUUID()}`
  });
  if (!result.ok) {
    return NextResponse.json(
      { success: false, error: result.error === "archive_required" ? "Archived evidence is required before this can be marked signed." : result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({ success: true, status: result.pkg.status, archiveRef: result.pkg.archiveRef || null });
}
