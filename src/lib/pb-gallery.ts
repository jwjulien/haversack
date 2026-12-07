import { enrichGalleryPhotos, type EnrichedGalleryPhoto } from '@/engine';
import { getProtectedFileToken, listTripPhotos } from './pb-journal';
import { listDestinations, listSpots, listVisits } from './pb-places';
import { listTrips } from './pb-trips';

export interface GalleryData {
  photos: EnrichedGalleryPhoto[];
  fileToken: string;
}

/**
 * Loads all member-accessible trip photos enriched with trip, visit, spot, destination,
 * date, and resolved map coordinates, alongside a fresh protected file access token.
 */
export async function fetchGalleryData(): Promise<GalleryData> {
  const [photos, trips, visits, spots, destinations, fileToken] = await Promise.all([
    listTripPhotos(),
    listTrips(),
    listVisits(),
    listSpots(),
    listDestinations(),
    getProtectedFileToken(),
  ]);

  return {
    photos: enrichGalleryPhotos(photos, trips, visits, spots, destinations),
    fileToken,
  };
}
