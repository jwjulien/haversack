import type { Visit } from './places';
import type { TripStatus } from './types';

export type VisitVoteValue = 'must_do' | 'nice_to_have' | 'skip';

export interface VisitVote {
  id: string;
  trip: string;
  visit: string;
  user: string;
  vote: VisitVoteValue;
  note: string;
  created?: string;
  updated?: string;
}

export interface VisitVoteCounts {
  must_do: number;
  nice_to_have: number;
  skip: number;
  total: number;
}

export interface VisitVoteSummary {
  visitId: string;
  votes: VisitVote[];
  counts: VisitVoteCounts;
  score: number;
  myVote: VisitVote | null;
  summaryLabel: string;
}

export type CandidateVoteFilter = 'all' | 'needs_my_vote';
export type CandidateVoteSort = 'default' | 'consensus';

export const VISIT_VOTE_LABELS: Record<VisitVoteValue, string> = {
  must_do: 'Must-Do',
  nice_to_have: 'Nice-to-Have',
  skip: 'Skip',
};

/**
 * Voting controls are active while a Trip is in `idea` or `planning` status.
 */
export function isVotingTripStatus(status: TripStatus): boolean {
  return status === 'idea' || status === 'planning';
}

/**
 * A candidate Visit is an unscheduled planned stop (`date === null` and `status === 'planned'`).
 */
export function isCandidateVisit(visit: Pick<Visit, 'date' | 'status'>): boolean {
  return visit.date === null && visit.status === 'planned';
}

/**
 * Groups votes by `visit` ID, preserving insertion order within each visit.
 */
export function groupVotesByVisit(votes: readonly VisitVote[]): Map<string, VisitVote[]> {
  const map = new Map<string, VisitVote[]>();
  for (const vote of votes) {
    const arr = map.get(vote.visit) ?? [];
    arr.push(vote);
    map.set(vote.visit, arr);
  }
  return map;
}

/**
 * Weighted consensus score for ranking candidate Visits.
 * Must-Do (+3), Nice-to-Have (+1), Skip (-2).
 */
export function computeConsensusScore(counts: Pick<VisitVoteCounts, 'must_do' | 'nice_to_have' | 'skip'>): number {
  return counts.must_do * 3 + counts.nice_to_have * 1 - counts.skip * 2;
}

/**
 * Formats a compact consensus summary label such as `"2 Must-Do · 1 Nice-to-Have"`,
 * omitting zero-count tiers. Returns `""` when no votes exist.
 */
export function formatVoteSummaryLabel(counts: VisitVoteCounts): string {
  const parts: string[] = [];
  if (counts.must_do > 0) parts.push(`${counts.must_do} Must-Do`);
  if (counts.nice_to_have > 0) parts.push(`${counts.nice_to_have} Nice-to-Have`);
  if (counts.skip > 0) parts.push(`${counts.skip} Skip`);
  return parts.join(' · ');
}

/**
 * Computes vote counts, weighted consensus score, current user's vote, and summary label
 * for a single Visit.
 */
export function summarizeVisitVotes(
  votes: readonly VisitVote[],
  visitId: string,
  currentUserId: string | null | undefined,
): VisitVoteSummary {
  const counts: VisitVoteCounts = {
    must_do: 0,
    nice_to_have: 0,
    skip: 0,
    total: 0,
  };
  let myVote: VisitVote | null = null;

  for (const v of votes) {
    counts[v.vote] += 1;
    counts.total += 1;
    if (currentUserId && v.user === currentUserId) {
      myVote = v;
    }
  }

  return {
    visitId,
    votes: [...votes],
    counts,
    score: computeConsensusScore(counts),
    myVote,
    summaryLabel: formatVoteSummaryLabel(counts),
  };
}

/**
 * Counts how many unscheduled candidate Visits have not yet been voted on by `currentUserId`.
 */
export function countVisitsNeedingMyVote(
  visits: readonly Visit[],
  votesByVisit: Map<string, VisitVote[]>,
  currentUserId: string | null | undefined,
): number {
  if (!currentUserId) return 0;
  let count = 0;
  for (const visit of visits) {
    if (!isCandidateVisit(visit)) continue;
    const votes = votesByVisit.get(visit.id) ?? [];
    if (!votes.some((v) => v.user === currentUserId)) {
      count += 1;
    }
  }
  return count;
}

function compareDefaultVisitOrder(a: Visit, b: Visit): number {
  return (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.sort_order - b.sort_order;
}

/**
 * Filters and sorts a Trip's Visits according to the selected voting filter and sort mode:
 * - `filter === 'needs_my_vote'`: keeps only unscheduled candidate Visits where `currentUserId`
 *   has not cast a vote.
 * - `sort === 'default'`: chronological by `date` (scheduled first), then `sort_order`.
 * - `sort === 'consensus'`: surfaces unscheduled candidate Visits first, ordered by consensus
 *   score descending (tie-breakers: `must_do` desc, `nice_to_have` desc, `skip` asc, total desc,
 *   `sort_order` asc), followed by scheduled/non-candidate Visits in default order.
 */
export function filterAndSortVisitsByVotes(
  visits: readonly Visit[],
  votesByVisit: Map<string, VisitVote[]>,
  options: {
    currentUserId: string | null | undefined;
    filter: CandidateVoteFilter;
    sort: CandidateVoteSort;
  },
): Visit[] {
  const { currentUserId, filter, sort } = options;

  let filtered = [...visits];
  if (filter === 'needs_my_vote') {
    filtered = filtered.filter((visit) => {
      if (!isCandidateVisit(visit)) return false;
      if (!currentUserId) return false;
      const votes = votesByVisit.get(visit.id) ?? [];
      return !votes.some((v) => v.user === currentUserId);
    });
  }

  if (sort === 'default') {
    return filtered.sort(compareDefaultVisitOrder);
  }

  const summaries = new Map<string, VisitVoteSummary>();
  for (const visit of filtered) {
    summaries.set(
      visit.id,
      summarizeVisitVotes(votesByVisit.get(visit.id) ?? [], visit.id, currentUserId),
    );
  }

  return filtered.sort((a, b) => {
    const aCand = isCandidateVisit(a);
    const bCand = isCandidateVisit(b);
    if (aCand !== bCand) {
      return aCand ? -1 : 1;
    }
    if (!aCand && !bCand) {
      return compareDefaultVisitOrder(a, b);
    }

    const sa = summaries.get(a.id)!;
    const sb = summaries.get(b.id)!;

    // Unvoted candidates fall below positively/neutrally voted ones, but above net-negative skips
    if (sb.score !== sa.score) return sb.score - sa.score;
    if (sb.counts.must_do !== sa.counts.must_do) return sb.counts.must_do - sa.counts.must_do;
    if (sb.counts.nice_to_have !== sa.counts.nice_to_have) {
      return sb.counts.nice_to_have - sa.counts.nice_to_have;
    }
    if (sa.counts.skip !== sb.counts.skip) return sa.counts.skip - sb.counts.skip;
    if (sb.counts.total !== sa.counts.total) return sb.counts.total - sa.counts.total;
    return a.sort_order - b.sort_order;
  });
}

/**
 * Derives 1–2 uppercase initials from a user's display name or email.
 */
export function formatMemberInitials(nameOrEmail: string | null | undefined): string {
  const raw = (nameOrEmail ?? '').trim();
  if (!raw) return '?';
  const base = raw.includes('@') && !raw.includes(' ') ? raw.split('@')[0] : raw;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}
