import crypto from "crypto";

// Same rule as canCompleteSignature in consumer-notice-archive.ts.
// Kept local so this module loads under both Next and the Node test runner.
function listingArchiveReady(listingId: string | undefined, archived: boolean): boolean {
  return typeof listingId === "string" && listingId.trim().length > 0 && archived === true;
}

export type EsignKind = "consumer_notice" | "listing_agreement";
export type EsignStatus = "created" | "broker_notified" | "sent" | "signed";

export type EsignPackage = {
  id: string;
  sessionId: string;
  parentPackageId?: string;
  kind: EsignKind;
  listingId: string;
  sellerName: string;
  sellerEmail: string;
  address: string;
  status: EsignStatus;
  testMode: boolean;
  brokerNotified: boolean;
  brokerDelivered: boolean;
  archived: boolean;
  archiveRef?: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
  signedAt?: string;
  idempotencyKey?: string;
};

type ArchiveRecord = {
  packageId: string;
  listingId: string;
  bytes: Uint8Array;
  archiveRef: string;
  storedAt: string;
};

type Store = {
  packages: Map<string, EsignPackage>;
  archives: Map<string, ArchiveRecord>;
  events: Set<string>;
};

const globalStore = globalThis as typeof globalThis & { __selleraiEsign?: Store };

function store(): Store {
  if (!globalStore.__selleraiEsign) {
    globalStore.__selleraiEsign = { packages: new Map(), archives: new Map(), events: new Set() };
  }
  return globalStore.__selleraiEsign;
}

let chain: Promise<void> = Promise.resolve();

function atomic<T>(fn: () => T): Promise<T> {
  const run = chain.then(() => fn());
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function isEsignTestMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.ESIGN_TEST_MODE?.trim().toLowerCase() !== "false";
}

export function esignLiveNotifyEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.ESIGN_LIVE_NOTIFY?.trim().toLowerCase() === "true" && Boolean(env.ZOHO_REFRESH_TOKEN?.trim());
}

export function resetEsignStoreForTests(): void {
  const current = store();
  current.packages.clear();
  current.archives.clear();
  current.events.clear();
}

function snapshot(pkg: EsignPackage): EsignPackage {
  return { ...pkg };
}

export function createEsignPackage(input: {
  kind: EsignKind;
  sellerName: string;
  sellerEmail: string;
  address: string;
  listingId?: string;
  reusePackageId?: string;
  idempotencyKey?: string;
  testMode?: boolean;
}): EsignPackage {
  const current = store();
  if (input.idempotencyKey) {
    const existing = [...current.packages.values()].find(
      (pkg) => pkg.idempotencyKey === input.idempotencyKey && pkg.kind === input.kind
    );
    if (existing) return snapshot(existing);
  }
  const parent = input.reusePackageId ? current.packages.get(input.reusePackageId) : undefined;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const listingId = input.listingId?.trim() || parent?.listingId || `test-${id}`;
  const pkg: EsignPackage = {
    id,
    sessionId: parent?.sessionId || id,
    parentPackageId: parent?.id,
    kind: input.kind,
    listingId,
    sellerName: input.sellerName.trim() || "Seller",
    sellerEmail: input.sellerEmail.trim(),
    address: input.address.trim(),
    status: "broker_notified",
    testMode: input.testMode !== false,
    brokerNotified: true,
    brokerDelivered: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    idempotencyKey: input.idempotencyKey
  };
  current.packages.set(id, pkg);
  return snapshot(pkg);
}

export function getEsignPackage(id: string): EsignPackage | null {
  const pkg = store().packages.get(id);
  return pkg ? snapshot(pkg) : null;
}

export function listEsignPackagesForListing(listingId: string): EsignPackage[] {
  return [...store().packages.values()].filter((pkg) => pkg.listingId === listingId).map(snapshot);
}

function writeArchive(pkg: EsignPackage, bytes: Uint8Array): ArchiveRecord {
  const archiveRef = `esign/${pkg.listingId}/${pkg.kind}/${pkg.id}.bin`;
  const record: ArchiveRecord = {
    packageId: pkg.id,
    listingId: pkg.listingId,
    bytes,
    archiveRef,
    storedAt: new Date().toISOString()
  };
  store().archives.set(pkg.id, record);
  return record;
}

export function packageHasArchive(packageId: string): boolean {
  const record = store().archives.get(packageId);
  const pkg = store().packages.get(packageId);
  if (!record || !pkg) return false;
  return record.bytes.byteLength > 0 && listingArchiveReady(pkg.listingId, true) && record.listingId === pkg.listingId;
}

export async function practiceSignPackage(input: {
  packageId: string;
  signatureDataUrl: string;
  testMode?: boolean;
}): Promise<{ ok: true; pkg: EsignPackage } | { ok: false; error: string; status: number }> {
  if (input.testMode === false) return { ok: false, error: "practice_sign_disabled", status: 403 };
  return atomic(() => {
    const pkg = store().packages.get(input.packageId);
    if (!pkg) return { ok: false as const, error: "not_found", status: 404 };
    if (pkg.status === "signed" && pkg.archived) return { ok: true as const, pkg: snapshot(pkg) };
    const match = input.signatureDataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) return { ok: false as const, error: "signature_required", status: 400 };
    const bytes = Buffer.from(match[1].replace(/\s/g, ""), "base64");
    if (bytes.byteLength < 16) return { ok: false as const, error: "signature_required", status: 400 };
    const archive = writeArchive(pkg, bytes);
    if (!listingArchiveReady(pkg.listingId, archive.bytes.byteLength > 0)) {
      return { ok: false as const, error: "archive_required", status: 503 };
    }
    const now = new Date().toISOString();
    pkg.archived = true;
    pkg.archiveRef = archive.archiveRef;
    pkg.status = "signed";
    pkg.signedAt = now;
    pkg.updatedAt = now;
    if (!pkg.sentAt) pkg.sentAt = now;
    return { ok: true as const, pkg: snapshot(pkg) };
  });
}

export type WebhookEvent = {
  packageId: string;
  event: "sent" | "signed";
  eventId: string;
  archiveBase64?: string;
};

export async function applyEsignWebhook(
  event: WebhookEvent
): Promise<{ ok: true; replay: boolean; pkg: EsignPackage } | { ok: false; error: string; status: number }> {
  return atomic(() => {
    if (!event.eventId?.trim()) return { ok: false as const, error: "event_id_required", status: 400 };
    const pkg = store().packages.get(event.packageId);
    if (!pkg) return { ok: false as const, error: "not_found", status: 404 };
    if (store().events.has(event.eventId)) return { ok: true as const, replay: true, pkg: snapshot(pkg) };
    const now = new Date().toISOString();
    if (event.event === "sent") {
      if (pkg.status === "signed") {
        store().events.add(event.eventId);
        return { ok: true as const, replay: false, pkg: snapshot(pkg) };
      }
      pkg.status = "sent";
      pkg.sentAt = now;
      pkg.updatedAt = now;
      store().events.add(event.eventId);
      return { ok: true as const, replay: false, pkg: snapshot(pkg) };
    }
    if (pkg.status === "signed") {
      return { ok: false as const, error: "already_signed", status: 409 };
    }
    if (event.archiveBase64) {
      const bytes = Buffer.from(event.archiveBase64, "base64");
      if (bytes.byteLength < 16) return { ok: false as const, error: "archive_required", status: 409 };
      writeArchive(pkg, bytes);
    }
    if (!packageHasArchive(pkg.id) || !listingArchiveReady(pkg.listingId, true)) {
      return { ok: false as const, error: "archive_required", status: 409 };
    }
    const archive = store().archives.get(pkg.id);
    pkg.archived = true;
    pkg.archiveRef = archive?.archiveRef;
    pkg.status = "signed";
    pkg.signedAt = now;
    pkg.updatedAt = now;
    store().events.add(event.eventId);
    return { ok: true as const, replay: false, pkg: snapshot(pkg) };
  });
}

export function webhookSecret(env: Record<string, string | undefined> = process.env): string {
  return env.ESIGN_WEBHOOK_SECRET?.trim() || "";
}

export function webhookAuthorized(provided: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const expected = webhookSecret(env);
  if (expected.length < 16 || !provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}
