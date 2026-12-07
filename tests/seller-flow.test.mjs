import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  brokerFeeAmount,
  finalConsentText,
  journeyNav,
  missingBeforeBroker,
  nextRequiredAddon,
  progressForStep,
  propertyGreeting,
  requiredAddonSteps,
  wizardReady,
  youtubeEmbedUrl
} from "../lib/seller-journey.ts";
import { chargeLines, readListingCharges } from "../lib/listing-charges.ts";
import { photoStorageMode, reorderList, watermarkText } from "../lib/photo-pipeline.ts";
import { streetViewStaticUrl } from "../lib/street-view.ts";
import {
  applyEsignWebhook,
  createEsignPackage,
  practiceSignPackage,
  resetEsignStoreForTests,
  webhookAuthorized
} from "../lib/esign-adapter.ts";
import { createBrokerReview, recordEmailConfirmation, resetBrokerReviewsForTests, resetEmailConfirmationsForTests } from "../lib/seller-confirm.ts";
import { claimSignatureOnce, resetSignatureReplayForTests } from "../lib/signing-replay.ts";

test("greeting matches the property", () => {
  assert.match(propertyGreeting({ address: "10 Main St", propertyType: "residential", squareFeet: 4200, bedrooms: 6 }), /generous home/i);
  assert.match(propertyGreeting({ address: "10 Main St, Unit 4", propertyType: "residential", squareFeet: 900, bedrooms: 1 }), /lock-and-leave/i);
  assert.match(propertyGreeting({ address: "500 Market St", propertyType: "commercial", squareFeet: 8000 }), /use the space/i);
});

test("steps stay blurred until reached and add-ons appear only after a yes", () => {
  const early = journeyNav("intro", null);
  assert.equal(early[0].reached, true);
  assert.equal(early[0].upcoming, false);
  assert.equal(early.slice(1).every((item) => item.upcoming), true);
  assert.equal(early.some((item) => item.id === "addon-yard-sign"), false);
  const later = journeyNav("photos", { mls: true, yardSign: true, lockbox: "install", commissionPercent: 5, reviewedAgreement: true, feeAck: true });
  assert.equal(later.find((item) => item.id === "addon-yard-sign")?.reached, true);
  assert.equal(later.find((item) => item.id === "photos")?.current, true);
  assert.equal(later.find((item) => item.id === "broker")?.upcoming, true);
  assert.ok(progressForStep("broker-review", { yardSign: true }).percent > progressForStep("intro").percent);
});

test("yes answers become required steps and the broker package stays blocked until they are done", () => {
  const choices = { mls: true, yardSign: false, lockbox: "install", commissionPercent: 5, reviewedAgreement: true, feeAck: true };
  assert.deepEqual(requiredAddonSteps(choices), ["addon-mls", "addon-lockbox"]);
  assert.equal(nextRequiredAddon(choices, ["addon-mls"]), "addon-lockbox");
  assert.equal(wizardReady(choices), true);
  assert.equal(wizardReady({ ...choices, feeAck: false }), false);
  const missing = missingBeforeBroker({
    address: "10 Main",
    price: 400000,
    email: "seller@example.com",
    consumerNoticeSigned: true,
    listingAgreementSigned: true,
    choices,
    completedAddons: ["addon-mls"],
    photoCount: 1,
    photoConsent: true,
    showingPrepSeen: true,
    finalConsent: true
  });
  assert.deepEqual(missing, ["addon-lockbox"]);
});

test("broker fee is the agreed price times the commission percent", () => {
  assert.equal(brokerFeeAmount(500000, 5), 25000);
  assert.equal(brokerFeeAmount(0, 5), 0);
  assert.match(finalConsentText(25000), /\$25,000/);
  const charges = readListingCharges({});
  assert.equal(charges.lockboxInstall, 99);
  assert.equal(charges.photographer, 399);
  assert.equal(charges.commissionPercent, 5);
  assert.deepEqual(chargeLines(charges, { yardSign: true, lockbox: "install", photographer: true }).map((line) => line.amount), [0, 99, 399]);
});

test("street view and photo storage stay local until configured", () => {
  assert.equal(streetViewStaticUrl("10 Main St", ""), null);
  assert.equal(streetViewStaticUrl("10 Main St", "  "), null);
  assert.match(streetViewStaticUrl("10 Main St", "test-key") || "", /maps\.googleapis\.com/);
  assert.equal(photoStorageMode({}), "local");
  assert.equal(photoStorageMode({ GOOGLE_DRIVE_ACCESS_TOKEN: "token", GOOGLE_DRIVE_FOLDER_ID: "folder" }), "drive");
  assert.equal(watermarkText(false), "HousingPA");
  assert.equal(watermarkText(true), "");
  assert.deepEqual(reorderList(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.equal(youtubeEmbedUrl("https://www.youtube.com/watch?v=rV6ueJx0UE8"), "https://www.youtube.com/embed/rV6ueJx0UE8");
});

test("e-sign practice signature archives before it can report signed, and replays do not sign twice", async () => {
  resetEsignStoreForTests();
  const created = createEsignPackage({
    kind: "consumer_notice",
    sellerName: "Ada Seller",
    sellerEmail: "ada@example.com",
    address: "10 Main St",
    idempotencyKey: "ada-cn"
  });
  assert.equal(created.status, "broker_notified");
  assert.equal(created.brokerDelivered, false);
  assert.equal(createEsignPackage({ kind: "consumer_notice", sellerName: "Ada", sellerEmail: "ada@example.com", address: "10 Main St", idempotencyKey: "ada-cn" }).id, created.id);
  const tiny = "data:image/png;base64,AAAA";
  assert.equal((await practiceSignPackage({ packageId: created.id, signatureDataUrl: tiny })).ok, false);
  const signature = `data:image/png;base64,${Buffer.from("signed-consumer-notice-artifact").toString("base64")}`;
  const signed = await practiceSignPackage({ packageId: created.id, signatureDataUrl: signature });
  assert.equal(signed.ok, true);
  if (signed.ok) {
    assert.equal(signed.pkg.status, "signed");
    assert.equal(signed.pkg.archived, true);
    assert.ok(signed.pkg.archiveRef);
  }
  const agreement = createEsignPackage({
    kind: "listing_agreement",
    sellerName: "Ada Seller",
    sellerEmail: "ada@example.com",
    address: "10 Main St",
    reusePackageId: created.id
  });
  assert.equal(agreement.sessionId, created.sessionId);
  const blocked = await applyEsignWebhook({ packageId: agreement.id, event: "signed", eventId: "evt-1" });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.error, "archive_required");
  const sent = await applyEsignWebhook({ packageId: agreement.id, event: "sent", eventId: "evt-sent" });
  assert.equal(sent.ok, true);
  const replay = await applyEsignWebhook({ packageId: agreement.id, event: "sent", eventId: "evt-sent" });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.replay, true);
  const withArchive = await applyEsignWebhook({
    packageId: agreement.id,
    event: "signed",
    eventId: "evt-sign",
    archiveBase64: Buffer.from("signed-listing-agreement-artifact").toString("base64")
  });
  assert.equal(withArchive.ok, true);
  const again = await applyEsignWebhook({
    packageId: agreement.id,
    event: "signed",
    eventId: "evt-sign-2",
    archiveBase64: Buffer.from("signed-listing-agreement-artifact").toString("base64")
  });
  assert.equal(again.ok, false);
  assert.equal(webhookAuthorized("short", { ESIGN_WEBHOOK_SECRET: "1234567890123456" }), false);
  assert.equal(webhookAuthorized("1234567890123456", { ESIGN_WEBHOOK_SECRET: "1234567890123456" }), true);
});

test("email confirmation and broker review do not claim a live send", () => {
  resetEmailConfirmationsForTests();
  resetBrokerReviewsForTests();
  assert.equal(recordEmailConfirmation({ name: "A", email: "ada@example.com", consent: false }).ok, false);
  const confirmation = recordEmailConfirmation({ name: "Ada Seller", email: "ada@example.com", consent: true, phone: "2155550100", address: "10 Main" });
  assert.equal(confirmation.ok, true);
  if (confirmation.ok) {
    assert.equal(confirmation.confirmation.emailed, false);
    assert.equal(confirmation.confirmation.mode, "test");
  }
  assert.equal(createBrokerReview({ address: "10 Main", sellerName: "Ada", sellerEmail: "ada@example.com", price: 100, commissionPercent: 5, feeAmount: 1, consent: true, consentText: "fee" }).ok, false);
  const review = createBrokerReview({ address: "10 Main", sellerName: "Ada", sellerEmail: "ada@example.com", price: 200000, commissionPercent: 5, feeAmount: 10000, consent: true, consentText: finalConsentText(10000) });
  assert.equal(review.ok, true);
  if (review.ok) assert.equal(review.review.delivered, false);
});

test("signing tokens cannot be claimed twice", () => {
  resetSignatureReplayForTests();
  assert.equal(claimSignatureOnce("token-a"), true);
  assert.equal(claimSignatureOnce("token-a"), false);
  assert.equal(claimSignatureOnce("token-b"), true);
});

test("staff approval source checks the archive before it writes a signed status", () => {
  const source = readFileSync(new URL("../app/api/agent/listings/[id]/approve/route.ts", import.meta.url), "utf8");
  const check = source.indexOf("hasArchivedDocument");
  const write = source.indexOf("from('listings').update");
  assert.ok(check > 0);
  assert.ok(write > check);
  const sign = readFileSync(new URL("../app/api/consumer-notice/sign/route.ts", import.meta.url), "utf8");
  const claim = sign.indexOf("claimSignatureOnce");
  const notify = sign.indexOf("await sendNoticeToAgent");
  assert.ok(claim > 0);
  assert.ok(claim < notify);
});
