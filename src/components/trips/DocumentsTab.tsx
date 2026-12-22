import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { resolveDocumentUrl } from '@/components/trips/DocumentQuickBadges';
import { EmergencyVaultView } from '@/components/trips/EmergencyVaultView';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  filterTripDocuments,
  groupTripDocumentsByCategory,
  isPdfDocumentFile,
  type EmergencyFacility,
  type EmergencyProfile,
  type Destination,
  type Lodging,
  type Transit,
  type TripDocument,
  type TripDocumentCategory,
  type TripEmergencyAttachment,
  type Visit,
} from '@/engine';
import { confirmDialog } from '@/lib/confirm-dialog';
import { focusField } from '@/lib/focus';
import {
  createTripDocument,
  deleteTripDocument,
  updateTripDocument,
} from '@/lib/pb-documents';
import type { TripRecord } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface DocumentsTabProps {
  trip: TripRecord;
  documents: TripDocument[];
  lodgings: Lodging[];
  transits: Transit[];
  visits: Visit[];
  destinations: Destination[];
  fileToken: string;
  isOnline: boolean;
  canEditTrip?: boolean;
  allEmergencyProfiles?: EmergencyProfile[];
  emergencyAttachments?: TripEmergencyAttachment[];
  offlineEmergencyProfiles?: EmergencyProfile[];
  emergencyFacilities?: EmergencyFacility[];
  onOpenAiImport?: () => void;
  onRefresh: () => Promise<void>;
}

export function DocumentsTab(props: DocumentsTabProps) {
  const [search, setSearch] = createSignal('');
  const [categoryFilter, setCategoryFilter] = createSignal<TripDocumentCategory | 'all'>('all');

  const [editingId, setEditingId] = createSignal<string | 'new' | null>(null);
  const [title, setTitle] = createSignal('');
  const [category, setCategory] = createSignal<TripDocumentCategory>('boarding_pass');
  const [confirmationCode, setConfirmationCode] = createSignal('');
  const [linkRef, setLinkRef] = createSignal('');
  const [notes, setNotes] = createSignal('');
  const [selectedFile, setSelectedFile] = createSignal<File | null>(null);
  const [existingFileName, setExistingFileName] = createSignal<string | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = createSignal(false);
  let titleInput: HTMLInputElement | undefined;

  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [copiedId, setCopiedId] = createSignal<string | null>(null);
  const [preview, setPreview] = createSignal<{ url: string; title: string } | null>(null);

  const destinationsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));
  const lodgingsById = createMemo(() => new Map(props.lodgings.map((l) => [l.id, l])));
  const transitsById = createMemo(() => new Map(props.transits.map((t) => [t.id, t])));
  const visitsById = createMemo(() => new Map(props.visits.map((v) => [v.id, v])));

  const filtered = createMemo(() =>
    filterTripDocuments(props.documents, search(), categoryFilter()),
  );
  const grouped = createMemo(() => groupTripDocumentsByCategory(filtered()));

  const dirtyTracker = createFormDirtyTracker(() => ({
    title: title(),
    category: category(),
    confirmationCode: confirmationCode(),
    linkRef: linkRef(),
    notes: notes(),
    selectedFile: selectedFile()?.name ?? null,
    removeExistingFile: removeExistingFile(),
  }));

  const closeEditor = () => {
    setEditingId(null);
    setSelectedFile(null);
    dirtyTracker.clearBaseline();
  };

  const linkLabelFor = (doc: TripDocument): string | null => {
    const parts: string[] = [];
    for (const lid of doc.lodgings) {
      const l = lodgingsById().get(lid);
      parts.push(l ? `Lodging: ${l.name}` : 'Lodging');
    }
    for (const tid of doc.transits) {
      const t = transitsById().get(tid);
      parts.push(t ? `Transit: ${t.title}` : 'Transit');
    }
    for (const vid of doc.visits) {
      const v = visitsById().get(vid);
      const dest = v ? destinationsById().get(v.destination) : undefined;
      parts.push(dest ? `Visit: ${dest.name}` : 'Visit');
    }
    if (parts.length === 0) return null;
    if (parts.length <= 2) return parts.join(' · ');
    return `${parts[0]} + ${parts.length - 1} more`;
  };

  const openNew = () => {
    guardNavigation(() => {
      setEditingId('new');
      setTitle('');
      setCategory('boarding_pass');
      setConfirmationCode('');
      setLinkRef('');
      setNotes('');
      setSelectedFile(null);
      setExistingFileName(null);
      setRemoveExistingFile(false);
      setError(null);
      dirtyTracker.captureBaseline();
      focusField(titleInput);
    });
  };

  const openEdit = (doc: TripDocument) => {
    guardNavigation(() => {
      setEditingId(doc.id);
      setTitle(doc.title);
      setCategory(doc.category);
      setConfirmationCode(doc.confirmation_code);
      if (doc.lodgings.length > 0) setLinkRef(`lodging:${doc.lodgings[0]}`);
      else if (doc.transits.length > 0) setLinkRef(`transit:${doc.transits[0]}`);
      else if (doc.visits.length > 0) setLinkRef(`visit:${doc.visits[0]}`);
      else setLinkRef('');
      setNotes(doc.notes);
      setSelectedFile(null);
      setExistingFileName(doc.file);
      setRemoveExistingFile(false);
      setError(null);
      dirtyTracker.captureBaseline();
      focusField(titleInput);
    });
  };

  const parseLinkRef = (ref: string, existing?: TripDocument | null) => {
    const [kind, id] = ref.split(':');
    if (existing) {
      const origPrimary =
        existing.lodgings.length > 0
          ? `lodging:${existing.lodgings[0]}`
          : existing.transits.length > 0
            ? `transit:${existing.transits[0]}`
            : existing.visits.length > 0
              ? `visit:${existing.visits[0]}`
              : '';
      // If the user didn't change the dropdown, preserve all existing multi-links
      if (ref === origPrimary) {
        return {
          lodgings: existing.lodgings,
          transits: existing.transits,
          visits: existing.visits,
        };
      }
    }
    return {
      lodgings: kind === 'lodging' && id ? [id] : [],
      transits: kind === 'transit' && id ? [id] : [],
      visits: kind === 'visit' && id ? [id] : [],
    };
  };

  const saveDocument = async (): Promise<boolean> => {
    const id = editingId();
    if (!id) return true;
    setError(null);
    setBusy(true);

    try {
      const existingDoc = id !== 'new' ? props.documents.find((d) => d.id === id) ?? null : null;
      const links = parseLinkRef(linkRef(), existingDoc);
      if (id === 'new') {
        await createTripDocument(
          {
            trip: props.trip.id,
            ...links,
            title: title(),
            category: category(),
            confirmation_code: confirmationCode(),
            notes: notes(),
          },
          selectedFile(),
        );
      } else {
        await updateTripDocument(
          id,
          {
            ...links,
            title: title(),
            category: category(),
            confirmation_code: confirmationCode(),
            notes: notes(),
          },
          {
            file: selectedFile(),
            removeFile: removeExistingFile(),
          },
        );
      }
      closeEditor();
      await props.onRefresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save document.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveDocument();
  };

  registerUnsavedForm({
    label: () => (editingId() === 'new' ? 'Add Trip Document' : 'Edit Trip Document'),
    isDirty: () => editingId() !== null && dirtyTracker.isDirty(),
    save: saveDocument,
    discard: closeEditor,
  });

  const handleDelete = async (docId: string) => {
    if (
      !(await confirmDialog({
        title: 'Delete Document',
        message: 'Delete this document and any attached file permanently?',
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteTripDocument(docId);
      closeEditor();
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async (doc: TripDocument) => {
    if (!doc.confirmation_code) return;
    try {
      await navigator.clipboard.writeText(doc.confirmation_code);
      setCopiedId(doc.id);
      setTimeout(() => setCopiedId((curr) => (curr === doc.id ? null : curr)), 1800);
    } catch {
      setError('Unable to copy confirmation code to clipboard.');
    }
  };

  const handleOpenFile = async (doc: TripDocument) => {
    setError(null);
    const isPdf = isPdfDocumentFile(doc.file);
    const url = await resolveDocumentUrl(doc, props.fileToken, isPdf ? undefined : '1200x0');
    if (!url) {
      setError('This file is not cached for offline viewing. Reconnect to open it.');
      return;
    }
    if (isPdf) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setPreview({ url, title: doc.title });
    }
  };

  const renderDocumentForm = (id: string, inline: boolean) => (
    <form
      class={inline ? 'inline-edit-form' : 'card editor-card'}
      style={inline ? undefined : { 'margin-bottom': '16px' }}
      onSubmit={(e) => void handleSave(e)}
    >
      <h3 class="card-title">{id === 'new' ? 'Add Trip Document' : 'Edit Trip Document'}</h3>

      <div class="field">
        <label for="doc-title">Title</label>
        <input
          ref={(el) => {
            titleInput = el;
            focusField(el);
          }}
          id="doc-title"
          type="text"
          required
          placeholder="e.g. Delta Boarding Passes, Caloosa Cove Confirmation, Park Map"
          value={title()}
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
      </div>

      <div class="editor-grid">
        <div class="field">
          <label for="doc-category">Category</label>
          <select
            id="doc-category"
            class="select-input"
            value={category()}
            onChange={(e) => setCategory(e.currentTarget.value as TripDocumentCategory)}
          >
            <For each={DOCUMENT_CATEGORIES}>
              {(cat) => <option value={cat}>{DOCUMENT_CATEGORY_LABELS[cat]}</option>}
            </For>
          </select>
        </div>

        <div class="field">
          <label for="doc-code">Confirmation Code (optional)</label>
          <input
            id="doc-code"
            type="text"
            placeholder="e.g. DL8X92, MI-55102"
            value={confirmationCode()}
            onInput={(e) => setConfirmationCode(e.currentTarget.value)}
          />
        </div>

        <div class="field">
          <label for="doc-link">Link to Itinerary Item (optional)</label>
          <select
            id="doc-link"
            class="select-input"
            value={linkRef()}
            onChange={(e) => setLinkRef(e.currentTarget.value)}
          >
            <option value="">Trip-wide (not linked)</option>
            <Show when={props.lodgings.length > 0}>
              <optgroup label="Lodging">
                <For each={props.lodgings}>
                  {(l) => <option value={`lodging:${l.id}`}>{l.name}</option>}
                </For>
              </optgroup>
            </Show>
            <Show when={props.transits.length > 0}>
              <optgroup label="Transit">
                <For each={props.transits}>
                  {(t) => <option value={`transit:${t.id}`}>{t.title}</option>}
                </For>
              </optgroup>
            </Show>
            <Show when={props.visits.length > 0}>
              <optgroup label="Visits">
                <For each={props.visits}>
                  {(v) => {
                    const dest = destinationsById().get(v.destination);
                    return (
                      <option value={`visit:${v.id}`}>
                        {dest?.name ?? 'Visit'}
                        {v.date ? ` (${v.date})` : ''}
                      </option>
                    );
                  }}
                </For>
              </optgroup>
            </Show>
          </select>
        </div>
      </div>

      <div class="field">
        <label for="doc-file">PDF or Image File (optional, up to 20 MB)</label>
        <input
          id="doc-file"
          type="file"
          accept="application/pdf,image/*,.heic,.heif"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0] ?? null;
            setSelectedFile(f);
            if (f) setRemoveExistingFile(false);
          }}
        />
        <Show when={existingFileName() && !selectedFile() && !removeExistingFile()}>
          <div class="doc-existing-file">
            <Paperclip size={13} aria-hidden="true" />
            <span>Current file: {existingFileName()}</span>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              onClick={() => setRemoveExistingFile(true)}
            >
              Remove file
            </button>
          </div>
        </Show>
        <Show when={removeExistingFile() && !selectedFile()}>
          <div class="doc-existing-file muted">
            <span>Attached file will be removed when saved.</span>
          </div>
        </Show>
      </div>

      <div class="field">
        <label for="doc-notes">Quick-Access Notes (Markdown supported)</label>
        <textarea
          id="doc-notes"
          class="textarea-input"
          rows={3}
          placeholder="Check-in instructions, gate/terminal info, door code, pickup desk…"
          value={notes()}
          onInput={(e) => setNotes(e.currentTarget.value)}
        />
      </div>

      <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
        <Show when={id !== 'new'} fallback={<span />}>
          <button
            type="button"
            class="btn btn-sm btn-danger"
            disabled={busy()}
            onClick={() => void handleDelete(id)}
          >
            <Trash2 size={14} />
            Delete Document
          </button>
        </Show>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" class="btn btn-sm" disabled={busy()} onClick={closeEditor}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
            {busy() ? 'Saving…' : id === 'new' ? 'Add Document' : 'Save Document'}
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
          <div class="search-wrap">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              class="search-input"
              placeholder="Search documents, confirmation codes, notes…"
              value={search()}
              onInput={(e) => setSearch(e.currentTarget.value)}
            />
          </div>

          <Show when={props.onOpenAiImport && props.canEditTrip !== false}>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!props.isOnline || busy()}
              title={
                props.isOnline
                  ? 'Upload or paste a travel confirmation to parse with AI'
                  : 'Reconnect to import with AI'
              }
              onClick={() => props.onOpenAiImport?.()}
            >
              <Sparkles size={15} />
              Import Confirmation (AI)
            </button>
          </Show>

          <button
            type="button"
            class="btn btn-primary btn-sm"
            disabled={!props.isOnline || busy()}
            title={props.isOnline ? 'Add a trip document or confirmation' : 'Reconnect to add documents'}
            onClick={openNew}
          >
            <Plus size={15} />
            Add Document
          </button>
        </div>

        <Show when={props.documents.length > 0}>
          <div class="chip-list" style={{ 'margin-bottom': '16px' }}>
            <button
              type="button"
              class="chip"
              classList={{ active: categoryFilter() === 'all' }}
              onClick={() => setCategoryFilter('all')}
            >
              All ({props.documents.length})
            </button>
            <For each={DOCUMENT_CATEGORIES}>
              {(cat) => {
                const count = () => props.documents.filter((d) => d.category === cat).length;
                return (
                  <Show when={count() > 0}>
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: categoryFilter() === cat }}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {DOCUMENT_CATEGORY_LABELS[cat]} ({count()})
                    </button>
                  </Show>
                );
              }}
            </For>
          </div>
        </Show>

        <Show when={error()}>
          {(msg) => (
            <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
              {msg()}
            </div>
          )}
        </Show>

        <Show when={editingId() === 'new'}>{renderDocumentForm('new', false)}</Show>

        <Show
          when={grouped().length > 0}
          fallback={
            <div class="card empty-state">
              <Show
                when={props.documents.length > 0}
                fallback="No trip documents yet. Add boarding passes, reservation PDFs, event tickets, or park maps for quick access (including offline)."
              >
                No documents match your current search or category filter.
              </Show>
            </div>
          }
        >
          <div class="doc-groups-stack">
            <For each={grouped()}>
              {(group) => (
                <section class="editor-section">
                  <div class="section-label">
                    {group.label} ({group.documents.length})
                  </div>
                  <div class="list-stack">
                    <For each={group.documents}>
                      {(doc) => (
                        <Show
                          when={editingId() === doc.id}
                          fallback={
                            <article class="doc-card">
                              <div class="doc-card-header">
                                <div class="list-row-main" style={{ flex: 1 }}>
                                  <div class="list-row-title-line">
                                    <span class="list-row-title">{doc.title}</span>
                                    <Show when={linkLabelFor(doc)}>
                                      {(label) => <span class="pill">{label()}</span>}
                                    </Show>
                                  </div>
                                </div>

                                <div class="doc-card-actions">
                                  <Show when={doc.confirmation_code}>
                                    <button
                                      type="button"
                                      class="btn btn-sm doc-copy-btn"
                                      title="Copy confirmation code"
                                      onClick={() => void handleCopyCode(doc)}
                                    >
                                      <Show
                                        when={copiedId() === doc.id}
                                        fallback={<Copy size={13} aria-hidden="true" />}
                                      >
                                        <Check size={13} aria-hidden="true" />
                                      </Show>
                                      <span>
                                        {copiedId() === doc.id ? 'Copied!' : doc.confirmation_code}
                                      </span>
                                    </button>
                                  </Show>

                                  <Show when={doc.file}>
                                    <button
                                      type="button"
                                      class="btn btn-sm"
                                      onClick={() => void handleOpenFile(doc)}
                                    >
                                      <Show
                                        when={isPdfDocumentFile(doc.file)}
                                        fallback={<ImageIcon size={13} aria-hidden="true" />}
                                      >
                                        <FileText size={13} aria-hidden="true" />
                                      </Show>
                                      <span>
                                        {isPdfDocumentFile(doc.file) ? 'Open PDF' : 'View Image'}
                                      </span>
                                      <Show when={isPdfDocumentFile(doc.file)}>
                                        <ExternalLink size={12} aria-hidden="true" />
                                      </Show>
                                    </button>
                                  </Show>

                                  <Show when={props.isOnline}>
                                    <button
                                      type="button"
                                      class="icon-btn"
                                      title="Edit document"
                                      aria-label="Edit document"
                                      onClick={() => openEdit(doc)}
                                    >
                                      <Pencil size={14} />
                                    </button>
                                  </Show>
                                </div>
                              </div>

                              <Show when={doc.notes.trim()}>
                                <div class="doc-card-notes">
                                  <MarkdownContent content={doc.notes} class="md-compact" />
                                </div>
                              </Show>
                            </article>
                          }
                        >
                          {renderDocumentForm(doc.id, true)}
                        </Show>
                      )}
                    </For>
                  </div>
                </section>
              )}
            </For>
          </div>
        </Show>

        <EmergencyVaultView
          trip={props.trip}
          lodgings={props.lodgings}
          visits={props.visits}
          destinations={props.destinations}
          allHouseholdProfiles={props.allEmergencyProfiles ?? []}
          attachments={props.emergencyAttachments ?? []}
          offlineResolvedProfiles={props.offlineEmergencyProfiles}
          facilities={props.emergencyFacilities ?? []}
          insuranceDocuments={props.documents.filter((d) => d.category === 'insurance')}
          fileToken={props.fileToken}
          isOnline={props.isOnline}
          canEditTrip={props.canEditTrip ?? true}
          onRefresh={props.onRefresh}
        />

        <Show when={preview()}>
          {(item) => (
            <div
              class="lightbox-backdrop"
              role="dialog"
              aria-modal="true"
              onClick={() => setPreview(null)}
            >
              <div class="lightbox-panel" onClick={(e) => e.stopPropagation()}>
                <div class="lightbox-topbar">
                  <strong>{item().title}</strong>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Close document preview"
                    onClick={() => setPreview(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div class="lightbox-stage">
                  <img src={item().url} alt={item().title} class="lightbox-img" />
                </div>
              </div>
            </div>
          )}
        </Show>
      </div>
      );
}
