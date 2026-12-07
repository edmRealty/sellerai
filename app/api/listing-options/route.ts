import { NextResponse } from "next/server";
import { readListingCharges } from "@/lib/listing-charges";
import { consumerNoticeVideoUrl } from "@/lib/seller-journey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    charges: readListingCharges(),
    consumerNoticeVideoUrl: consumerNoticeVideoUrl(process.env.NEXT_PUBLIC_CONSUMER_NOTICE_VIDEO_URL),
    showingPrepVideoUrl: process.env.NEXT_PUBLIC_SHOWING_PREP_VIDEO_URL?.trim() || ""
  });
}
