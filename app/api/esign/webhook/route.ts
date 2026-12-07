import { NextResponse } from "next/server";
import { applyEsignWebhook, webhookAuthorized, webhookSecret } from "@/lib/esign-adapter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (webhookSecret().length < 16) {
    return NextResponse.json({ success: false, error: "webhook_not_configured" }, { status: 503 });
  }
  const provided = req.headers.get("x-esign-webhook-secret") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!webhookAuthorized(provided)) {
    return NextResponse.json({ success: false, error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const event = body?.event === "sent" || body?.event === "signed" ? body.event : null;
  const packageId = typeof body?.packageId === "string" ? body.packageId : "";
  const eventId = typeof body?.eventId === "string" ? body.eventId : "";
  if (!event || !packageId || !eventId) {
    return NextResponse.json({ success: false, error: "invalid_event" }, { status: 400 });
  }
  const result = await applyEsignWebhook({
    packageId,
    event,
    eventId,
    archiveBase64: typeof body?.archiveBase64 === "string" ? body.archiveBase64 : undefined
  });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error }, { status: result.status });
  return NextResponse.json(
    { success: true, replay: result.replay, status: result.pkg.status, archived: result.pkg.archived },
    { headers: { "Cache-Control": "no-store" } }
  );
}
