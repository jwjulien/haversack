import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Info,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import {
  generateTripEntries,
  INTAKE_DOCUMENT_TYPE_LABELS,
  rankTripsForExtraction,
  reconcileDocumentIntake,
  type Destination,
  type ExtractedDocumentPayload,
  type GenerationCatalog,
  type IntakeDocumentTypeHint,
  type Lodging,
  type RankedTripMatch,
  type Spot,
  type Transit,
  type TripDocument,
} from '@/engine';
import {
  extractTravelDocumentWithAi,
  prepareFileForIntake,
  type PreparedIntakeMedia,
} from '@/lib/document-intake';
import { fetchCatalogData } from '@/lib/pb-catalog';
import { createChangeSetRecord, type ChangeSetRecord } from '@/lib/pb-change-sets';
import { createTripDocument, listTripDocuments } from '@/lib/pb-documents';
import { listLodgings, listTransits } from '@/lib/pb-logistics';
import { listDestinations, listSpots } from '@/lib/pb-places';
import { createTripWithEntries, listTrips, type TripRecord } from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

const DOC_TYPE_HINTS: readonly IntakeDocumentTypeHint[] = [
  'auto',
  'lodging',
  'flight',
  'rental_car',
  'transit',
  'ticket',
  'other',
];

export interface DocumentIntakeModalProps {
  open: boolean;
  /** When opened from inside a Trip, pre-selects and locks to that Trip. */
  fixedTrip?: TripRecord | null;
  /** Optional default document type hint (e.g. 'lodging' when opened from Lodging tab). */
  defaultTypeHint?: IntakeDocumentTypeHint;
  /** Existing trip data when opened inside a Trip (avoids redundant fetches). */
  existingLodgings?: Lodging[];
  existingTransits?: Transit[];
  existingDocuments?: TripDocument[];
  spots?: Spot[];
  onClose: () => void;
  /** Called once a proposed Change Set is created so the parent can open ChangeSetReviewDrawer. */
  onChangeSetCreated: (changeSet: ChangeSetRecord, catalog: GenerationCatalog) => void;
  /** Called if the user attaches a file without creating a Change Set (no-op case). */
  onDocumentAttachedOnly?: () => void | Promise<void>;
}

export function DocumentIntakeModal(props: DocumentIntakeModalProps) {
  const [inputMode, setInputMode] = createSignal<'file' | 'text'>('file');
  const [file, setFile] = createSignal<File | null>(null);
  const [pastedText, setPastedText] = createSignal('');
  const [typeHint, setTypeHint] = createSignal<IntakeDocumentTypeHint>(
    props.defaultTypeHint ?? 'auto',
  );
  const [parsing, setParsing] = createSignal(false);
  const [creating, setCreating] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [infoNotice, setInfoNotice] = createSignal<string | null>(null);

  // Parsed state
  const [preparedMedia, setPreparedMedia] = createSignal<PreparedIntakeMedia | null>(null);
  const [extracted, setExtracted] = createSignal<ExtractedDocumentPayload | null>(null);
  const [rankedTrips, setRankedTrips] = createSignal<RankedTripMatch[]>([]);
  const [selectedTripId, setSelectedTripId] = createSignal<string>(props.fixedTrip?.id ?? '');
  const [createNewTrip, setCreateNewTrip] = createSignal(false);
  const [newTripName, setNewTripName] = createSignal('');
  const [newTripStart, setNewTripStart] = createSignal('');
  const [newTripEnd, setNewTripEnd] = createSignal('');

  // Target trip context loaded for reconciliation
  const [targetLodgings, setTargetLodgings] = createSignal<Lodging[]>([]);
  const [targetTransits, setTargetTransits] = createSignal<Transit[]>([]);
  const [targetDocs, setTargetDocs] = createSignal<TripDocument[]>([]);
  const [allSpots, setAllSpots] = createSignal<Spot[]>([]);
  const [targetDestIds, setTargetDestIds] = createSignal<string[]>([]);
  const [loadingTarget, setLoadingTarget] = createSignal(false);
  const [dragOver, setDragOver] = createSignal(false);

  const resetState = () => {
    setFile(null);
    setPastedText('');
    setTypeHint(props.defaultTypeHint ?? 'auto');
    setError(null);
    setInfoNotice(null);
    setPreparedMedia(null);
    setExtracted(null);
    setRankedTrips([]);
    setSelectedTripId(props.fixedTrip?.id ?? '');
    setCreateNewTrip(false);
    setNewTripName('');
    setNewTripStart('');
    setNewTripEnd('');
  };

  const handleClose = () => {
    resetState();
    props.onClose();
  };

  const loadTargetTripContext = async (tripId: string, destinations?: string[]) => {
    if (!tripId) return;
    if (props.fixedTrip && props.fixedTrip.id === tripId) {
      setTargetLodgings(props.existingLodgings ?? []);
      setTargetTransits(props.existingTransits ?? []);
      setTargetDocs(props.existingDocuments ?? []);
      setAllSpots(props.spots ?? []);
      setTargetDestIds(props.fixedTrip.destinations ?? []);
      return;
    }
    setLoadingTarget(true);
    try {
      const [lodgings, transits, docs, spots] = await Promise.all([
        listLodgings(tripId),
        listTransits(tripId),
        listTripDocuments(tripId),
        allSpots().length > 0 ? Promise.resolve(allSpots()) : listSpots(),
      ]);
      setTargetLodgings(lodgings);
      setTargetTransits(transits);
      setTargetDocs(docs);
      setAllSpots(spots);
      setTargetDestIds(destinations ?? []);
    } finally {
      setLoadingTarget(false);
    }
  };

  const handleSelectTrip = async (tripId: string) => {
    if (tripId === '__new__') {
      setCreateNewTrip(true);
      setSelectedTripId('');
      setTargetLodgings([]);
      setTargetTransits([]);
      setTargetDocs([]);
      return;
    }
    setCreateNewTrip(false);
    setSelectedTripId(tripId);
    const matched = rankedTrips().find((r) => r.trip.id === tripId);
    await loadTargetTripContext(tripId, matched?.trip.destinations ?? []);
  };

  const previewReconciliation = createMemo(() => {
    const ext = extracted();
    if (!ext) return null;
    const tripId = createNewTrip() ? '$new_trip' : selectedTripId();
    if (!tripId) return null;
    return reconcileDocumentIntake({
      tripId,
      extracted: ext,
      existingLodgings: createNewTrip() ? [] : targetLodgings(),
      existingTransits: createNewTrip() ? [] : targetTransits(),
      existingDocuments: createNewTrip() ? [] : targetDocs(),
      spots: allSpots(),
      tripDestinationIds: targetDestIds(),
      documentId: null,
      fileHash: preparedMedia()?.fileHash ?? null,
    });
  });

  const dateOutOfRangeWarning = createMemo(() => {
    const ext = extracted();
    const trip = props.fixedTrip;
    if (!ext || !trip || !trip.start || !trip.end) return null;
    const dates: string[] = [];
    for (const l of ext.lodgings) {
      dates.push(l.check_in, l.check_out);
    }
    for (const t of ext.transits) {
      if (t.departure_date) dates.push(t.departure_date);
      if (t.arrival_date) dates.push(t.arrival_date);
    }
    if (dates.length === 0) return null;
    dates.sort();
    const minD = dates[0];
    const maxD = dates[dates.length - 1];
    if (maxD < trip.start || minD > trip.end) {
      return `Extracted dates (${minD} → ${maxD}) fall outside "${trip.name}" (${trip.start} → ${trip.end}).`;
    }
    return null;
  });

  const handleParse = async (overrideHint?: IntakeDocumentTypeHint) => {
    const hint = overrideHint ?? typeHint();
    setError(null);
    setInfoNotice(null);
    setParsing(true);

    try {
      let media = preparedMedia();
      if (inputMode() === 'file') {
        const selectedFile = file();
        if (!selectedFile) {
          throw new Error('Choose a PDF or image file first.');
        }
        if (!media) {
          media = await prepareFileForIntake(selectedFile);
          setPreparedMedia(media);
        }

        // Fast-path duplicate check when inside a fixed Trip
        if (props.fixedTrip && props.existingDocuments) {
          const dupDoc = props.existingDocuments.find(
            (d) => d.file_hash && d.file_hash.toLowerCase() === media!.fileHash.toLowerCase(),
          );
          if (dupDoc) {
            setInfoNotice(
              `This exact file is already attached to "${props.fixedTrip.name}" as "${dupDoc.title}". Parsing anyway to check for any missing details…`,
            );
          }
        }
      } else {
        if (!pastedText().trim()) {
          throw new Error('Paste your confirmation email or itinerary text first.');
        }
        media = null;
        setPreparedMedia(null);
      }

      const fallbackTitle =
        inputMode() === 'file' && file()
          ? file()!.name.replace(/\.[^.]+$/, '')
          : 'Travel Confirmation';

      const parsed = await extractTravelDocumentWithAi({
        media,
        text: inputMode() === 'text' ? pastedText() : null,
        documentTypeHint: hint,
        fallbackTitle,
      });
      setExtracted(parsed);

      // Compute suggested new-trip defaults if needed
      const allDates = [
        ...parsed.lodgings.flatMap((l) => [l.check_in, l.check_out]),
        ...parsed.transits.flatMap((t) =>
          [t.departure_date, t.arrival_date].filter((d): d is string => Boolean(d)),
        ),
      ].sort();
      if (allDates.length > 0) {
        setNewTripStart(allDates[0]);
        setNewTripEnd(allDates[allDates.length - 1]);
      }
      setNewTripName(parsed.document.title.replace(/\s*Confirmation$/i, '').trim() || 'New Trip');

      if (props.fixedTrip) {
        setSelectedTripId(props.fixedTrip.id);
        await loadTargetTripContext(props.fixedTrip.id, props.fixedTrip.destinations);
      } else {
        const [trips, destinations, spots] = await Promise.all([
          listTrips(),
          listDestinations().catch(() => [] as Destination[]),
          listSpots().catch(() => [] as Spot[]),
        ]);
        setAllSpots(spots);
        const ranked = rankTripsForExtraction(parsed, trips, destinations);
        setRankedTrips(ranked);
        if (ranked.length > 0 && ranked[0].score >= 25) {
          setCreateNewTrip(false);
          setSelectedTripId(ranked[0].trip.id);
          await loadTargetTripContext(ranked[0].trip.id, ranked[0].trip.destinations);
        } else if (ranked.length > 0) {
          setCreateNewTrip(false);
          setSelectedTripId(ranked[0].trip.id);
          await loadTargetTripContext(ranked[0].trip.id, ranked[0].trip.destinations);
        } else {
          setCreateNewTrip(true);
          setSelectedTripId('');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse document.');
    } finally {
      setParsing(false);
    }
  };

  const handleAttachFileOnly = async () => {
    const ext = extracted();
    const media = preparedMedia();
    const tripId = selectedTripId();
    if (!ext || !media || !tripId) return;

    setCreating(true);
    setError(null);
    try {
      const recon = previewReconciliation();
      await createTripDocument(
        {
          trip: tripId,
          title: ext.document.title,
          category: ext.document.category,
          confirmation_code: ext.document.confirmation_code,
          file_hash: media.fileHash,
          notes: ext.document.notes,
          lodgings: recon?.linkedLodgingRefs.filter((id) => !id.startsWith('$')) ?? [],
          transits: recon?.linkedTransitRefs.filter((id) => !id.startsWith('$')) ?? [],
        },
        media.preparedFile,
      );
      await props.onDocumentAttachedOnly?.();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to attach document.');
    } finally {
      setCreating(false);
    }
  };

  const handleProposeChangeSet = async () => {
    const ext = extracted();
    if (!ext) return;

    setCreating(true);
    setError(null);
    try {
      const catalogData = await fetchCatalogData();
      let tripId = selectedTripId();

      if (createNewTrip()) {
        const trimmedName = newTripName().trim();
        if (!trimmedName) {
          throw new Error('Enter a name for the new Trip.');
        }
        const me = currentUser()?.id;
        const members = me ? [me] : [];
        const generated = generateTripEntries(
          {
            name: trimmedName,
            start: newTripStart() || null,
            end: newTripEnd() || null,
            members,
            answers: {},
          },
          catalogData.snapshot,
        );
        const createdTrip = await createTripWithEntries(
          {
            name: trimmedName,
            start: newTripStart() || null,
            end: newTripEnd() || null,
            destinations: [],
            members,
            answers: {},
            setup: generated.setupId ?? null,
            status: 'planning',
          },
          generated.entries,
        );
        tripId = createdTrip.id;
      }

      if (!tripId) {
        throw new Error('Select a Trip to attach this confirmation to.');
      }

      // Upload the file to trip_documents if provided and not already uploaded
      const media = preparedMedia();
      let documentId: string | null = null;
      const reconPreview = previewReconciliation();
      if (reconPreview?.duplicateFileDocument) {
        documentId = reconPreview.duplicateFileDocument.id;
      } else if (media) {
        const uploaded = await createTripDocument(
          {
            trip: tripId,
            title: ext.document.title,
            category: ext.document.category,
            confirmation_code: ext.document.confirmation_code,
            file_hash: media.fileHash,
            notes: ext.document.notes,
          },
          media.preparedFile,
        );
        documentId = uploaded.id;
      }

      const finalRecon = reconcileDocumentIntake({
        tripId,
        extracted: ext,
        existingLodgings: createNewTrip() ? [] : targetLodgings(),
        existingTransits: createNewTrip() ? [] : targetTransits(),
        existingDocuments: createNewTrip() ? [] : targetDocs(),
        spots: allSpots(),
        tripDestinationIds: targetDestIds(),
        documentId,
        fileHash: media?.fileHash ?? null,
      });

      if (finalRecon.isNoOp) {
        setInfoNotice('No new information found—your trip already has all details from this document.');
        return;
      }

      const cs = await createChangeSetRecord({
        title: finalRecon.suggestedTitle,
        source: 'document_intake',
        commands: finalRecon.commands,
        status: 'proposed',
      });

      resetState();
      props.onClose();
      props.onChangeSetCreated(cs, catalogData.snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create Change Set.');
    } finally {
      setCreating(false);
    }
  };

  const handleFileChange = (incoming: File | null) => {
    setFile(incoming);
    setPreparedMedia(null);
    setExtracted(null);
    setError(null);
    setInfoNotice(null);
  };

  return (
    <Show when={props.open}>
      <div
        class="cs-drawer-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Import Travel Document with AI"
        onClick={(e) => {
          if (e.target === e.currentTarget && !parsing() && !creating()) handleClose();
        }}
      >
        <div class="intake-modal-panel">
          <div class="cs-drawer-topbar">
            <div class="intake-modal-title">
              <Sparkles size={18} aria-hidden="true" />
              <strong>Import Travel Document (AI)</strong>
            </div>
            <button
              type="button"
              class="btn btn-sm"
              aria-label="Close import modal"
              disabled={parsing() || creating()}
              onClick={handleClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div class="intake-modal-body">
            <p class="intake-intro-text">
              Upload a confirmation PDF or screenshot—or paste confirmation email text. Haversack
              will extract Lodging and Transit details into a reviewable Change Set without
              modifying your trip until you approve.
            </p>

            <div class="intake-mode-tabs" role="tablist" aria-label="Document input mode">
              <button
                type="button"
                role="tab"
                class="intake-mode-tab"
                classList={{ active: inputMode() === 'file' }}
                aria-selected={inputMode() === 'file'}
                onClick={() => {
                  setInputMode('file');
                  setExtracted(null);
                }}
              >
                PDF / Image
              </button>
              <button
                type="button"
                role="tab"
                class="intake-mode-tab"
                classList={{ active: inputMode() === 'text' }}
                aria-selected={inputMode() === 'text'}
                onClick={() => {
                  setInputMode('text');
                  setExtracted(null);
                }}
              >
                Paste Email Text
              </button>
            </div>

            <Show when={inputMode() === 'file'}>
              <label
                class="intake-dropzone"
                classList={{ 'is-dragover': dragOver() }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const dropped = e.dataTransfer?.files?.[0] ?? null;
                  if (dropped) handleFileChange(dropped);
                }}
              >
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileChange(e.currentTarget.files?.[0] ?? null)}
                />
                <FileUp size={22} aria-hidden="true" />
                <Show
                  when={file()}
                  fallback={
                    <span>
                      Drop a PDF or screenshot here, or <strong>browse files</strong> (max 10 MB)
                    </span>
                  }
                >
                  {(f) => (
                    <span>
                      <strong>{f().name}</strong> ({(f().size / 1024).toFixed(0)} KB) — click to
                      replace
                    </span>
                  )}
                </Show>
              </label>
            </Show>

            <Show when={inputMode() === 'text'}>
              <label class="field">
                <span class="field-label">Confirmation Email or Itinerary Text</span>
                <textarea
                  class="input"
                  rows={6}
                  placeholder="Paste the reservation confirmation text here…"
                  value={pastedText()}
                  onInput={(e) => {
                    setPastedText(e.currentTarget.value);
                    setExtracted(null);
                  }}
                />
              </label>
            </Show>

            <div class="intake-controls-row">
              <div class="field" style={{ flex: 1 }}>
                <label for="intake-doc-type">Document Type</label>
                <select
                  id="intake-doc-type"
                  class="select-input"
                  value={typeHint()}
                  disabled={parsing()}
                  onChange={(e) => setTypeHint(e.currentTarget.value as IntakeDocumentTypeHint)}
                >
                  <For each={DOC_TYPE_HINTS}>
                    {(h) => <option value={h}>{INTAKE_DOCUMENT_TYPE_LABELS[h]}</option>}
                  </For>
                </select>
              </div>

              <button
                type="button"
                class="btn btn-primary"
                style={{ 'align-self': 'flex-end' }}
                disabled={
                  parsing() ||
                  creating() ||
                  (inputMode() === 'file' ? !file() : !pastedText().trim())
                }
                onClick={() => void handleParse()}
              >
                <Show when={parsing()} fallback={<Sparkles size={15} aria-hidden="true" />}>
                  <RefreshCw size={15} class="spin" aria-hidden="true" />
                </Show>
                {parsing() ? 'Parsing…' : extracted() ? 'Re-parse' : 'Parse with AI'}
              </button>
            </div>

            <Show when={error()}>
              {(msg) => (
                <div class="error-banner" role="alert">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>{msg()}</span>
                </div>
              )}
            </Show>

            <Show when={infoNotice()}>
              {(msg) => (
                <div class="info-banner" role="status">
                  <Info size={15} aria-hidden="true" />
                  <span>{msg()}</span>
                </div>
              )}
            </Show>

            <Show when={extracted()}>
              {(ext) => (
                <div class="intake-summary-card">
                  <div class="intake-summary-header">
                    <strong>{ext().document.title}</strong>
                    <div class="intake-summary-pills">
                      <span class="pill">
                        {INTAKE_DOCUMENT_TYPE_LABELS[ext().detected_type] ?? ext().detected_type}
                      </span>
                      <span class="pill">Confidence: {ext().confidence}</span>
                    </div>
                  </div>

                  <Show when={ext().confidence === 'low'}>
                    <p class="field-hint">
                      Auto-detection confidence is low—pick a specific Document Type above and click{' '}
                      <strong>Re-parse</strong> if the extracted items look off.
                    </p>
                  </Show>

                  <p class="intake-counts">
                    Found{' '}
                    <strong>
                      {ext().lodgings.length} lodging{ext().lodgings.length === 1 ? '' : 's'}
                    </strong>{' '}
                    and{' '}
                    <strong>
                      {ext().transits.length} transit leg{ext().transits.length === 1 ? '' : 's'}
                    </strong>
                    <Show when={ext().document.confirmation_code}>
                      {' · '}Confirmation: <code>{ext().document.confirmation_code}</code>
                    </Show>
                  </p>

                  <Show when={dateOutOfRangeWarning()}>
                    {(warn) => (
                      <div class="error-banner" role="alert">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>{warn()}</span>
                      </div>
                    )}
                  </Show>

                  {/* Global mode: Trip selector */}
                  <Show when={!props.fixedTrip}>
                    <div class="intake-trip-picker">
                      <div class="field">
                        <label for="intake-target-trip">Target Trip</label>
                        <select
                          id="intake-target-trip"
                          class="select-input"
                          value={createNewTrip() ? '__new__' : selectedTripId()}
                          onChange={(e) => void handleSelectTrip(e.currentTarget.value)}
                        >
                          <For each={rankedTrips()}>
                            {(r) => (
                              <option value={r.trip.id}>
                                {r.trip.name}
                                {r.trip.start && r.trip.end
                                  ? ` (${r.trip.start} → ${r.trip.end})`
                                  : ''}
                                {r.reasons.length > 0 ? ` — ${r.reasons[0]}` : ''}
                              </option>
                            )}
                          </For>
                          <option value="__new__">+ Create a new Trip…</option>
                        </select>
                      </div>

                      <Show when={createNewTrip()}>
                        <div class="cs-rich-grid" style={{ 'margin-top': '0.5rem' }}>
                          <label class="cs-field cs-field-wide">
                            <span class="cs-field-label">New Trip Name</span>
                            <input
                              class="input"
                              type="text"
                              value={newTripName()}
                              onInput={(e) => setNewTripName(e.currentTarget.value)}
                            />
                          </label>
                          <label class="cs-field">
                            <span class="cs-field-label">Start Date</span>
                            <input
                              class="input"
                              type="date"
                              value={newTripStart()}
                              onInput={(e) => setNewTripStart(e.currentTarget.value)}
                            />
                          </label>
                          <label class="cs-field">
                            <span class="cs-field-label">End Date</span>
                            <input
                              class="input"
                              type="date"
                              value={newTripEnd()}
                              onInput={(e) => setNewTripEnd(e.currentTarget.value)}
                            />
                          </label>
                        </div>
                      </Show>
                    </div>
                  </Show>

                  <Show when={loadingTarget()}>
                    <p class="field-hint">Checking existing trip stays and transit legs…</p>
                  </Show>

                  <Show when={!loadingTarget() && previewReconciliation()}>
                    {(recon) => (
                      <Show
                        when={!recon().isNoOp}
                        fallback={
                          <div class="info-banner" role="status">
                            <CheckCircle2 size={16} aria-hidden="true" />
                            <div>
                              <strong>No new information found.</strong> Every extracted detail is
                              already on this trip.
                              <Show when={preparedMedia() && !recon().duplicateFileDocument}>
                                <div style={{ 'margin-top': '0.5rem' }}>
                                  <button
                                    type="button"
                                    class="btn btn-sm"
                                    disabled={creating()}
                                    onClick={() => void handleAttachFileOnly()}
                                  >
                                    <Upload size={13} aria-hidden="true" />
                                    {creating()
                                      ? 'Attaching…'
                                      : 'Attach PDF/Image to Trip Documents Anyway'}
                                  </button>
                                </div>
                              </Show>
                            </div>
                          </div>
                        }
                      >
                        <div class="intake-reconcile-summary">
                          <span>
                            Ready to propose:{' '}
                            <Show when={recon().createdCount > 0}>
                              <strong>{recon().createdCount} new</strong>
                            </Show>
                            <Show when={recon().createdCount > 0 && recon().updatedCount > 0}>
                              {' · '}
                            </Show>
                            <Show when={recon().updatedCount > 0}>
                              <strong>{recon().updatedCount} updated</strong>
                            </Show>
                            <Show when={recon().unchangedCount > 0}>
                              {' · '}
                              {recon().unchangedCount} already up to date
                            </Show>
                            <Show when={recon().conflictCount > 0}>
                              {' · '}
                              <span class="pill cs-badge-conflict">
                                {recon().conflictCount} conflict
                                {recon().conflictCount === 1 ? '' : 's'} to review
                              </span>
                            </Show>
                          </span>
                        </div>

                        <div class="form-actions" style={{ 'margin-top': '0.75rem' }}>
                          <button
                            type="button"
                            class="btn"
                            disabled={creating()}
                            onClick={handleClose}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            class="btn btn-primary"
                            disabled={creating()}
                            onClick={() => void handleProposeChangeSet()}
                          >
                            <Sparkles size={15} aria-hidden="true" />
                            {creating() ? 'Preparing Change Set…' : 'Review Proposed Change Set'}
                          </button>
                        </div>
                      </Show>
                    )}
                  </Show>
                </div>
              )}
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
}
