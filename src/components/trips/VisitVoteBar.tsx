import { Check, MessageSquare, MinusCircle, Star, ThumbsUp, X } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import {
  VISIT_VOTE_LABELS,
  formatMemberInitials,
  isCandidateVisit,
  isVotingTripStatus,
  summarizeVisitVotes,
  type TripStatus,
  type Visit,
  type VisitVote,
  type VisitVoteValue,
} from '@/engine';
import type { HouseholdUser } from '@/lib/pb-catalog';
import { deleteVisitVote, upsertVisitVote } from '@/lib/pb-places';

export interface VisitVoteBarProps {
  tripId: string;
  tripStatus: TripStatus;
  visit: Visit;
  votes: VisitVote[];
  usersById: Map<string, HouseholdUser>;
  currentUserId: string | null;
  canVote: boolean;
  isOnline: boolean;
  onChanged: () => Promise<void>;
}

type OptimisticState =
  | { mode: 'none' }
  | { mode: 'cleared' }
  | { mode: 'set'; vote: VisitVoteValue; note: string };

const VOTE_OPTIONS: Array<{ value: VisitVoteValue; label: string; toneClass: string }> = [
  { value: 'must_do', label: 'Must-Do', toneClass: 'vote-pill-must' },
  { value: 'nice_to_have', label: 'Nice-to-Have', toneClass: 'vote-pill-nice' },
  { value: 'skip', label: 'Skip', toneClass: 'vote-pill-skip' },
];

export function VisitVoteBar(props: VisitVoteBarProps) {
  const [optimistic, setOptimistic] = createSignal<OptimisticState>({ mode: 'none' });
  const [busy, setBusy] = createSignal(false);
  const [voteError, setVoteError] = createSignal<string | null>(null);
  const [editingNote, setEditingNote] = createSignal(false);
  const [noteDraft, setNoteDraft] = createSignal('');

  // Clear optimistic override once fresh server votes arrive
  createEffect(() => {
    void props.votes;
    setOptimistic({ mode: 'none' });
  });

  const interactive = createMemo(
    () => isVotingTripStatus(props.tripStatus) && isCandidateVisit(props.visit),
  );

  const serverMyVote = createMemo(() => {
    if (!props.currentUserId) return null;
    return props.votes.find((v) => v.user === props.currentUserId) ?? null;
  });

  const effectiveVotes = createMemo<VisitVote[]>(() => {
    const opt = optimistic();
    const uid = props.currentUserId;
    if (opt.mode === 'none' || !uid) return props.votes;

    const others = props.votes.filter((v) => v.user !== uid);
    if (opt.mode === 'cleared') return others;

    const existing = serverMyVote();
    return [
      ...others,
      {
        id: existing?.id ?? '__optimistic__',
        trip: props.tripId,
        visit: props.visit.id,
        user: uid,
        vote: opt.vote,
        note: opt.note,
      },
    ];
  });

  const summary = createMemo(() =>
    summarizeVisitVotes(effectiveVotes(), props.visit.id, props.currentUserId),
  );

  const votesWithNotes = createMemo(() =>
    summary().votes.filter((v) => v.note.trim().length > 0),
  );

  const resolveUserName = (userId: string): string => {
    const u = props.usersById.get(userId);
    if (!u) return 'Member';
    return u.name.trim() || u.email || 'Member';
  };

  const avatarToneClass = (vote: VisitVoteValue): string => {
    if (vote === 'must_do') return 'vote-avatar-must';
    if (vote === 'nice_to_have') return 'vote-avatar-nice';
    return 'vote-avatar-skip';
  };

  const handleToggleVote = async (value: VisitVoteValue) => {
    if (!props.canVote || !props.isOnline || !props.currentUserId || busy()) return;
    setVoteError(null);
    const existing = serverMyVote();
    const currentEffective = summary().myVote;

    setBusy(true);
    try {
      if (currentEffective?.vote === value) {
        // Clear existing vote
        setOptimistic({ mode: 'cleared' });
        setEditingNote(false);
        if (existing) {
          await deleteVisitVote(existing.id);
        }
      } else {
        const nextNote = existing?.note ?? '';
        setOptimistic({ mode: 'set', vote: value, note: nextNote });
        await upsertVisitVote({
          trip: props.tripId,
          visit: props.visit.id,
          vote: value,
          note: nextNote,
          existingVoteId: existing?.id ?? null,
        });
      }
      await props.onChanged();
    } catch (err) {
      setOptimistic({ mode: 'none' });
      setVoteError(err instanceof Error ? err.message : 'Failed to save vote.');
    } finally {
      setBusy(false);
    }
  };

  const openNoteEditor = () => {
    const mine = summary().myVote;
    if (!mine) return;
    setNoteDraft(mine.note);
    setEditingNote(true);
    setVoteError(null);
  };

  const handleSaveNote = async (e: SubmitEvent) => {
    e.preventDefault();
    const mine = summary().myVote;
    if (!mine || !props.canVote || !props.isOnline || busy()) return;
    const trimmed = noteDraft().trim().slice(0, 500);
    setVoteError(null);
    setBusy(true);
    setOptimistic({ mode: 'set', vote: mine.vote, note: trimmed });
    try {
      await upsertVisitVote({
        trip: props.tripId,
        visit: props.visit.id,
        vote: mine.vote,
        note: trimmed,
        existingVoteId: serverMyVote()?.id ?? null,
      });
      setEditingNote(false);
      await props.onChanged();
    } catch (err) {
      setOptimistic({ mode: 'none' });
      setVoteError(err instanceof Error ? err.message : 'Failed to save vote note.');
    } finally {
      setBusy(false);
    }
  };

  const renderSummaryChips = () => (
    <Show when={summary().counts.total > 0}>
      <div class="vote-summary">
        <span class="vote-summary-label">{summary().summaryLabel}</span>
        <div class="vote-avatars" aria-label="Member votes">
          <For each={summary().votes}>
            {(v) => {
              const name = () => resolveUserName(v.user);
              const tip = () =>
                `${name()} — ${VISIT_VOTE_LABELS[v.vote]}${v.note.trim() ? `: ${v.note.trim()}` : ''}`;
              return (
                <span
                  class={`vote-avatar ${avatarToneClass(v.vote)}`}
                  title={tip()}
                  aria-label={tip()}
                >
                  {formatMemberInitials(name())}
                </span>
              );
            }}
          </For>
        </div>
      </div>
    </Show>
  );

  return (
    <Show
      when={interactive()}
      fallback={
        <Show when={summary().counts.total > 0}>
          <div class="vote-bar vote-bar-compact">{renderSummaryChips()}</div>
        </Show>
      }
    >
      <div class="vote-bar">
        <div class="vote-bar-main">
          <Show when={props.canVote}>
            <div class="vote-pills" role="group" aria-label="Vote on this candidate visit">
              <For each={VOTE_OPTIONS}>
                {(opt) => {
                  const active = () => summary().myVote?.vote === opt.value;
                  return (
                    <button
                      type="button"
                      class={`vote-pill ${opt.toneClass}`}
                      classList={{ active: active() }}
                      aria-pressed={active()}
                      disabled={busy() || !props.isOnline}
                      title={
                        !props.isOnline
                          ? 'Voting requires an internet connection'
                          : active()
                            ? `Clear ${opt.label} vote`
                            : `Vote ${opt.label}`
                      }
                      onClick={() => void handleToggleVote(opt.value)}
                    >
                      <Show when={opt.value === 'must_do'}>
                        <Star size={12} aria-hidden="true" />
                      </Show>
                      <Show when={opt.value === 'nice_to_have'}>
                        <ThumbsUp size={12} aria-hidden="true" />
                      </Show>
                      <Show when={opt.value === 'skip'}>
                        <MinusCircle size={12} aria-hidden="true" />
                      </Show>
                      <span>{opt.label}</span>
                    </button>
                  );
                }}
              </For>

              <Show when={summary().myVote && !editingNote()}>
                <button
                  type="button"
                  class="vote-note-trigger"
                  disabled={busy() || !props.isOnline}
                  onClick={openNoteEditor}
                  title={summary().myVote?.note.trim() ? 'Edit your vote note' : 'Add a short note to your vote'}
                >
                  <MessageSquare size={12} aria-hidden="true" />
                  <span>{summary().myVote?.note.trim() ? 'Edit note' : 'Add note'}</span>
                </button>
              </Show>
            </div>
          </Show>

          {renderSummaryChips()}
        </div>

        <Show when={editingNote()}>
          <form class="vote-note-form" onSubmit={(e) => void handleSaveNote(e)}>
            <input
              type="text"
              class="text-input vote-note-input"
              maxLength={500}
              placeholder="Optional short comment (e.g. 'Great for a rainy morning')…"
              value={noteDraft()}
              onInput={(e) => setNoteDraft(e.currentTarget.value)}
            />
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy() || !props.isOnline}>
              <Check size={13} aria-hidden="true" />
              Save
            </button>
            <button
              type="button"
              class="btn btn-sm"
              disabled={busy()}
              onClick={() => setEditingNote(false)}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </form>
        </Show>

        <Show when={votesWithNotes().length > 0}>
          <div class="vote-notes-list">
            <For each={votesWithNotes()}>
              {(v) => (
                <div class="vote-note-item">
                  <span class={`vote-note-author ${avatarToneClass(v.vote)}`}>
                    {resolveUserName(v.user)}
                  </span>
                  <span class="vote-note-text">{v.note}</span>
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={voteError()}>
          {(msg) => (
            <div class="form-error" role="alert" style={{ padding: '6px 10px', 'font-size': '0.82rem' }}>
              {msg()}
            </div>
          )}
        </Show>
      </div>
    </Show>
  );
}
