import { confirmDialog } from '@/lib/confirm-dialog';
import {
  Check,
  Copy,
  ExternalLink,
  HeartPulse,
  Link2,
  PawPrint,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  User,
  X,
} from 'lucide-solid';
import { For, Index, Show, createResource, createSignal } from 'solid-js';
import {
  isShareLinkActive,
  type EmergencyContact,
  type EmergencyProfile,
  type EmergencyProfileKind,
} from '@/engine';
import {
  createEmergencyProfile,
  createProfileShareLink,
  deleteEmergencyProfile,
  listEmergencyProfiles,
  revokeProfileShareLink,
  updateEmergencyProfile,
} from '@/lib/pb-emergency';
import { activeHousehold, fetchSharingDirectory } from '@/lib/pb-households';

export function EmergencyProfilesCard() {
  const [profiles, { refetch }] = createResource(
    () => activeHousehold()?.id ?? '',
    (hhId) => (hhId ? listEmergencyProfiles(hhId).catch(() => []) : Promise.resolve([])),
  );
  const [directory] = createResource(fetchSharingDirectory);

  const [editingId, setEditingId] = createSignal<string | 'new' | null>(null);
  const [kind, setKind] = createSignal<EmergencyProfileKind>('person');
  const [name, setName] = createSignal('');
  const [linkedUser, setLinkedUser] = createSignal('');
  const [dob, setDob] = createSignal('');
  const [bloodType, setBloodType] = createSignal('');
  const [allergies, setAllergies] = createSignal('');
  const [medications, setMedications] = createSignal('');
  const [conditions, setConditions] = createSignal('');
  const [primaryProvider, setPrimaryProvider] = createSignal('');
  const [emergencyClinic, setEmergencyClinic] = createSignal('');
  const [pharmacy, setPharmacy] = createSignal('');
  const [insuranceProvider, setInsuranceProvider] = createSignal('');
  const [insurancePolicy, setInsurancePolicy] = createSignal('');
  const [insurancePhone, setInsurancePhone] = createSignal('');
  const [contacts, setContacts] = createSignal<EmergencyContact[]>([]);
  const [notes, setNotes] = createSignal('');

  const [shareProfileId, setShareProfileId] = createSignal<string | null>(null);
  const [shareExpireDate, setShareExpireDate] = createSignal('');
  const [copiedId, setCopiedId] = createSignal<string | null>(null);

  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const householdUsers = () => {
    const hhMembers = new Set(activeHousehold()?.members ?? []);
    return (directory()?.users ?? []).filter((u) => hhMembers.has(u.id));
  };

  const openNew = (defaultKind: EmergencyProfileKind = 'person') => {
    setEditingId('new');
    setKind(defaultKind);
    setName('');
    setLinkedUser('');
    setDob('');
    setBloodType('');
    setAllergies('');
    setMedications('');
    setConditions('');
    setPrimaryProvider('');
    setEmergencyClinic('');
    setPharmacy('');
    setInsuranceProvider('');
    setInsurancePolicy('');
    setInsurancePhone('');
    setContacts([{ name: '', relationship: '', phone: '' }]);
    setNotes('');
    setError(null);
  };

  const openEdit = (p: EmergencyProfile) => {
    setEditingId(p.id);
    setKind(p.kind);
    setName(p.name);
    setLinkedUser(p.user ?? '');
    setDob(p.date_of_birth ?? '');
    setBloodType(p.blood_type);
    setAllergies(p.allergies);
    setMedications(p.medications);
    setConditions(p.conditions);
    setPrimaryProvider(p.primary_provider);
    setEmergencyClinic(p.emergency_clinic);
    setPharmacy(p.pharmacy);
    setInsuranceProvider(p.insurance_provider);
    setInsurancePolicy(p.insurance_policy);
    setInsurancePhone(p.insurance_phone);
    setContacts(
      p.emergency_contacts.length > 0
        ? p.emergency_contacts.map((c) => ({ ...c }))
        : [{ name: '', relationship: '', phone: '' }],
    );
    setNotes(p.notes);
    setError(null);
  };

  const handleSave = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const payload = {
        kind: kind(),
        name: name(),
        user: kind() === 'person' && linkedUser() ? linkedUser() : null,
        date_of_birth: dob().trim() || null,
        blood_type: bloodType(),
        allergies: allergies(),
        medications: medications(),
        conditions: conditions(),
        primary_provider: primaryProvider(),
        emergency_clinic: emergencyClinic(),
        pharmacy: pharmacy(),
        insurance_provider: insuranceProvider(),
        insurance_policy: insurancePolicy(),
        insurance_phone: insurancePhone(),
        emergency_contacts: contacts().filter((c) => c.name.trim() || c.phone.trim()),
        notes: notes(),
      };
      const id = editingId();
      if (id === 'new') {
        await createEmergencyProfile(payload);
      } else if (id) {
        await updateEmergencyProfile(id, payload);
      }
      setEditingId(null);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save emergency profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (p: EmergencyProfile) => {
    if (
      !(await confirmDialog({
        title: 'Delete Emergency Profile',
        message: `Delete emergency profile for "${p.name}"?`,
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteEmergencyProfile(p.id);
      if (editingId() === p.id) setEditingId(null);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete profile.');
    } finally {
      setBusy(false);
    }
  };

  const shareUrlFor = (token: string) =>
    `${window.location.origin}/emergency-share/${encodeURIComponent(token)}`;

  const handleCreateShareLink = async (profileId: string) => {
    setError(null);
    setBusy(true);
    try {
      const exp = shareExpireDate().trim()
        ? new Date(`${shareExpireDate().trim()}T23:59:59`).toISOString()
        : null;
      await createProfileShareLink(profileId, exp);
      setShareProfileId(null);
      setShareExpireDate('');
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create share link.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeShareLink = async (profileId: string) => {
    if (
      !(await confirmDialog({
        title: 'Revoke Share Link',
        message:
          'Revoke this caregiver share link? Anyone with the link will lose access immediately.',
        confirmLabel: 'Revoke',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await revokeProfileShareLink(profileId);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke share link.');
    } finally {
      setBusy(false);
    }
  };

  const copyShareUrl = async (p: EmergencyProfile) => {
    if (!p.share_token) return;
    try {
      await navigator.clipboard.writeText(shareUrlFor(p.share_token));
      setCopiedId(p.id);
      setTimeout(() => setCopiedId((cur) => (cur === p.id ? null : cur)), 2000);
    } catch {
      // ignore
    }
  };

  const updateContact = (idx: number, field: keyof EmergencyContact, val: string) => {
    setContacts((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: val } : c)));
  };

  return (
    <div class="card editor-card">
      <div class="row-between">
        <div>
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
            <HeartPulse size={18} aria-hidden="true" />
            Emergency &amp; Medical Profiles
          </h2>
          <p class="card-body">
            Private to your Household and cached offline in Trip Packs. Includes optional revocable
            share links for dog boarders or caregivers while you are unreachable.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', 'flex-shrink': 0 }}>
          <button
            type="button"
            class="btn btn-sm"
            style={{ 'white-space': 'nowrap' }}
            onClick={() => openNew('person')}
          >
            <Plus size={14} />
            Person
          </button>
          <button
            type="button"
            class="btn btn-sm"
            style={{ 'white-space': 'nowrap' }}
            onClick={() => openNew('pet')}
          >
            <Plus size={14} />
            Pet
          </button>
        </div>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <Show when={editingId() !== null}>
        <form
          onSubmit={handleSave}
          style={{
            display: 'flex',
            'flex-direction': 'column',
            gap: '12px',
            padding: '14px',
            border: '1px solid var(--border-strong)',
            'border-radius': 'var(--radius-sm)',
          }}
        >
          <div class="row-between">
            <strong>{editingId() === 'new' ? 'New Emergency Profile' : `Edit ${name()}`}</strong>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close form"
              onClick={() => setEditingId(null)}
            >
              <X size={16} />
            </button>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="ep-kind">Profile Type</label>
              <select
                id="ep-kind"
                class="select-input"
                value={kind()}
                onChange={(e) => setKind(e.currentTarget.value as EmergencyProfileKind)}
              >
                <option value="person">Person</option>
                <option value="pet">Pet</option>
              </select>
            </div>

            <div class="field">
              <label for="ep-name">Name</label>
              <input
                id="ep-name"
                type="text"
                required
                placeholder={kind() === 'pet' ? 'e.g. Cooper (Dog)' : 'e.g. Jared'}
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </div>

            <Show when={kind() === 'person'}>
              <div class="field">
                <label for="ep-user">Linked Account (auto-attaches to their Trips)</label>
                <select
                  id="ep-user"
                  class="select-input"
                  value={linkedUser()}
                  onChange={(e) => setLinkedUser(e.currentTarget.value)}
                >
                  <option value="">None (child / non-account traveler)</option>
                  <For each={householdUsers()}>
                    {(u) => (
                      <option value={u.id} selected={u.id === linkedUser()}>
                        {u.name}
                      </option>
                    )}
                  </For>
                </select>
              </div>
            </Show>

            <div class="field">
              <label for="ep-dob">Date of Birth (optional)</label>
              <input
                id="ep-dob"
                type="date"
                value={dob()}
                onInput={(e) => setDob(e.currentTarget.value)}
              />
            </div>

            <Show when={kind() === 'person'}>
              <div class="field">
                <label for="ep-blood">Blood Type (optional)</label>
                <input
                  id="ep-blood"
                  type="text"
                  placeholder="e.g. O+"
                  value={bloodType()}
                  onInput={(e) => setBloodType(e.currentTarget.value)}
                />
              </div>
            </Show>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="ep-allergies">Allergies</label>
              <textarea
                id="ep-allergies"
                class="textarea-input"
                rows={2}
                placeholder="Drug, food, or environmental allergies…"
                value={allergies()}
                onInput={(e) => setAllergies(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="ep-meds">Medications &amp; Dosages</label>
              <textarea
                id="ep-meds"
                class="textarea-input"
                rows={2}
                placeholder="Current prescriptions, dosages, schedule…"
                value={medications()}
                onInput={(e) => setMedications(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="field">
            <label for="ep-conditions">Medical Conditions (optional)</label>
            <input
              id="ep-conditions"
              type="text"
              placeholder="Asthma, heart murmur, seizures, etc."
              value={conditions()}
              onInput={(e) => setConditions(e.currentTarget.value)}
            />
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="ep-primary">
                {kind() === 'pet' ? 'Primary Vet (Name & Phone)' : 'Primary Doctor (Name & Phone)'}
              </label>
              <input
                id="ep-primary"
                type="text"
                placeholder={
                  kind() === 'pet'
                    ? 'e.g. Bay Vet Clinic — (989) 555-0100'
                    : 'e.g. Dr. Smith — (989) 555-0100'
                }
                value={primaryProvider()}
                onInput={(e) => setPrimaryProvider(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="ep-er">
                {kind() === 'pet'
                  ? '24-Hour Emergency Vet (Name & Phone)'
                  : 'Preferred Emergency Clinic (optional)'}
              </label>
              <input
                id="ep-er"
                type="text"
                placeholder="Name, address, phone…"
                value={emergencyClinic()}
                onInput={(e) => setEmergencyClinic(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="ep-pharmacy">Preferred Pharmacy (Name &amp; Phone)</label>
              <input
                id="ep-pharmacy"
                type="text"
                placeholder="e.g. Meijer Pharmacy — (989) 555-0144"
                value={pharmacy()}
                onInput={(e) => setPharmacy(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="ep-ins-prov">
                {kind() === 'pet' ? 'Pet Insurance / Registry' : 'Health / Travel Insurance'}
              </label>
              <input
                id="ep-ins-prov"
                type="text"
                placeholder={kind() === 'pet' ? 'e.g. HomeAgain Microchip / Trupanion' : 'Carrier name'}
                value={insuranceProvider()}
                onInput={(e) => setInsuranceProvider(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="ep-ins-pol">
                {kind() === 'pet' ? 'Policy # / Microchip ID' : 'Policy / Group #'}
              </label>
              <input
                id="ep-ins-pol"
                type="text"
                value={insurancePolicy()}
                onInput={(e) => setInsurancePolicy(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="ep-ins-phone">24/7 Assistance Phone</label>
              <input
                id="ep-ins-phone"
                type="tel"
                placeholder="(800) 555-0199"
                value={insurancePhone()}
                onInput={(e) => setInsurancePhone(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="field">
            <div class="row-between">
              <label>Emergency Contacts (including backup decision-maker if unreachable)</label>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() =>
                  setContacts((prev) => [...prev, { name: '', relationship: '', phone: '' }])
                }
              >
                <Plus size={13} />
                Contact
              </button>
            </div>
            <div style={{ display: 'flex', 'flex-direction': 'column', gap: '8px' }}>
              <Index each={contacts()}>
                {(c, idx) => (
                  <div class="editor-grid" style={{ 'align-items': 'center' }}>
                    <input
                      type="text"
                      placeholder="Contact name"
                      value={c().name}
                      onInput={(e) => updateContact(idx, 'name', e.currentTarget.value)}
                    />
                    <input
                      type="text"
                      placeholder="Relationship (e.g. Spouse, Mom)"
                      value={c().relationship}
                      onInput={(e) => updateContact(idx, 'relationship', e.currentTarget.value)}
                    />
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        type="tel"
                        style={{ flex: 1 }}
                        placeholder="Phone"
                        value={c().phone}
                        onInput={(e) => updateContact(idx, 'phone', e.currentTarget.value)}
                      />
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Remove contact"
                        onClick={() =>
                          setContacts((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </Index>
            </div>
          </div>

          <div class="field">
            <label for="ep-notes">Care / Emergency Notes (optional)</label>
            <textarea
              id="ep-notes"
              class="textarea-input"
              rows={2}
              placeholder="Feeding/med instructions, EpiPen location, vet treatment authorization…"
              value={notes()}
              onInput={(e) => setNotes(e.currentTarget.value)}
            />
          </div>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setEditingId(null)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={(profiles() ?? []).length > 0}
        fallback={
          <p class="muted" style={{ margin: '4px 0' }}>
            No emergency profiles yet. Add cards for household travelers and pets so they are
            available offline on every trip.
          </p>
        }
      >
        <div class="list-stack">
          <For each={profiles() ?? []}>
            {(p) => {
              const linkActive = () => isShareLinkActive(p);
              return (
                <div class="list-row" style={{ 'flex-direction': 'column', 'align-items': 'stretch', gap: '8px' }}>
                  <div class="row-between">
                    <div class="list-row-title-line">
                      <Show
                        when={p.kind === 'pet'}
                        fallback={<User size={16} aria-hidden="true" />}
                      >
                        <PawPrint size={16} aria-hidden="true" />
                      </Show>
                      <span class="list-row-title">{p.name}</span>
                      <span class="pill">{p.kind === 'pet' ? 'Pet' : 'Person'}</span>
                      <Show when={linkActive()}>
                        <span class="pill pill-warm">Caregiver Link Active</span>
                      </Show>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() =>
                          setShareProfileId((cur) => (cur === p.id ? null : p.id))
                        }
                      >
                        <Link2 size={14} />
                        {linkActive() ? 'Share Link' : 'Share w/ Caregiver'}
                      </button>
                      <button type="button" class="icon-btn" aria-label={`Edit ${p.name}`} onClick={() => openEdit(p)}>
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={`Delete ${p.name}`}
                        onClick={() => void handleDelete(p)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div class="list-row-sub" style={{ display: 'flex', gap: '12px', 'flex-wrap': 'wrap' }}>
                    <Show when={p.allergies}>
                      <span>
                        <ShieldAlert size={12} style={{ 'margin-right': '4px' }} />
                        Allergies: {p.allergies}
                      </span>
                    </Show>
                    <Show when={p.medications}>
                      <span>Meds: {p.medications}</span>
                    </Show>
                    <Show when={p.primary_provider}>
                      <span>{p.kind === 'pet' ? 'Vet' : 'Doctor'}: {p.primary_provider}</span>
                    </Show>
                  </div>

                  <Show when={shareProfileId() === p.id}>
                    <div
                      style={{
                        padding: '10px 12px',
                        'border-radius': 'var(--radius-sm)',
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        'flex-direction': 'column',
                        gap: '8px',
                      }}
                    >
                      <Show
                        when={p.share_token && linkActive()}
                        fallback={
                          <div style={{ display: 'flex', gap: '8px', 'align-items': 'flex-end', 'flex-wrap': 'wrap' }}>
                            <div class="field" style={{ margin: 0, flex: '1 1 180px' }}>
                              <label for={`exp-${p.id}`}>Optional Expiration Date</label>
                              <input
                                id={`exp-${p.id}`}
                                type="date"
                                value={shareExpireDate()}
                                onInput={(e) => setShareExpireDate(e.currentTarget.value)}
                              />
                            </div>
                            <button
                              type="button"
                              class="btn btn-primary btn-sm"
                              disabled={busy()}
                              onClick={() => void handleCreateShareLink(p.id)}
                            >
                              Create No-Login Caregiver Link
                            </button>
                          </div>
                        }
                      >
                        <div style={{ display: 'flex', gap: '8px', 'align-items': 'center', 'flex-wrap': 'wrap' }}>
                          <code style={{ 'font-size': '0.8rem', 'word-break': 'break-all', flex: 1 }}>
                            {shareUrlFor(p.share_token!)}
                          </code>
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => void copyShareUrl(p)}
                          >
                            <Show when={copiedId() === p.id} fallback={<Copy size={14} />}>
                              <Check size={14} />
                            </Show>
                            {copiedId() === p.id ? 'Copied' : 'Copy'}
                          </button>
                          <a
                            href={shareUrlFor(p.share_token!)}
                            target="_blank"
                            rel="noreferrer"
                            class="btn btn-sm"
                          >
                            <ExternalLink size={14} />
                            Preview
                          </a>
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={busy()}
                            onClick={() => void handleRevokeShareLink(p.id)}
                          >
                            Revoke
                          </button>
                        </div>
                        <Show when={p.share_expires_at}>
                          {(exp) => (
                            <small class="muted">
                              Expires: {new Date(exp()).toLocaleDateString()}
                            </small>
                          )}
                        </Show>
                      </Show>
                    </div>
                  </Show>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
