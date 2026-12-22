import type { Lodging } from './logistics';
import { resolveVisitCoordinates, type Destination, type Visit } from './places';
import type { TripWaypoint } from './waypoints';

export type TemperatureUnit = 'F' | 'C';

export interface ClimateBaseTarget {
  id: string;
  label: string;
  kind: 'lodging' | 'destination' | 'waypoint';
  latitude: number;
  longitude: number;
  startDate: string | null;
  endDate: string | null;
}

export interface ArchiveDailyRecord {
  /** ISO YYYY-MM-DD */
  date: string;
  tempMaxF: number;
  tempMinF: number;
  precipMm: number;
}

export interface MonthlyClimateStat {
  /** 1 = Jan .. 12 = Dec */
  month: number;
  avgHighF: number;
  avgLowF: number;
  rainDayPct: number;
}

export interface WindowClimateStat {
  avgHighF: number;
  highP25F: number;
  highP75F: number;
  avgLowF: number;
  lowP25F: number;
  lowP75F: number;
  rainDayPct: number;
  sampleDays: number;
}

export interface BaseClimateSummary {
  id: string;
  label: string;
  kind: 'lodging' | 'destination' | 'waypoint';
  latitude: number;
  longitude: number;
  startDate: string | null;
  endDate: string | null;
  window: WindowClimateStat | null;
  monthly: MonthlyClimateStat[];
}

export interface TripClimateEnvelope {
  minExpectedLowF: number;
  maxExpectedHighF: number;
  avgLowF: number;
  avgHighF: number;
  maxRainDayPct: number;
  coldestBaseLabel: string;
  warmestBaseLabel: string;
  wettestBaseLabel: string;
}

export interface TripClimateCache {
  version: 1;
  fingerprint: string;
  mode: 'dated' | 'annual';
  fetchedAt: string;
  yearsStart: number;
  yearsEnd: number;
  bases: BaseClimateSummary[];
  envelope: TripClimateEnvelope | null;
}

export interface PackingClimateTag {
  label: string;
  tone: 'cool' | 'warm' | 'rain' | 'mild';
}

export const WET_DAY_THRESHOLD_MM = 1.0;

export const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function fahrenheitToCelsius(tempF: number): number {
  return Math.round(((tempF - 32) * 5) / 9);
}

export function formatTemp(tempF: number, unit: TemperatureUnit): string {
  const val = unit === 'C' ? fahrenheitToCelsius(tempF) : Math.round(tempF);
  return `${val}°${unit}`;
}

export function formatTempRange(lowF: number, highF: number, unit: TemperatureUnit): string {
  const a = unit === 'C' ? fahrenheitToCelsius(lowF) : Math.round(lowF);
  const b = unit === 'C' ? fahrenheitToCelsius(highF) : Math.round(highF);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (lo === hi) return `${lo}°${unit}`;
  return `${lo}–${hi}°${unit}`;
}

export function formatShortDateWindow(
  startDate: string | null,
  endDate: string | null,
): string | null {
  const parseMd = (iso: string | null): { m: number; d: number } | null => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const m = Number(iso.slice(5, 7));
    const d = Number(iso.slice(8, 10));
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return { m, d };
  };
  const s = parseMd(startDate);
  const e = parseMd(endDate);
  if (!s) return null;
  const sMonth = SHORT_MONTH_NAMES[s.m - 1];
  if (!e || (e.m === s.m && e.d === s.d)) {
    return `${sMonth} ${s.d}`;
  }
  const eMonth = SHORT_MONTH_NAMES[e.m - 1];
  if (e.m === s.m) {
    return `${sMonth} ${s.d}–${e.d}`;
  }
  return `${sMonth} ${s.d}–${eMonth} ${e.d}`;
}

/**
 * Returns the 5 most recent complete calendar years relative to `now`
 * (e.g. in 2026 -> 2021..2025) so ERA5 archive data is complete for all 12 months.
 */
export function computeArchiveYearRange(
  now: Date = new Date(),
  years = 5,
): { yearsStart: number; yearsEnd: number; startIso: string; endIso: string } {
  const safeYears = Math.max(1, Math.trunc(years));
  const yearsEnd = now.getFullYear() - 1;
  const yearsStart = yearsEnd - (safeYears - 1);
  return {
    yearsStart,
    yearsEnd,
    startIso: `${yearsStart}-01-01`,
    endIso: `${yearsEnd}-12-31`,
  };
}

/**
 * Resolves mapped climate targets for a Trip:
 * 1. Active (non-cancelled) Lodgings with direct or inherited Place coordinates.
 * 2. Fallback to non-skipped Visits with direct override or inherited Place coordinates.
 * 3. Fallback to trip-scoped Route Sketch Waypoints (sampled up to 5 evenly-spaced stops).
 * Deduplicates identical rounded `(lat, lng)` + date-window targets.
 */
export function resolveClimateBaseTargets(
  trip: { start: string | null; end: string | null },
  lodgings: readonly Lodging[],
  visits: readonly Visit[],
  destinations: readonly Destination[],
  waypoints: readonly TripWaypoint[] = [],
): ClimateBaseTarget[] {
  const destsById = new Map(destinations.map((d) => [d.id, d]));

  const rawTargets: ClimateBaseTarget[] = [];

  for (const lodging of lodgings) {
    if (lodging.status === 'cancelled') continue;
    let lat = lodging.latitude;
    let lng = lodging.longitude;

    if ((lat === null || lng === null) && lodging.destination) {
      const dest = destsById.get(lodging.destination);
      if (dest && dest.latitude !== null && dest.longitude !== null) {
        lat = dest.latitude;
        lng = dest.longitude;
      }
    }

    if (lat === null || lng === null) continue;
    rawTargets.push({
      id: lodging.id,
      label: lodging.name.trim() || 'Base',
      kind: 'lodging',
      latitude: lat,
      longitude: lng,
      startDate: lodging.check_in || trip.start || null,
      endDate: lodging.check_out || lodging.check_in || trip.end || trip.start || null,
    });
  }

  if (rawTargets.length === 0) {
    for (const visit of visits) {
      if (visit.status === 'skipped') continue;
      const dest = destsById.get(visit.destination);
      const coords = resolveVisitCoordinates(visit, dest);
      if (!coords) continue;
      rawTargets.push({
        id: dest?.id ?? visit.id,
        label: dest?.name.trim() || 'Place',
        kind: 'destination',
        latitude: coords.latitude,
        longitude: coords.longitude,
        startDate: visit.date ?? trip.start ?? null,
        endDate: visit.date ?? trip.end ?? trip.start ?? null,
      });
    }
  }

  if (rawTargets.length === 0 && waypoints.length > 0) {
    const maxSampled = 5;
    const sampled: TripWaypoint[] =
      waypoints.length <= maxSampled
        ? [...waypoints]
        : Array.from({ length: maxSampled }, (_, idx) => {
            const pick = Math.round((idx * (waypoints.length - 1)) / (maxSampled - 1));
            return waypoints[pick];
          });

    for (const wp of sampled) {
      rawTargets.push({
        id: wp.id,
        label: wp.label.trim() || 'Waypoint',
        kind: 'waypoint',
        latitude: wp.latitude,
        longitude: wp.longitude,
        startDate: trip.start ?? null,
        endDate: trip.end ?? trip.start ?? null,
      });
    }
  }

  const seen = new Set<string>();
  const deduped: ClimateBaseTarget[] = [];
  for (const t of rawTargets) {
    const key = `${t.latitude.toFixed(2)},${t.longitude.toFixed(2)}|${t.startDate ?? ''}|${t.endDate ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(t);
  }
  return deduped;
}

/**
 * Deterministic cache key capturing trip dates and rounded base coordinates/windows.
 * Any date or coordinate change invalidates the cached climate automatically.
 */
export function computeClimateFingerprint(
  trip: { start: string | null; end: string | null },
  targets: readonly ClimateBaseTarget[],
): string {
  const mode = trip.start || targets.some((t) => Boolean(t.startDate)) ? 'dated' : 'annual';
  const baseParts = targets
    .map(
      (t) =>
        `${t.latitude.toFixed(2)},${t.longitude.toFixed(2)}:${t.startDate ?? ''}:${t.endDate ?? ''}`,
    )
    .sort();
  return `v1|${mode}|${trip.start ?? ''}|${trip.end ?? ''}|${baseParts.join(';')}`;
}

export function isClimateCacheValid(
  cache: TripClimateCache | null | undefined,
  expectedFingerprint: string,
): cache is TripClimateCache {
  if (!cache || cache.version !== 1) return false;
  if (!expectedFingerprint || cache.fingerprint !== expectedFingerprint) return false;
  return Array.isArray(cache.bases) && cache.bases.length > 0;
}

/**
 * Parses Open-Meteo Archive daily JSON payload (`temperature_2m_max`, `temperature_2m_min`,
 * `precipitation_sum`) into typed `ArchiveDailyRecord[]`.
 */
export function parseOpenMeteoArchiveDaily(raw: unknown): ArchiveDailyRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const daily = (raw as { daily?: Record<string, unknown> }).daily;
  if (!daily || typeof daily !== 'object') return [];

  const times = Array.isArray(daily.time) ? daily.time : [];
  const maxs = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
  const mins = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
  const precips = Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum : [];

  const records: ArchiveDailyRecord[] = [];
  for (let i = 0; i < times.length; i++) {
    const date = typeof times[i] === 'string' ? times[i] : '';
    const tempMaxF = typeof maxs[i] === 'number' && Number.isFinite(maxs[i]) ? maxs[i] : null;
    const tempMinF = typeof mins[i] === 'number' && Number.isFinite(mins[i]) ? mins[i] : null;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || tempMaxF === null || tempMinF === null) {
      continue;
    }
    const rawPrecip = precips[i];
    const precipMm =
      typeof rawPrecip === 'number' && Number.isFinite(rawPrecip) && rawPrecip >= 0 ? rawPrecip : 0;

    records.push({
      date,
      tempMaxF,
      tempMinF,
      precipMm,
    });
  }
  return records;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function toMonthDayKey(isoDate: string): number {
  return Number(isoDate.slice(5, 7)) * 100 + Number(isoDate.slice(8, 10));
}

/**
 * Computes 12-month Jan..Dec historical climate averages from multi-year daily archive records.
 */
export function computeMonthlyClimate(records: readonly ArchiveDailyRecord[]): MonthlyClimateStat[] {
  const buckets: Array<{ highs: number[]; lows: number[]; wet: number; total: number }> = Array.from(
    { length: 12 },
    () => ({ highs: [], lows: [], wet: 0, total: 0 }),
  );

  for (const rec of records) {
    const m = Number(rec.date.slice(5, 7));
    if (m < 1 || m > 12) continue;
    const b = buckets[m - 1];
    b.highs.push(rec.tempMaxF);
    b.lows.push(rec.tempMinF);
    if (rec.precipMm >= WET_DAY_THRESHOLD_MM) b.wet += 1;
    b.total += 1;
  }

  return buckets.map((b, idx) => ({
    month: idx + 1,
    avgHighF: Math.round(mean(b.highs)),
    avgLowF: Math.round(mean(b.lows)),
    rainDayPct: b.total > 0 ? Math.round((b.wet / b.total) * 100) : 0,
  }));
}

/**
 * Computes historical climate statistics for a calendar window (`startDate`..`endDate`)
 * across all years present in `records`, supporting year-wrapping windows (e.g. Dec 29 – Jan 3)
 * and Feb 29 leap-day windows.
 */
export function computeWindowClimate(
  records: readonly ArchiveDailyRecord[],
  startDate: string | null,
  endDate: string | null,
): WindowClimateStat | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const effectiveEnd =
    endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : startDate;

  let startMd = toMonthDayKey(startDate);
  let endMd = toMonthDayKey(effectiveEnd);

  // If the only selected day is Feb 29, widen slightly to Feb 28..Mar 1 so non-leap years contribute
  if (startMd === 229 && endMd === 229) {
    startMd = 228;
    endMd = 301;
  }

  const highs: number[] = [];
  const lows: number[] = [];
  let wetDays = 0;

  for (const rec of records) {
    const md = toMonthDayKey(rec.date);
    const inWindow =
      startMd <= endMd ? md >= startMd && md <= endMd : md >= startMd || md <= endMd;
    if (!inWindow) continue;
    highs.push(rec.tempMaxF);
    lows.push(rec.tempMinF);
    if (rec.precipMm >= WET_DAY_THRESHOLD_MM) wetDays += 1;
  }

  if (highs.length === 0) return null;

  const sortedHighs = [...highs].sort((a, b) => a - b);
  const sortedLows = [...lows].sort((a, b) => a - b);

  return {
    avgHighF: Math.round(mean(sortedHighs)),
    highP25F: Math.round(percentile(sortedHighs, 0.25)),
    highP75F: Math.round(percentile(sortedHighs, 0.75)),
    avgLowF: Math.round(mean(sortedLows)),
    lowP25F: Math.round(percentile(sortedLows, 0.25)),
    lowP75F: Math.round(percentile(sortedLows, 0.75)),
    rainDayPct: Math.round((wetDays / highs.length) * 100),
    sampleDays: highs.length,
  };
}

/**
 * Aggregates per-base dated climate summaries into an overall Trip climate envelope
 * covering the coldest expected lows, warmest expected highs, and highest rain likelihood.
 */
export function computeTripClimateEnvelope(
  bases: readonly BaseClimateSummary[],
): TripClimateEnvelope | null {
  const datedBases = bases.filter(
    (b): b is BaseClimateSummary & { window: WindowClimateStat } => b.window !== null,
  );
  if (datedBases.length === 0) return null;

  let coldest = datedBases[0];
  let warmest = datedBases[0];
  let wettest = datedBases[0];

  for (const b of datedBases) {
    if (b.window.avgLowF < coldest.window.avgLowF) coldest = b;
    if (b.window.avgHighF > warmest.window.avgHighF) warmest = b;
    if (b.window.rainDayPct > wettest.window.rainDayPct) wettest = b;
  }

  return {
    minExpectedLowF: coldest.window.avgLowF,
    maxExpectedHighF: warmest.window.avgHighF,
    avgLowF: Math.round(mean(datedBases.map((b) => b.window.avgLowF))),
    avgHighF: Math.round(mean(datedBases.map((b) => b.window.avgHighF))),
    maxRainDayPct: wettest.window.rainDayPct,
    coldestBaseLabel: coldest.label,
    warmestBaseLabel: warmest.label,
    wettestBaseLabel: wettest.label,
  };
}

/**
 * Generates concise packing takeaway tags from a temperature/rain snapshot.
 */
export function buildPackingClimateTags(
  stats: { minLowF: number; maxHighF: number; rainDayPct: number },
  unit: TemperatureUnit,
): PackingClimateTag[] {
  const tags: PackingClimateTag[] = [];

  if (stats.minLowF <= 35) {
    tags.push({ label: `Freezing nights (~${formatTemp(stats.minLowF, unit)})`, tone: 'cool' });
  } else if (stats.minLowF < 50) {
    tags.push({ label: `Chilly nights (~${formatTemp(stats.minLowF, unit)})`, tone: 'cool' });
  }

  if (stats.maxHighF >= 85) {
    tags.push({ label: `Hot highs (~${formatTemp(stats.maxHighF, unit)})`, tone: 'warm' });
  } else if (stats.maxHighF >= 75) {
    tags.push({ label: `Warm days (~${formatTemp(stats.maxHighF, unit)})`, tone: 'warm' });
  }

  if (stats.rainDayPct >= 45) {
    tags.push({ label: `Rain likely (~${stats.rainDayPct}% of days)`, tone: 'rain' });
  } else if (stats.rainDayPct >= 25) {
    tags.push({ label: `Occasional rain (~${stats.rainDayPct}%)`, tone: 'rain' });
  }

  if (tags.length === 0) {
    tags.push({ label: 'Mild & mostly dry', tone: 'mild' });
  }

  return tags;
}
