import { env } from '../config/env';

export interface GeocodeResult {
  address: string;
  latitude: number;
  longitude: number;
  provider: 'mock' | 'nominatim';
  confidence: number;
}

const KNOWN_CITIES: Record<string, { lat: number; lng: number }> = {
  chicago: { lat: 41.8781, lng: -87.6298 },
  milwaukee: { lat: 43.0389, lng: -87.9065 },
  austin: { lat: 30.2672, lng: -97.7431 },
  dallas: { lat: 32.7767, lng: -96.797 },
  detroit: { lat: 42.3314, lng: -83.0458 },
};

export async function geocodeAddress(address: string): Promise<GeocodeResult> {
  if (env.GEOCODING_MODE === 'nominatim') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'RouteSphere-Logistics/1.0' },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as Array<{ lat: string; lon: string }>;
        if (data.length > 0) {
          return {
            address,
            latitude: Number(data[0].lat),
            longitude: Number(data[0].lon),
            provider: 'nominatim',
            confidence: 0.9,
          };
        }
      }
    } catch {
      // Fallback to deterministic mock on provider timeout/error
    } finally {
      clearTimeout(timer);
    }
  }

  const lower = address.toLowerCase();
  for (const [city, coords] of Object.entries(KNOWN_CITIES)) {
    if (lower.includes(city)) {
      return {
        address,
        latitude: coords.lat,
        longitude: coords.lng,
        provider: 'mock',
        confidence: 0.85,
      };
    }
  }

  // Deterministic hash-based offset around Chicago hub for unknown synthetic addresses
  let hash = 0;
  for (let i = 0; i < address.length; i++) {
    hash = (hash * 31 + address.charCodeAt(i)) % 1000;
  }
  return {
    address,
    latitude: Number((41.85 + (hash % 100) * 0.001).toFixed(6)),
    longitude: Number((-87.65 + ((hash >> 4) % 100) * 0.001).toFixed(6)),
    provider: 'mock',
    confidence: 0.65,
  };
}
