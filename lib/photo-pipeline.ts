export type PhotoStorageMode = "drive" | "supabase" | "local";

export function photoStorageMode(env: Record<string, string | undefined> = process.env): PhotoStorageMode {
  if (env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim() && env.GOOGLE_DRIVE_FOLDER_ID?.trim()) return "drive";
  if (env.NEXT_PUBLIC_SUPABASE_URL?.trim() && (env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY2?.trim())) {
    return "supabase";
  }
  return "local";
}

export function watermarkText(logoConfigured: boolean): string {
  return logoConfigured ? "" : "HousingPA";
}

export function reorderList<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items.slice();
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function temporaryPhotoMinimum(plan: "own" | "pro" | "" | null | undefined): number {
  return plan === "pro" ? 1 : 1;
}
