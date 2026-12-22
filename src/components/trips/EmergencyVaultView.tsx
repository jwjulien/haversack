import { confirmDialog } from '@/lib/confirm-dialog';
import {
  Check,
  Copy,
  ExternalLink,
  HeartPulse,
  MapPin,
  PawPrint,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  User,
  X,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { resolveDocumentUrl } from '@/components/trips/DocumentQuickBadges';
import {
  buildTelHref,
  EMERGENCY_FACILITY_KINDS,
  EMERGENCY_FACILITY_LABELS,
  formatDistanceKm,
  resolveLodgingCoordinates,
  resolveTripEmergencyProfiles,
  sortFacilitiesByDistance,
  type Destination,
  type EmergencyFacility,
  type EmergencyFacilityKind,
  type EmergencyProfile,
  type Lodging,
  type TripDocument,
  type TripEmergencyAttachment,
  type Visit,
} from '@/engine';
import {
  createEmergencyFacility,
  deleteEmergencyFacility,
  discoverNearbyFacilitiesForLodging,
  setTripEmergencyProfileIncluded,
} from '@/lib/pb-emergency';
import type { TripRecord } from '@/lib/pb-trips';

export interface EmergencyVaultViewProps {
  trip: TripRecord;
  lodgings: Lodging[];
  visits?: Visit[];
  destinations?: Destination[];
  allHouseholdProfiles: EmergencyProfile[];
  attachments: TripEmergencyAttachment[];
  offlineResolvedProfiles?: EmergencyProfile[];
  facilities: EmergencyFacility[];
  insuranceDocuments: TripDocument[];
  fileToken: string;
  isOnline: boolean;
  canEditTrip: boolean;
  onRefresh: () => Promise<void>;
}

export function EmergencyVaultView(props: EmergencyVaultViewProps) {
  const [copiedKey, setCopiedKey] = createSignal<string | null>(null);
  const [showTravelersPicker, setShowTravelersPicker] = createSignal(false);
  const [showAddFacility, setShowAddFacility] = createSignal(false);
  const [fName, setFName] = createSignal('');
  const [fKind, setFKind] = createSignal<EmergencyFacilityKind>('hospital');
  const [fLodging, setFLodging] = createSignal('');
  const [fAddress, setFAddress] = createSignal('');
  const [fPhone, setFPhone] = createSignal('');
  const [fNotes, setFNotes] = createSignal('');

  const [busy, setBusy] = createSignal(false);
  const [refreshingNearby, setRefreshingNearby] = createSignal(false);
  const [nearbyNotice, setNearbyNotice] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  const attachedProfiles = createMemo(() => {
    if (!props.isOnline && props.offlineResolvedProfiles && props.offlineResolvedProfiles.length > 0) {
      return props.offlineResolvedProfiles;
    }
    return resolveTripEmergencyProfiles(
      props.allHouseholdProfiles,
      props.attachments,
      props.trip.members,
    );
  });

  const attachedProfileIds = createMemo(() => new Set(attachedProfiles().map((p) => p.id)));
  const hasPetAttached = createMemo(() => attachedProfiles().some((p) => p.kind === 'pet'));
  const sortedFacilities = createMemo(() => sortFacilitiesByDistance(props.facilities));
  const destinationsById = createMemo(
    () => new Map((props.destinations ?? []).map((d) => [d.id, d])),
  );

  const activeLodgingsWithCoords = createMemo(() =>
    props.lodgings
      .filter((l) => l.status !== 'cancelled')
      .map((lodging) => ({
        lodging,
        coords: resolveLodgingCoordinates(lodging, destinationsById()),
        facilities: sortedFacilities().filter((f) => f.lodging === lodging.id),
      })),
  );

  const unlinkedFacilities = createMemo(() => {
    const knownLodgingIds = new Set(activeLodgingsWithCoords().map((x) => x.lodging.id));
    return sortedFacilities().filter((f) => !f.lodging || !knownLodgingIds.has(f.lodging));
  });

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      // ignore
    }
  };

  const toggleProfileForTrip = async (profile: EmergencyProfile) => {
    if (!props.isOnline) return;
    setError(null);
    setBusy(true);
    try {
      const currentlyIncluded = attachedProfileIds().has(profile.id);
      await setTripEmergencyProfileIncluded(props.trip.id, profile.id, !currentlyIncluded);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update trip travelers.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddFacility = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await createEmergencyFacility({
        trip: props.trip.id,
        lodging: fLodging() || null,
        name: fName(),
        kind: fKind(),
        address: fAddress(),
        phone: fPhone(),
        latitude: null,
        longitude: null,
        distance_km: null,
        auto_discovered: false,
        notes: fNotes(),
      });
      setFName('');
      setFAddress('');
      setFPhone('');
      setFNotes('');
      setShowAddFacility(false);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add emergency facility.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFacility = async (f: EmergencyFacility) => {
    if (
      !(await confirmDialog({
        title: 'Remove Facility',
        message: `Remove "${f.name}"?`,
        confirmLabel: 'Remove',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteEmergencyFacility(f.id);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove facility.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshNearby = async (onlyLodgingId?: string) => {
    if (!props.isOnline) return;
    setError(null);
    setNearbyNotice(null);
    setRefreshingNearby(true);
    try {
      const targets: Array<{ id: string | null; label: string; latitude: number; longitude: number }> = [];
      for (const entry of activeLodgingsWithCoords()) {
        if (onlyLodgingId && entry.lodging.id !== onlyLodgingId) continue;
        if (entry.coords) {
          targets.push({
            id: entry.lodging.id,
            label: entry.lodging.name,
            latitude: entry.coords.latitude,
            longitude: entry.coords.longitude,
          });
        }
      }

      // Fall back to the trip's mapped Places (via Visits) if no Lodging has coordinates yet
      if (!onlyLodgingId && targets.length === 0) {
        const seenDestIds = new Set<string>();
        for (const visit of props.visits ?? []) {
          if (seenDestIds.has(visit.destination)) continue;
          seenDestIds.add(visit.destination);
          const dest = destinationsById().get(visit.destination);
          const lat = visit.latitude ?? dest?.latitude ?? null;
          const lng = visit.longitude ?? dest?.longitude ?? null;
          if (lat !== null && lng !== null) {
            targets.push({
              id: null,
              label: dest?.name ?? 'Place',
              latitude: lat,
              longitude: lng,
            });
          }
        }
      }

      if (targets.length === 0) {
        setNearbyNotice(
          'No mapped Lodging stays or Destinations with coordinates found on this trip yet.',
        );
        return;
      }

      let totalFound = 0;
      let lastWarning: string | undefined;
      for (const target of targets) {
        const res = await discoverNearbyFacilitiesForLodging(
          props.trip.id,
          target,
          hasPetAttached(),
        );
        totalFound += res.created.length;
        if (res.warning) lastWarning = res.warning;
      }

      const searchedSummary = targets
        .map((t) => `${t.label} (${t.latitude.toFixed(4)}, ${t.longitude.toFixed(4)})`)
        .join('; ');

      await props.onRefresh();
      if (totalFound > 0) {
        setNearbyNotice(
          `Found ${totalFound} nearby medical/vet ${totalFound === 1 ? 'facility' : 'facilities'} for ${searchedSummary}.`,
        );
      } else if (lastWarning) {
        setError(`${lastWarning} Searched: ${searchedSummary}.`);
      } else {
        setNearbyNotice(
          `No named hospitals or clinics found within 50 km of ${searchedSummary}. You can add one manually.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nearby medical lookup failed.');
    } finally {
      setRefreshingNearby(false);
    }
  };

  const mapsLinkFor = (f: EmergencyFacility) => {
    if (f.latitude !== null && f.longitude !== null) {
      return `https://www.google.com/maps/search/?api=1&query=${f.latitude},${f.longitude}`;
    }
    if (f.address) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${f.name} ${f.address}`)}`;
    }
    return null;
  };

  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '16px' }}>
      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      {/* 1. Traveler & Pet Emergency Cards */}
      <div class="card editor-card">
        <div class="row-between" style={{ 'flex-wrap': 'wrap', gap: '8px' }}>
          <h3 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <HeartPulse size={18} aria-hidden="true" />
            Traveler &amp; Pet Medical Cards
          </h3>
          <Show when={props.isOnline && props.allHouseholdProfiles.length > 0}>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => setShowTravelersPicker((v) => !v)}
            >
              {showTravelersPicker() ? 'Done' : 'Trip Travelers'}
            </button>
          </Show>
        </div>

        <Show when={showTravelersPicker() && props.isOnline}>
          <div class="chip-list">
            <For each={props.allHouseholdProfiles}>
              {(p) => {
                const active = () => attachedProfileIds().has(p.id);
                return (
                  <button
                    type="button"
                    class="chip"
                    classList={{ active: active() }}
                    disabled={busy()}
                    onClick={() => void toggleProfileForTrip(p)}
                  >
                    <Show when={active()}>
                      <Check size={13} aria-hidden="true" />
                    </Show>
                    <span>
                      {p.name}
                      {p.kind === 'pet' ? ' (Pet)' : ''}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </Show>

        <Show
          when={attachedProfiles().length > 0}
          fallback={
            <p class="muted" style={{ margin: '4px 0' }}>
              No emergency profiles attached to this trip yet. Add your household's profiles in{' '}
              <strong>Settings → Emergency &amp; Medical Profiles</strong>.
            </p>
          }
        >
          <div style={{ display: 'grid', gap: '12px' }}>
            <For each={attachedProfiles()}>
              {(p) => (
                <div class="emergency-card-compact">
                  <div class="row-between" style={{ 'margin-bottom': '6px' }}>
                    <div class="list-row-title-line">
                      <Show when={p.kind === 'pet'} fallback={<User size={16} />}>
                        <PawPrint size={16} />
                      </Show>
                      <strong>{p.name}</strong>
                      <Show when={p.blood_type}>
                        <span class="pill pill-warm">{p.blood_type}</span>
                      </Show>
                    </div>
                  </div>

                  <Show when={p.allergies}>
                    <div class="emergency-alert-box" style={{ 'margin-bottom': '8px' }}>
                      <strong>
                        <ShieldAlert size={13} style={{ 'margin-right': '4px' }} />
                        Allergies:
                      </strong>{' '}
                      {p.allergies}
                    </div>
                  </Show>

                  <div class="emergency-kv-list">
                    <Show when={p.medications}>
                      <div>
                        <span class="muted">Medications: </span>
                        <span>{p.medications}</span>
                      </div>
                    </Show>
                    <Show when={p.conditions}>
                      <div>
                        <span class="muted">Conditions: </span>
                        <span>{p.conditions}</span>
                      </div>
                    </Show>
                    <Show when={p.primary_provider}>
                      <div>
                        <span class="muted">{p.kind === 'pet' ? 'Primary Vet: ' : 'Doctor: '}</span>
                        <span>{p.primary_provider}</span>
                      </div>
                    </Show>
                    <Show when={p.emergency_clinic}>
                      <div>
                        <span class="muted">Emergency Clinic: </span>
                        <span>{p.emergency_clinic}</span>
                      </div>
                    </Show>
                    <Show when={p.pharmacy}>
                      <div>
                        <span class="muted">Pharmacy: </span>
                        <span>{p.pharmacy}</span>
                      </div>
                    </Show>
                    <Show when={p.insurance_provider || p.insurance_policy}>
                      <div style={{ display: 'flex', 'align-items': 'center', gap: '8px', 'flex-wrap': 'wrap' }}>
                        <span>
                          <span class="muted">
                            {p.kind === 'pet' ? 'Insurance / Microchip: ' : 'Insurance: '}
                          </span>
                          {p.insurance_provider}{' '}
                          <Show when={p.insurance_policy}>
                            <code>{p.insurance_policy}</code>
                          </Show>
                        </span>
                        <Show when={p.insurance_policy}>
                          <button
                            type="button"
                            class="btn btn-sm"
                            style={{ padding: '2px 8px', 'font-size': '0.75rem' }}
                            onClick={() => void copyText(`pol-${p.id}`, p.insurance_policy)}
                          >
                            <Show when={copiedKey() === `pol-${p.id}`} fallback={<Copy size={12} />}>
                              <Check size={12} />
                            </Show>
                            {copiedKey() === `pol-${p.id}` ? 'Copied' : 'Copy'}
                          </button>
                        </Show>
                        <Show when={buildTelHref(p.insurance_phone)}>
                          {(href) => (
                            <a href={href()} class="emergency-tel-link">
                              <Phone size={13} /> {p.insurance_phone}
                            </a>
                          )}
                        </Show>
                      </div>
                    </Show>
                  </div>

                  <Show when={p.emergency_contacts.length > 0}>
                    <div style={{ 'margin-top': '8px', display: 'flex', gap: '8px', 'flex-wrap': 'wrap' }}>
                      <For each={p.emergency_contacts}>
                        {(c) => (
                          <Show
                            when={buildTelHref(c.phone)}
                            fallback={
                              <span class="pill">
                                {c.name}
                                {c.relationship ? ` (${c.relationship})` : ''}: {c.phone}
                              </span>
                            }
                          >
                            {(href) => (
                              <a href={href()} class="btn btn-sm">
                                <Phone size={13} />
                                {c.name}
                                {c.relationship ? ` (${c.relationship})` : ''} · {c.phone}
                              </a>
                            )}
                          </Show>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>

      {/* 2. Nearby Medical & Emergency Facilities */}
      <div class="card editor-card">
        <div class="row-between" style={{ 'flex-wrap': 'wrap', gap: '8px' }}>
          <h3 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <MapPin size={18} aria-hidden="true" />
            Nearby Hospitals, Urgent Care &amp; Vets
          </h3>
          <Show when={props.isOnline && props.canEditTrip}>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                class="btn btn-sm"
                disabled={refreshingNearby()}
                onClick={() => void handleRefreshNearby()}
              >
                <RefreshCw size={14} />
                {refreshingNearby() ? 'Searching…' : 'Refresh Nearby'}
              </button>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => setShowAddFacility((v) => !v)}
              >
                <Show when={showAddFacility()} fallback={<Plus size={14} />}>
                  <X size={14} />
                </Show>
                {showAddFacility() ? 'Cancel' : 'Add Facility'}
              </button>
            </div>
          </Show>
        </div>

        <Show when={nearbyNotice()}>
          {(msg) => (
            <div class="callout-success" role="status">
              {msg()}
            </div>
          )}
        </Show>

        <Show when={showAddFacility() && props.canEditTrip}>
          <form
            onSubmit={handleAddFacility}
            style={{ display: 'flex', 'flex-direction': 'column', gap: '10px', padding: '10px 0' }}
          >
            <div class="editor-grid">
              <div class="field">
                <label for="ef-name">Facility Name</label>
                <input
                  id="ef-name"
                  type="text"
                  required
                  placeholder="e.g. McLaren Northern Michigan Hospital"
                  value={fName()}
                  onInput={(e) => setFName(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="ef-kind">Type</label>
                <select
                  id="ef-kind"
                  class="select-input"
                  value={fKind()}
                  onChange={(e) => setFKind(e.currentTarget.value as EmergencyFacilityKind)}
                >
                  <For each={EMERGENCY_FACILITY_KINDS}>
                    {(k) => <option value={k}>{EMERGENCY_FACILITY_LABELS[k]}</option>}
                  </For>
                </select>
              </div>
              <Show when={props.lodgings.length > 0}>
                <div class="field">
                  <label for="ef-lodging">Nearest Base (optional)</label>
                  <select
                    id="ef-lodging"
                    class="select-input"
                    value={fLodging()}
                    onChange={(e) => setFLodging(e.currentTarget.value)}
                  >
                    <option value="">General Trip</option>
                    <For each={props.lodgings}>
                      {(l) => <option value={l.id}>{l.name}</option>}
                    </For>
                  </select>
                </div>
              </Show>
            </div>
            <div class="editor-grid">
              <div class="field">
                <label for="ef-phone">Phone (optional)</label>
                <input
                  id="ef-phone"
                  type="tel"
                  placeholder="(231) 555-0100"
                  value={fPhone()}
                  onInput={(e) => setFPhone(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="ef-addr">Address (optional)</label>
                <input
                  id="ef-addr"
                  type="text"
                  placeholder="Street, City, State"
                  value={fAddress()}
                  onInput={(e) => setFAddress(e.currentTarget.value)}
                />
              </div>
            </div>
            <div class="field">
              <label for="ef-notes">Notes (optional)</label>
              <input
                id="ef-notes"
                type="text"
                placeholder="24/7 ER entrance, urgent care hours…"
                value={fNotes()}
                onInput={(e) => setFNotes(e.currentTarget.value)}
              />
            </div>
            <div>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {busy() ? 'Saving…' : 'Save Facility'}
              </button>
            </div>
          </form>
        </Show>

        <Show
          when={activeLodgingsWithCoords().length > 0 || unlinkedFacilities().length > 0}
          fallback={
            <p class="muted" style={{ margin: '4px 0' }}>
              No nearby medical facilities recorded yet. Add a mapped Lodging stay (or click{' '}
              <strong>Refresh Nearby</strong>) to auto-discover nearby hospitals and urgent care.
            </p>
          }
        >
          <div style={{ display: 'flex', 'flex-direction': 'column', gap: '14px' }}>
            <For each={activeLodgingsWithCoords()}>
              {(group) => (
                <div class="emergency-card-compact">
                  <div class="row-between" style={{ 'margin-bottom': '8px', 'flex-wrap': 'wrap', gap: '6px' }}>
                    <div>
                      <strong>{group.lodging.name}</strong>
                      <span class="muted" style={{ 'font-size': '0.82rem', 'margin-left': '8px' }}>
                        {group.lodging.check_in} → {group.lodging.check_out}
                      </span>
                      <div class="muted" style={{ 'font-size': '0.78rem' }}>
                        <Show
                          when={group.coords}
                          fallback={<span>No coordinates set (set on Lodging or Place)</span>}
                        >
                          {(c) => (
                            <span>
                              Searching near {c().latitude.toFixed(4)}, {c().longitude.toFixed(4)}{' '}
                              (from {c().source})
                            </span>
                          )}
                        </Show>
                      </div>
                    </div>
                    <Show when={props.isOnline && props.canEditTrip && group.coords}>
                      <button
                        type="button"
                        class="btn btn-sm"
                        disabled={refreshingNearby()}
                        onClick={() => void handleRefreshNearby(group.lodging.id)}
                      >
                        <RefreshCw size={13} />
                        Refresh Base
                      </button>
                    </Show>
                  </div>

                  <Show
                    when={group.facilities.length > 0}
                    fallback={
                      <p class="muted" style={{ margin: '2px 0 0', 'font-size': '0.85rem' }}>
                        No facilities linked to this base yet.
                      </p>
                    }
                  >
                    <div class="list-stack">
                      <For each={group.facilities}>
                        {(f) => {
                          const dist = () => formatDistanceKm(f.distance_km);
                          const mapsHref = () => mapsLinkFor(f);
                          return (
                            <div class="list-row" style={{ 'align-items': 'flex-start' }}>
                              <div class="list-row-main">
                                <div class="list-row-title-line">
                                  <span class="list-row-title">{f.name}</span>
                                  <span class="pill">{EMERGENCY_FACILITY_LABELS[f.kind]}</span>
                                  <Show when={dist()}>
                                    {(d) => <span class="pill pill-warm">{d()}</span>}
                                  </Show>
                                </div>
                                <Show when={f.address}>
                                  <div class="list-row-sub">{f.address}</div>
                                </Show>
                                <Show when={f.notes}>
                                  <div class="list-row-sub">{f.notes}</div>
                                </Show>
                                <div style={{ display: 'flex', gap: '8px', 'margin-top': '6px', 'flex-wrap': 'wrap' }}>
                                  <Show when={buildTelHref(f.phone)}>
                                    {(href) => (
                                      <a href={href()} class="btn btn-sm">
                                        <Phone size={13} />
                                        {f.phone}
                                      </a>
                                    )}
                                  </Show>
                                  <Show when={f.address}>
                                    <button
                                      type="button"
                                      class="btn btn-sm"
                                      onClick={() => void copyText(`addr-${f.id}`, f.address)}
                                    >
                                      <Show when={copiedKey() === `addr-${f.id}`} fallback={<Copy size={13} />}>
                                        <Check size={13} />
                                      </Show>
                                      {copiedKey() === `addr-${f.id}` ? 'Copied' : 'Copy Address'}
                                    </button>
                                  </Show>
                                  <Show when={mapsHref()}>
                                    {(href) => (
                                      <a href={href()} target="_blank" rel="noreferrer" class="btn btn-sm">
                                        <ExternalLink size={13} />
                                        Maps
                                      </a>
                                    )}
                                  </Show>
                                </div>
                              </div>
                              <Show when={props.isOnline && props.canEditTrip}>
                                <button
                                  type="button"
                                  class="icon-btn"
                                  aria-label={`Remove ${f.name}`}
                                  onClick={() => void handleDeleteFacility(f)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              )}
            </For>

            <Show when={unlinkedFacilities().length > 0}>
              <div class="emergency-card-compact">
                <strong style={{ display: 'block', 'margin-bottom': '8px' }}>
                  General Trip Facilities
                </strong>
                <div class="list-stack">
                  <For each={unlinkedFacilities()}>
                    {(f) => {
                      const dist = () => formatDistanceKm(f.distance_km);
                      const mapsHref = () => mapsLinkFor(f);
                      return (
                        <div class="list-row" style={{ 'align-items': 'flex-start' }}>
                          <div class="list-row-main">
                            <div class="list-row-title-line">
                              <span class="list-row-title">{f.name}</span>
                              <span class="pill">{EMERGENCY_FACILITY_LABELS[f.kind]}</span>
                              <Show when={dist()}>
                                {(d) => <span class="pill pill-warm">{d()}</span>}
                              </Show>
                            </div>
                            <Show when={f.address}>
                              <div class="list-row-sub">{f.address}</div>
                            </Show>
                            <Show when={f.notes}>
                              <div class="list-row-sub">{f.notes}</div>
                            </Show>
                            <div style={{ display: 'flex', gap: '8px', 'margin-top': '6px', 'flex-wrap': 'wrap' }}>
                              <Show when={buildTelHref(f.phone)}>
                                {(href) => (
                                  <a href={href()} class="btn btn-sm">
                                    <Phone size={13} />
                                    {f.phone}
                                  </a>
                                )}
                              </Show>
                              <Show when={f.address}>
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  onClick={() => void copyText(`addr-${f.id}`, f.address)}
                                >
                                  <Show when={copiedKey() === `addr-${f.id}`} fallback={<Copy size={13} />}>
                                    <Check size={13} />
                                  </Show>
                                  {copiedKey() === `addr-${f.id}` ? 'Copied' : 'Copy Address'}
                                </button>
                              </Show>
                              <Show when={mapsHref()}>
                                {(href) => (
                                  <a href={href()} target="_blank" rel="noreferrer" class="btn btn-sm">
                                    <ExternalLink size={13} />
                                    Maps
                                  </a>
                                )}
                              </Show>
                            </div>
                          </div>
                          <Show when={props.isOnline && props.canEditTrip}>
                            <button
                              type="button"
                              class="icon-btn"
                              aria-label={`Remove ${f.name}`}
                              onClick={() => void handleDeleteFacility(f)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </Show>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </div>
            </Show>
          </div>
        </Show>
      </div>

      {/* 3. Linked Insurance Trip Documents */}
      <Show when={props.insuranceDocuments.length > 0}>
        <div class="card editor-card">
          <h3 class="card-title" style={{ margin: 0 }}>
            Insurance Documents
          </h3>
          <div class="list-stack">
            <For each={props.insuranceDocuments}>
              {(doc) => (
                <div class="row-between" style={{ padding: '6px 0' }}>
                  <div>
                    <strong>{doc.title}</strong>
                    <Show when={doc.confirmation_code}>
                      <span class="muted"> · {doc.confirmation_code}</span>
                    </Show>
                  </div>
                  <Show when={doc.file}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => {
                        void resolveDocumentUrl(doc, props.fileToken).then((url) => {
                          if (url) window.open(url, '_blank', 'noopener,noreferrer');
                        });
                      }}
                    >
                      <ExternalLink size={13} />
                      Open File
                    </button>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}
