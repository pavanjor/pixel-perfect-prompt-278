import type { GeoPoint } from "./overtime";

/** Reads the phone's GPS; works without internet. Resolves null when denied, unavailable or too slow. */
export function currentPosition(timeoutMs = 15000): Promise<GeoPoint | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}
export const mapUrl = (p: GeoPoint) => `https://www.google.com/maps?q=${p.latitude},${p.longitude}`;
