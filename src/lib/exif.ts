import exifr from 'exifr';
import { validateCoordinates, type PhotoExifData } from '@/engine';

function toLocalIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    const hh = String(value.getHours()).padStart(2, '0');
    const mm = String(value.getMinutes()).padStart(2, '0');
    const ss = String(value.getSeconds()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    // EXIF strings sometimes use "YYYY:MM:DD HH:mm:ss"
    const colonMatch = /^(\d{4}):(\d{2}):(\d{2})[\sT](\d{2}:\d{2}(?::\d{2})?)/.exec(trimmed);
    if (colonMatch) {
      return `${colonMatch[1]}-${colonMatch[2]}-${colonMatch[3]}T${colonMatch[4]}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 19);
    }
  }
  return null;
}

/**
 * Extracts GPS `(latitude, longitude)` and capture timestamp (`takenAt`) from an image `File`
 * entirely client-side via `exifr` (works 100% offline). Must be called BEFORE canvas resizing,
 * which strips EXIF metadata. Never throws — returns nulls when EXIF is absent or unreadable.
 */
export async function extractPhotoExif(file: File): Promise<PhotoExifData> {
  try {
    const parsed = (await exifr.parse(file, {
      gps: true,
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'],
    })) as Record<string, unknown> | null | undefined;

    if (!parsed || typeof parsed !== 'object') {
      return { latitude: null, longitude: null, takenAt: null };
    }

    let latitude: number | null =
      typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude)
        ? Number(parsed.latitude.toFixed(6))
        : null;
    let longitude: number | null =
      typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude)
        ? Number(parsed.longitude.toFixed(6))
        : null;

    if (
      latitude === null ||
      longitude === null ||
      (latitude === 0 && longitude === 0) ||
      validateCoordinates(latitude, longitude) !== null
    ) {
      latitude = null;
      longitude = null;
    }

    const takenAt =
      toLocalIsoTimestamp(parsed.DateTimeOriginal) ??
      toLocalIsoTimestamp(parsed.CreateDate) ??
      toLocalIsoTimestamp(parsed.ModifyDate) ??
      null;

    return { latitude, longitude, takenAt };
  } catch {
    return { latitude: null, longitude: null, takenAt: null };
  }
}
