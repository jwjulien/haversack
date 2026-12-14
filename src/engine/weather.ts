/**
 * Shared Open-Meteo weather types, WMO code descriptions, and cache freshness helpers.
 * Designed to be reused by both live short-range forecasts (On-Trip Today Mode)
 * and historical climate summaries (Historical Climate & Weather Suggestions).
 */

export type WeatherIconKind =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm';

export interface WeatherCodeInfo {
  label: string;
  icon: WeatherIconKind;
}

export interface DailyForecastDay {
  /** Local ISO date YYYY-MM-DD */
  date: string;
  weatherCode: number;
  tempMaxF: number;
  tempMinF: number;
  precipChance: number | null;
}

export interface CachedTripForecast {
  tripId: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
  fetchedAt: string;
  days: DailyForecastDay[];
}

export const OPEN_METEO_FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
export const OPEN_METEO_ARCHIVE_ENDPOINT = 'https://archive-api.open-meteo.com/v1/archive';

/**
 * Maps WMO Weather interpretation codes (used by Open-Meteo forecast & archive APIs)
 * to concise labels and icon categories.
 */
export function describeWmoWeatherCode(code: number): WeatherCodeInfo {
  if (code === 0) return { label: 'Clear', icon: 'clear' };
  if (code === 1) return { label: 'Mostly clear', icon: 'partly_cloudy' };
  if (code === 2) return { label: 'Partly cloudy', icon: 'partly_cloudy' };
  if (code === 3) return { label: 'Overcast', icon: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: 'fog' };
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
    return { label: 'Drizzle', icon: 'drizzle' };
  }
  if (code === 61 || code === 63 || code === 65 || code === 66 || code === 67) {
    return { label: 'Rain', icon: 'rain' };
  }
  if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
    return { label: 'Snow', icon: 'snow' };
  }
  if (code === 80 || code === 81 || code === 82) {
    return { label: 'Showers', icon: 'rain' };
  }
  if (code === 95 || code === 96 || code === 99) {
    return { label: 'Thunderstorm', icon: 'storm' };
  }
  return { label: 'Fair', icon: 'partly_cloudy' };
}

/**
 * Parses an Open-Meteo daily forecast JSON payload into typed `DailyForecastDay[]`.
 */
export function parseOpenMeteoDailyForecast(raw: unknown): DailyForecastDay[] {
  if (!raw || typeof raw !== 'object') return [];
  const daily = (raw as { daily?: Record<string, unknown> }).daily;
  if (!daily || typeof daily !== 'object') return [];

  const times = Array.isArray(daily.time) ? daily.time : [];
  const codes = Array.isArray(daily.weather_code) ? daily.weather_code : [];
  const maxs = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
  const mins = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
  const precips = Array.isArray(daily.precipitation_probability_max)
    ? daily.precipitation_probability_max
    : [];

  const days: DailyForecastDay[] = [];
  for (let i = 0; i < times.length; i++) {
    const date = typeof times[i] === 'string' ? times[i] : '';
    const tempMaxF = typeof maxs[i] === 'number' && Number.isFinite(maxs[i]) ? maxs[i] : null;
    const tempMinF = typeof mins[i] === 'number' && Number.isFinite(mins[i]) ? mins[i] : null;
    if (!date || tempMaxF === null || tempMinF === null) continue;
    const weatherCode =
      typeof codes[i] === 'number' && Number.isFinite(codes[i]) ? Math.trunc(codes[i]) : 0;
    const rawPrecip = precips[i];
    const precipChance =
      typeof rawPrecip === 'number' && Number.isFinite(rawPrecip)
        ? Math.max(0, Math.min(100, Math.round(rawPrecip)))
        : null;

    days.push({
      date,
      weatherCode,
      tempMaxF: Math.round(tempMaxF),
      tempMinF: Math.round(tempMinF),
      precipChance,
    });
  }
  return days;
}

/**
 * Rough great-circle distance in km used to detect whether a Trip's active Base
 * moved far enough to warrant refreshing a cached weather snapshot.
 */
export function approxDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isCachedForecastFresh(
  cached: CachedTripForecast | null,
  coords: { latitude: number; longitude: number },
  nowMs: number = Date.now(),
  maxAgeMs: number = 2 * 60 * 60 * 1000,
  maxDriftKm: number = 10,
): boolean {
  if (!cached || cached.days.length === 0) return false;
  const fetchedMs = Date.parse(cached.fetchedAt);
  if (!Number.isFinite(fetchedMs) || nowMs - fetchedMs > maxAgeMs) return false;
  return approxDistanceKm(cached, coords) <= maxDriftKm;
}
