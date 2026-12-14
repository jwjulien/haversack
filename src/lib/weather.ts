import {
  isCachedForecastFresh,
  OPEN_METEO_FORECAST_ENDPOINT,
  parseOpenMeteoDailyForecast,
  type CachedTripForecast,
} from '@/engine';

const FORECAST_STORAGE_PREFIX = 'haversack_forecast_';

/**
 * Shared Open-Meteo JSON fetcher used by live short-range forecasts (Today Mode)
 * and designed to be reused by future historical climate queries (Archive API).
 */
export async function fetchOpenMeteoJson(
  endpoint: string,
  params: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<unknown> {
  const url = new URL(endpoint);
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== '') {
      url.searchParams.set(key, String(val));
    }
  }
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    throw new Error(`Open-Meteo returned HTTP ${res.status}`);
  }
  return res.json();
}

export function readCachedTripForecast(tripId: string): CachedTripForecast | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${FORECAST_STORAGE_PREFIX}${tripId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedTripForecast;
    if (!parsed || !Array.isArray(parsed.days)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedTripForecast(snapshot: CachedTripForecast): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${FORECAST_STORAGE_PREFIX}${snapshot.tripId}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetches a compact 3-day live forecast (today + next 2 days) from keyless Open-Meteo
 * for the given coordinates, caching the latest snapshot locally for offline readability.
 */
export async function fetchTripShortForecast(
  tripId: string,
  coords: { latitude: number; longitude: number },
  locationLabel: string,
  options: { force?: boolean; forecastDays?: number; signal?: AbortSignal } = {},
): Promise<CachedTripForecast | null> {
  const cached = readCachedTripForecast(tripId);
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  if (isOffline) {
    return cached;
  }

  if (!options.force && isCachedForecastFresh(cached, coords)) {
    return cached;
  }

  try {
    const raw = await fetchOpenMeteoJson(
      OPEN_METEO_FORECAST_ENDPOINT,
      {
        latitude: coords.latitude.toFixed(4),
        longitude: coords.longitude.toFixed(4),
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
        temperature_unit: 'fahrenheit',
        timezone: 'auto',
        forecast_days: options.forecastDays ?? 3,
      },
      options.signal,
    );
    const days = parseOpenMeteoDailyForecast(raw);
    if (days.length === 0) {
      return cached;
    }
    const snapshot: CachedTripForecast = {
      tripId,
      latitude: coords.latitude,
      longitude: coords.longitude,
      locationLabel,
      fetchedAt: new Date().toISOString(),
      days,
    };
    writeCachedTripForecast(snapshot);
    return snapshot;
  } catch {
    return cached;
  }
}
