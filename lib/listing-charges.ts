export type ListingCharges = {
  commissionPercent: number;
  lockboxInstall: number;
  yardSign: number;
  photographer: number;
  mls: number;
};

export const DEFAULT_CHARGES: ListingCharges = {
  commissionPercent: 5,
  lockboxInstall: 99,
  yardSign: 0,
  photographer: 399,
  mls: 0
};

function readNumber(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 100000) return fallback;
  return value;
}

export function readListingCharges(env: Record<string, string | undefined> = process.env): ListingCharges {
  return {
    commissionPercent: readNumber(env.LISTING_COMMISSION_PERCENT, DEFAULT_CHARGES.commissionPercent),
    lockboxInstall: readNumber(env.LOCKBOX_INSTALL_FEE, DEFAULT_CHARGES.lockboxInstall),
    yardSign: readNumber(env.YARD_SIGN_FEE, DEFAULT_CHARGES.yardSign),
    photographer: readNumber(env.PHOTOGRAPHER_FEE, DEFAULT_CHARGES.photographer),
    mls: readNumber(env.MLS_LISTING_FEE, DEFAULT_CHARGES.mls)
  };
}

export function chargeLines(charges: ListingCharges, choices: { mls?: boolean | null; yardSign?: boolean | null; lockbox?: string | null; photographer?: boolean }): { id: string; label: string; amount: number }[] {
  const lines: { id: string; label: string; amount: number }[] = [];
  if (choices.mls) lines.push({ id: "mls", label: "MLS and listing websites", amount: charges.mls });
  if (choices.yardSign) lines.push({ id: "yard-sign", label: "Yard sign, ordered and shipped", amount: charges.yardSign });
  if (choices.lockbox === "install") lines.push({ id: "lockbox", label: "Lockbox delivery and placement", amount: charges.lockboxInstall });
  if (choices.photographer) lines.push({ id: "photographer", label: "Professional photographer", amount: charges.photographer });
  return lines;
}
