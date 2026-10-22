import crypto from "crypto";

// Fail closed: without a real secret, tokens can neither be minted nor
// verified. The old hardcoded fallback lived in a public repository and
// would have let anyone forge Consumer Notice signing tokens.
const SECRET = process.env.ESIGN_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim() || "";

export const isEsignConfigured = () => SECRET.length >= 16;

export type ConsumerNoticeTokenPayload = {
  name: string;
  email: string;
  address: string;
  listingId?: string;
  issuedAt: number;
  exp: number;
};

const toBase64Url = (input: string) =>
  Buffer.from(input, "utf8").toString("base64url");

const fromBase64Url = (input: string) =>
  Buffer.from(input, "base64url").toString("utf8");

const hmac = (data: string) =>
  crypto.createHmac("sha256", SECRET).update(data).digest();

export const signConsumerNoticeToken = (payload: ConsumerNoticeTokenPayload) => {
  if (!isEsignConfigured()) {
    throw new Error("E-sign is not configured (ESIGN_SECRET missing).");
  }
  const data = toBase64Url(JSON.stringify(payload));
  const signature = hmac(data).toString("base64url");
  return `${data}.${signature}`;
};

export const verifyConsumerNoticeToken = (token: string) => {
  if (!isEsignConfigured()) return null;
  if (!token || !token.includes(".")) return null;
  const [data, signature] = token.split(".");
  if (!data || !signature) return null;
  try {
    // Compare digests of equal length so malformed tokens cannot throw.
    const expected = hmac(data);
    const supplied = crypto.createHash("sha256").update(Buffer.from(signature, "base64url")).digest();
    const expectedHashed = crypto.createHash("sha256").update(expected).digest();
    if (!crypto.timingSafeEqual(supplied, expectedHashed)) return null;
    const payload = JSON.parse(fromBase64Url(data)) as ConsumerNoticeTokenPayload;
    if (!payload?.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
};
