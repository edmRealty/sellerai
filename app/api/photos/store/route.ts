import { NextResponse } from "next/server";
import { photoStorageMode } from "@/lib/photo-pipeline";
import { getClientId, guardRateLimit, RateLimitError, rateLimitResponse } from "@/lib/api-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    guardRateLimit({ bucket: "photo-store", id: getClientId(req), maxCalls: 20, windowMs: 60_000, blockMs: 60_000 });
  } catch (error) {
    if (error instanceof RateLimitError) {
      const { headers } = rateLimitResponse(error);
      return NextResponse.json({ success: false, error: "Please wait a moment." }, { status: 429, headers });
    }
    throw error;
  }
  const mode = photoStorageMode();
  if (mode !== "drive") {
    return NextResponse.json({ success: true, stored: mode === "supabase" ? "supabase" : "local", uploaded: false });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ success: false, error: "file_required" }, { status: 400 });
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || "";
  const token = process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim() || "";
  const metadata = { name: file.name.slice(0, 180) || "listing-photo.jpg", parents: [folderId] };
  const body = new FormData();
  body.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  body.append("file", file);
  try {
    const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body,
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) return NextResponse.json({ success: false, stored: "drive", uploaded: false }, { status: 502 });
    const payload = await response.json().catch(() => ({}));
    return NextResponse.json({ success: true, stored: "drive", uploaded: true, fileId: payload?.id || null });
  } catch {
    return NextResponse.json({ success: false, stored: "drive", uploaded: false }, { status: 502 });
  }
}
