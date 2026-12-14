import { useParams } from '@solidjs/router';
import {
  Check,
  Copy,
  HeartPulse,
  PawPrint,
  Phone,
  Printer,
  ShieldAlert,
  User,
} from 'lucide-solid';
import { For, Show, createResource, createSignal } from 'solid-js';
import { buildTelHref } from '@/engine';
import { fetchPublicSharedEmergencyProfile } from '@/lib/pb-emergency';

export function EmergencySharePage() {
  const params = useParams<{ token: string }>();
  const [result] = createResource(() => params.token, fetchPublicSharedEmergencyProfile);
  const [copiedPolicy, setCopiedPolicy] = createSignal(false);

  const copyPolicy = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedPolicy(true);
      setTimeout(() => setCopiedPolicy(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <main class="emergency-share-page">
      <Show when={result.loading}>
        <div class="card empty-state">Loading emergency card…</div>
      </Show>

      <Show when={!result.loading && result() && !result()!.profile}>
        <div class="card editor-card">
          <div style={{ display: 'flex', 'align-items': 'center', gap: '10px', color: '#e05a47' }}>
            <ShieldAlert size={22} />
            <h1 class="card-title" style={{ margin: 0 }}>
              Emergency Card Unavailable
            </h1>
          </div>
          <p class="card-body">
            {result()?.message ?? 'This caregiver share link is invalid, expired, or has been revoked.'}
          </p>
        </div>
      </Show>

      <Show when={result()?.profile}>
        {(p) => (
          <article class="card emergency-card">
            <header class="row-between" style={{ 'flex-wrap': 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', 'align-items': 'center', gap: '10px' }}>
                <div class="emergency-badge-icon">
                  <Show when={p().kind === 'pet'} fallback={<User size={22} />}>
                    <PawPrint size={22} />
                  </Show>
                </div>
                <div>
                  <div class="emergency-eyebrow">
                    <HeartPulse size={13} aria-hidden="true" />
                    Emergency &amp; Care Reference
                  </div>
                  <h1 class="page-title" style={{ margin: 0 }}>
                    {p().name}
                  </h1>
                </div>
              </div>
              <button
                type="button"
                class="btn btn-sm no-print"
                onClick={() => window.print()}
              >
                <Printer size={15} />
                Print / Save PDF
              </button>
            </header>

            <Show when={p().date_of_birth || p().blood_type}>
              <div style={{ display: 'flex', gap: '12px', 'flex-wrap': 'wrap' }}>
                <Show when={p().date_of_birth}>
                  <span class="pill">DOB: {p().date_of_birth}</span>
                </Show>
                <Show when={p().blood_type}>
                  <span class="pill pill-warm">Blood Type: {p().blood_type}</span>
                </Show>
              </div>
            </Show>

            <Show when={p().allergies}>
              <div class="emergency-alert-box">
                <strong>Allergies</strong>
                <p style={{ margin: '4px 0 0', 'white-space': 'pre-wrap' }}>{p().allergies}</p>
              </div>
            </Show>

            <Show when={p().medications}>
              <div class="emergency-section">
                <h2>Medications &amp; Dosages</h2>
                <p style={{ margin: 0, 'white-space': 'pre-wrap' }}>{p().medications}</p>
              </div>
            </Show>

            <Show when={p().conditions}>
              <div class="emergency-section">
                <h2>Medical Conditions</h2>
                <p style={{ margin: 0 }}>{p().conditions}</p>
              </div>
            </Show>

            <Show when={p().primary_provider || p().emergency_clinic || p().pharmacy}>
              <div class="emergency-section">
                <h2>{p().kind === 'pet' ? 'Veterinary & Pharmacy' : 'Doctors & Pharmacy'}</h2>
                <div class="emergency-kv-list">
                  <Show when={p().primary_provider}>
                    <div>
                      <span class="muted">{p().kind === 'pet' ? 'Primary Vet: ' : 'Primary Doctor: '}</span>
                      <strong>{p().primary_provider}</strong>
                    </div>
                  </Show>
                  <Show when={p().emergency_clinic}>
                    <div>
                      <span class="muted">
                        {p().kind === 'pet' ? '24-Hour Emergency Vet: ' : 'Emergency Clinic: '}
                      </span>
                      <strong>{p().emergency_clinic}</strong>
                    </div>
                  </Show>
                  <Show when={p().pharmacy}>
                    <div>
                      <span class="muted">Pharmacy: </span>
                      <strong>{p().pharmacy}</strong>
                    </div>
                  </Show>
                </div>
              </div>
            </Show>

            <Show when={p().insurance_provider || p().insurance_policy || p().insurance_phone}>
              <div class="emergency-section">
                <h2>{p().kind === 'pet' ? 'Insurance / Microchip' : 'Insurance'}</h2>
                <div class="emergency-kv-list">
                  <Show when={p().insurance_provider}>
                    <div>
                      <span class="muted">Provider: </span>
                      <strong>{p().insurance_provider}</strong>
                    </div>
                  </Show>
                  <Show when={p().insurance_policy}>
                    <div style={{ display: 'flex', 'align-items': 'center', gap: '8px', 'flex-wrap': 'wrap' }}>
                      <span>
                        <span class="muted">{p().kind === 'pet' ? 'Policy / Microchip: ' : 'Policy #: '}</span>
                        <code>{p().insurance_policy}</code>
                      </span>
                      <button
                        type="button"
                        class="btn btn-sm no-print"
                        onClick={() => void copyPolicy(p().insurance_policy)}
                      >
                        <Show when={copiedPolicy()} fallback={<Copy size={13} />}>
                          <Check size={13} />
                        </Show>
                        {copiedPolicy() ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </Show>
                  <Show when={p().insurance_phone}>
                    <div>
                      <span class="muted">24/7 Phone: </span>
                      <Show
                        when={buildTelHref(p().insurance_phone)}
                        fallback={<strong>{p().insurance_phone}</strong>}
                      >
                        {(href) => (
                          <a href={href()} class="emergency-tel-link">
                            <Phone size={14} /> {p().insurance_phone}
                          </a>
                        )}
                      </Show>
                    </div>
                  </Show>
                </div>
              </div>
            </Show>

            <Show when={p().emergency_contacts.length > 0}>
              <div class="emergency-section">
                <h2>Emergency Contacts</h2>
                <div class="list-stack">
                  <For each={p().emergency_contacts}>
                    {(c) => (
                      <div class="list-row row-between">
                        <div>
                          <strong>{c.name}</strong>
                          <Show when={c.relationship}>
                            <span class="muted"> · {c.relationship}</span>
                          </Show>
                        </div>
                        <Show
                          when={buildTelHref(c.phone)}
                          fallback={<span>{c.phone}</span>}
                        >
                          {(href) => (
                            <a href={href()} class="btn btn-sm">
                              <Phone size={14} />
                              {c.phone}
                            </a>
                          )}
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Show when={p().notes}>
              <div class="emergency-section">
                <h2>Care &amp; Authorization Notes</h2>
                <p style={{ margin: 0, 'white-space': 'pre-wrap' }}>{p().notes}</p>
              </div>
            </Show>

            <footer class="muted" style={{ 'font-size': '0.78rem', 'margin-top': '8px' }}>
              Shared read-only emergency reference from Haversack.
              <Show when={p().share_expires_at}>
                {(exp) => <> Link expires {new Date(exp()).toLocaleDateString()}.</>}
              </Show>
            </footer>
          </article>
        )}
      </Show>
    </main>
  );
}
