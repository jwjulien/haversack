import { createSignal } from 'solid-js';
import {
  computeArchiveYearRange,
  computeClimateFingerprint,
  computeMonthlyClimate,
  computeTripClimateEnvelope,
  computeWindowClimate,
  isCachedForecastFresh,
  OPEN_METEO_ARCHIVE_ENDPOINT,
  OPEN_METEO_FORECAST_ENDPOINT,
  parseOpenMeteoArchiveDaily,
  parseOpenMeteoDailyForecast,
  type ArchiveDailyRecord,
  type BaseClimateSummary,
  type CachedTripForecast,
  type ClimateBaseTarget,
  type TemperatureUnit,
  type TripClimateCache,
} from '@/engine';

const FORECAST_STORAGE_PREFIX = 'haversack_forecast_';
const CLIMATE_STORAGE_PREFIX = 'haversack_climate_';
const TEMP_UNIT_STORAGE_KEY = 'haversack_temp_unit';

function readInitialTempUnit(): TemperatureUnit {
  if (typeof localStorage === 'undefined') return 'F';
  const stored = localStorage.getItem(TEMP_UNIT_STORAGE_KEY);
  return stored === 'C' ? 'C' : 'F';
}

const [tempUnitSignal, setTempUnitSignal] = createSignal<TemperatureUnit>(readInitialTempUnit());

export function tempUnit(): TemperatureUnit {
  return tempUnitSignal();
}

export function setTempUnit(unit: TemperatureUnit): void {
  setTempUnitSignal(unit);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(TEMP_UNIT_STORAGE_KEY, unit);
    } catch {
      // Ignore storage quota errors
    }
  }
}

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

export function readCachedTripClimate(tripId: string): TripClimateCache | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${CLIMATE_STORAGE_PREFIX}${tripId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TripClimateCache;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.bases)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedTripClimate(tripId: string, cache: TripClimateCache): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${CLIMATE_STORAGE_PREFIX}${tripId}`, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Queries the keyless Open-Meteo Historical Weather (ERA5) Archive API over the
 * past 5 complete calendar years for each unique Base coordinate (1 HTTP call per
 * unique rounded lat/lng), computing both dated Trip window bands and 12-month
 * Jan–Dec annual climate profiles.
 */
export async function fetchTripHistoricalClimate(
  trip: { id: string; start: string | null; end: string | null },
  targets: readonly ClimateBaseTarget[],
  options: { signal?: AbortSignal; years?: number } = {},
): Promise<TripClimateCache> {
  if (targets.length === 0) {
    throw new Error('No mapped Destinations or Lodgings with coordinates to query.');
  }

  const { yearsStart, yearsEnd, startIso, endIso } = computeArchiveYearRange(
    new Date(),
    options.years ?? 5,
  );
  const fingerprint = computeClimateFingerprint(trip, targets);

  // Deduplicate Open-Meteo Archive requests by rounded lat/lng (~1 km)
  const recordsByCoordKey = new Map<string, ArchiveDailyRecord[]>();
  const uniqueCoords = new Map<string, { latitude: number; longitude: number }>();
  for (const t of targets) {
    const coordKey = `${t.latitude.toFixed(2)},${t.longitude.toFixed(2)}`;
    if (!uniqueCoords.has(coordKey)) {
      uniqueCoords.set(coordKey, { latitude: t.latitude, longitude: t.longitude });
    }
  }

  const entries = Array.from(uniqueCoords.entries());
  await Promise.all(
    entries.map(async ([coordKey, coords]) => {
      const raw = await fetchOpenMeteoJson(
        OPEN_METEO_ARCHIVE_ENDPOINT,
        {
          latitude: coords.latitude.toFixed(4),
          longitude: coords.longitude.toFixed(4),
          start_date: startIso,
          end_date: endIso,
          daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
          temperature_unit: 'fahrenheit',
          precipitation_unit: 'mm',
          timezone: 'auto',
        },
        options.signal,
      );
      const parsed = parseOpenMeteoArchiveDaily(raw);
      if (parsed.length === 0) {
        throw new Error('Open-Meteo returned no historical daily records for this location.');
      }
      recordsByCoordKey.set(coordKey, parsed);
    }),
  );

  const bases: BaseClimateSummary[] = targets.map((t) => {
    const coordKey = `${t.latitude.toFixed(2)},${t.longitude.toFixed(2)}`;
    const records = recordsByCoordKey.get(coordKey) ?? [];
    const monthly = computeMonthlyClimate(records);
    const window = computeWindowClimate(records, t.startDate, t.endDate);
    return {
      id: t.id,
      label: t.label,
      kind: t.kind,
      latitude: t.latitude,
      longitude: t.longitude,
      startDate: t.startDate,
      endDate: t.endDate,
      window,
      monthly,
    };
  });

  const envelope = computeTripClimateEnvelope(bases);
  const mode: 'dated' | 'annual' = envelope !== null ? 'dated' : 'annual';

  const cache: TripClimateCache = {
    version: 1,
    fingerprint,
    mode,
    fetchedAt: new Date().toISOString(),
    yearsStart,
    yearsEnd,
    bases,
    envelope,
  };

  writeCachedTripClimate(trip.id, cache);
  return cache;
}
