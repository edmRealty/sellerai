/** Builds a Street View Static API URL only when a key is configured. No network call. */
export function streetViewStaticUrl(address: string, apiKey: string | undefined | null): string | null {
  const key = apiKey?.trim();
  const location = address?.trim();
  if (!key || !location) return null;
  const params = new URLSearchParams({
    size: "640x360",
    location,
    key,
    source: "outdoor",
    return_error_code: "true"
  });
  return `https://maps.googleapis.com/maps/api/streetview?${params.toString()}`;
}

export function streetViewKey(env: Record<string, string | undefined> = process.env): string {
  return env.STREET_VIEW_API_KEY?.trim() || env.GOOGLE_MAPS_API_KEY?.trim() || "";
}

export async function clientStreetViewPhoto(address: string): Promise<{ url: string; source: string; caption: string } | null> {
  const response = await fetch(`/api/street-view?address=${encodeURIComponent(address)}`);
  const body = await response.json().catch(() => null);
  if (body?.mode !== "streetview") return null;
  return {
    url: `/api/street-view?address=${encodeURIComponent(address)}&image=1`,
    source: "Google Street View",
    caption: "Street-level view of the property"
  };
}
