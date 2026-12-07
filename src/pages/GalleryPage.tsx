import { A, useNavigate, useSearchParams } from '@solidjs/router';
import { Calendar, Compass, Map as MapIcon, RefreshCw } from 'lucide-solid';
import { For, Match, Show, Switch, createMemo, createResource, createSignal } from 'solid-js';
import { PhotoMap } from '@/components/maps/PhotoMap';
import { GalleryLightbox } from '@/components/media/GalleryLightbox';
import {
  buildPhotoMapLocations,
  filterGalleryPhotos,
  getGalleryYears,
  groupPhotosByMonth,
  groupPhotosByTrip,
  type EnrichedGalleryPhoto,
  type PhotoMapLocation,
} from '@/engine';
import { fetchGalleryData } from '@/lib/pb-gallery';
import { getPhotoUrl } from '@/lib/pb-journal';

type GalleryView = 'trips' | 'dates' | 'map';

export function GalleryPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, { refetch }] = createResource(fetchGalleryData);

  const [query, setQuery] = createSignal('');
  const [selectedYear, setSelectedYear] = createSignal<string | null>(null);
  const [lightboxPhotos, setLightboxPhotos] = createSignal<EnrichedGalleryPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = createSignal<number | null>(null);

  const activeView = (): GalleryView => {
    const raw = searchParams.view;
    if (raw === 'dates' || raw === 'map') return raw;
    return 'trips';
  };

  const setView = (view: GalleryView) => {
    setSearchParams({ view: view === 'trips' ? undefined : view });
  };

  const allPhotos = createMemo(() => data()?.photos ?? []);
  const years = createMemo(() => getGalleryYears(allPhotos()));

  const filteredPhotos = createMemo(() =>
    filterGalleryPhotos(allPhotos(), {
      query: query(),
      year: selectedYear(),
    }),
  );

  const tripGroups = createMemo(() => groupPhotosByTrip(filteredPhotos()));
  const monthGroups = createMemo(() => groupPhotosByMonth(filteredPhotos()));
  const mapProjection = createMemo(() => buildPhotoMapLocations(filteredPhotos()));

  const openLightboxForList = (list: EnrichedGalleryPhoto[], index: number) => {
    setLightboxPhotos(list);
    setLightboxIndex(index);
  };

  const handleOpenLocationPhotos = (loc: PhotoMapLocation, startIndex = 0) => {
    openLightboxForList(loc.photos, startIndex);
  };

  const handleRefresh = async () => {
    await refetch();
  };

  const handlePhotoChanged = async () => {
    await refetch();
    // Re-sync lightbox photos after caption edit or delete
    const latest = new Map((data()?.photos ?? []).map((p) => [p.photo.id, p]));
    setLightboxPhotos((prev) =>
      prev.map((item) => latest.get(item.photo.id)).filter((x): x is EnrichedGalleryPhoto => Boolean(x)),
    );
  };

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Gallery</h1>
          <p class="page-subtitle">
            Browse photos across all trips by trip, date, or interactive photo map.
          </p>
        </div>
        <div class="header-actions">
          <button
            type="button"
            class="btn btn-sm"
            disabled={data.loading}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </header>

      <div class="card detail-panel" style={{ 'margin-bottom': '16px' }}>
        <div class="toolbar">
          <div class="chip-list" role="tablist" aria-label="Gallery view">
            <button
              type="button"
              role="tab"
              aria-selected={activeView() === 'trips'}
              class="chip"
              classList={{ active: activeView() === 'trips' }}
              onClick={() => setView('trips')}
            >
              <Compass size={14} />
              By Trip
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView() === 'dates'}
              class="chip"
              classList={{ active: activeView() === 'dates' }}
              onClick={() => setView('dates')}
            >
              <Calendar size={14} />
              By Date
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView() === 'map'}
              class="chip"
              classList={{ active: activeView() === 'map' }}
              onClick={() => setView('map')}
            >
              <MapIcon size={14} />
              Photo Map
            </button>
          </div>

          <input
            type="search"
            class="text-input compact-input"
            style={{ 'max-width': '280px' }}
            placeholder="Search captions, trips, places…"
            value={query()}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
        </div>

        <Show when={years().length > 1}>
          <div class="chip-list" style={{ 'margin-top': '10px' }}>
            <button
              type="button"
              class="chip"
              classList={{ active: selectedYear() === null }}
              onClick={() => setSelectedYear(null)}
            >
              All Years ({allPhotos().length})
            </button>
            <For each={years()}>
              {(yr) => (
                <button
                  type="button"
                  class="chip"
                  classList={{ active: selectedYear() === yr }}
                  onClick={() => setSelectedYear((prev) => (prev === yr ? null : yr))}
                >
                  {yr}
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <Show when={data.loading && !data()}>
        <div class="card">
          <p class="muted">Loading gallery…</p>
        </div>
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load gallery photos.
        </div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <Show
            when={filteredPhotos().length > 0}
            fallback={
              <div class="card">
                <p class="muted">
                  {allPhotos().length === 0
                    ? 'No trip photos yet. Upload photos from any Trip Journal or Visit, or import them from Settings.'
                    : 'No photos match the current search or year filter.'}
                </p>
              </div>
            }
          >
            <Switch>
              <Match when={activeView() === 'trips'}>
                <div class="tab-panel">
                  <For each={tripGroups()}>
                    {(group) => (
                      <div class="card detail-panel">
                        <div class="toolbar" style={{ 'margin-bottom': '10px' }}>
                          <div>
                            <A
                              href={`/trips/${group.tripId}`}
                              class="card-title"
                              style={{ 'text-decoration': 'none', color: 'inherit' }}
                            >
                              {group.tripName}
                            </A>
                            <div class="list-row-sub">
                              <Show when={group.tripStart}>
                                {group.tripStart}
                                {group.tripEnd && group.tripEnd !== group.tripStart
                                  ? ` → ${group.tripEnd}`
                                  : ''}{' '}
                                ·{' '}
                              </Show>
                              {group.photos.length} photo{group.photos.length === 1 ? '' : 's'}
                            </div>
                          </div>
                          <A href={`/trips/${group.tripId}`} class="btn btn-ghost btn-sm">
                            Open Trip →
                          </A>
                        </div>

                        <div class="gallery-grid">
                          <For each={group.photos}>
                            {(item, idx) => (
                              <button
                                type="button"
                                class="gallery-tile"
                                title={item.photo.caption || item.spotName || item.tripName}
                                onClick={() => openLightboxForList(group.photos, idx())}
                              >
                                <img
                                  src={getPhotoUrl(item.photo, loaded().fileToken, '300x300')}
                                  alt={item.photo.caption || item.spotName || item.tripName}
                                  loading="lazy"
                                  class="gallery-tile-img"
                                />
                                <Show when={item.spotName || item.destinationName}>
                                  <span class="gallery-tile-label">
                                    {item.spotName ?? item.destinationName}
                                  </span>
                                </Show>
                              </button>
                            )}
                          </For>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Match>

              <Match when={activeView() === 'dates'}>
                <div class="tab-panel">
                  <For each={monthGroups()}>
                    {(group) => (
                      <div class="card detail-panel">
                        <div class="toolbar" style={{ 'margin-bottom': '10px' }}>
                          <div>
                            <h2 class="card-title">{group.label}</h2>
                            <div class="list-row-sub">
                              {group.photos.length} photo{group.photos.length === 1 ? '' : 's'}
                            </div>
                          </div>
                        </div>

                        <div class="gallery-grid">
                          <For each={group.photos}>
                            {(item, idx) => (
                              <button
                                type="button"
                                class="gallery-tile"
                                title={item.photo.caption || item.spotName || item.tripName}
                                onClick={() => openLightboxForList(group.photos, idx())}
                              >
                                <img
                                  src={getPhotoUrl(item.photo, loaded().fileToken, '300x300')}
                                  alt={item.photo.caption || item.spotName || item.tripName}
                                  loading="lazy"
                                  class="gallery-tile-img"
                                />
                                <span class="gallery-tile-label">
                                  {item.spotName ?? item.destinationName ?? item.tripName}
                                </span>
                              </button>
                            )}
                          </For>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Match>

              <Match when={activeView() === 'map'}>
                <PhotoMap
                  locations={mapProjection().locations}
                  mappedPhotoCount={mapProjection().mappedPhotoCount}
                  unmappedPhotoCount={mapProjection().unmappedPhotoCount}
                  fileToken={loaded().fileToken}
                  onOpenLocationPhotos={handleOpenLocationPhotos}
                  onNavigate={(href) => navigate(href)}
                />
              </Match>
            </Switch>

            <GalleryLightbox
              photos={lightboxPhotos()}
              activeIndex={lightboxIndex()}
              fileToken={loaded().fileToken}
              onIndexChange={setLightboxIndex}
              onChanged={handlePhotoChanged}
            />
          </Show>
        )}
      </Show>
    </section>
  );
}
