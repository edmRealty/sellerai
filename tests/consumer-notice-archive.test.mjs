import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canCompleteSignature, hasArchivedDocument} from "../lib/consumer-notice-archive.ts";

test("signature cannot complete without a listing-bound saved archive",()=>{
  assert.equal(canCompleteSignature(undefined,true),false);
  assert.equal(canCompleteSignature("",true),false);
  assert.equal(canCompleteSignature("   ",true),false);
  assert.equal(canCompleteSignature("synthetic-listing",false),false);
  assert.equal(canCompleteSignature("synthetic-listing",true),true);
});
test("archive failure exits signing route before notification or success response",()=>{
  const source=readFileSync(new URL("../app/api/consumer-notice/sign/route.ts",import.meta.url),"utf8");
  const guard=source.indexOf("if (!canCompleteSignature(listingId, persistence.archived))");
  assert.ok(guard>0);
  const notification=source.indexOf("await sendNoticeToAgent",guard);
  const block=source.slice(guard,notification);
  assert.match(block,/return NextResponse.json/);
  assert.match(block,/success: false, signed: false/);
  assert.match(block,/status: 503/);
});
test("staff approval refuses a signed status without a stored file",()=>{
  assert.equal(hasArchivedDocument([], "consumer_notice"), false);
  assert.equal(hasArchivedDocument([{ kind: "consumer_notice", status: "signed", storage_path: "" }], "consumer_notice"), false);
  assert.equal(hasArchivedDocument([{ kind: "consumer_notice", status: "signed", storage_path: "listings/a/cn.pdf" }], "listing_agreement"), false);
  assert.equal(hasArchivedDocument([{ kind: "consumer_notice", status: "signed", storage_path: "listings/a/cn.pdf" }], "consumer_notice"), true);
});
