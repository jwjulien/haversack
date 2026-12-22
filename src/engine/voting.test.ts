import { describe, expect, it } from 'vitest';
import type { Visit } from './places';
import {
  computeConsensusScore,
  countVisitsNeedingMyVote,
  filterAndSortVisitsByVotes,
  formatMemberInitials,
  formatVoteSummaryLabel,
  groupVotesByVisit,
  isCandidateVisit,
  isVotingTripStatus,
  summarizeVisitVotes,
  type VisitVote,
} from './voting';

function makeVisit(overrides: Partial<Visit> & { id: string }): Visit {
  return {
    trip: 'trip_1',
    destination: `dest_${overrides.id}`,
    status: 'planned',
    date: null,
    time: null,
    sort_order: 1,
    verdict: null,
    notes: '',
    ...overrides,
  };
}

function makeVote(overrides: Partial<VisitVote> & { id: string; visit: string; user: string; vote: VisitVote['vote'] }): VisitVote {
  return {
    trip: 'trip_1',
    note: '',
    ...overrides,
  };
}

describe('voting helpers', () => {
  it('detects voting-relevant trip statuses and candidate visits', () => {
    expect(isVotingTripStatus('idea')).toBe(true);
    expect(isVotingTripStatus('planning')).toBe(true);
    expect(isVotingTripStatus('active')).toBe(false);
    expect(isVotingTripStatus('done')).toBe(false);

    expect(isCandidateVisit({ date: null, status: 'planned' })).toBe(true);
    expect(isCandidateVisit({ date: '2026-07-24', status: 'planned' })).toBe(false);
    expect(isCandidateVisit({ date: null, status: 'visited' })).toBe(false);
    expect(isCandidateVisit({ date: null, status: 'skipped' })).toBe(false);
  });

  it('computes consensus score and formats summary labels', () => {
    expect(computeConsensusScore({ must_do: 2, nice_to_have: 1, skip: 0 })).toBe(7);
    expect(computeConsensusScore({ must_do: 1, nice_to_have: 0, skip: 2 })).toBe(-1);
    expect(computeConsensusScore({ must_do: 0, nice_to_have: 0, skip: 0 })).toBe(0);

    expect(formatVoteSummaryLabel({ must_do: 2, nice_to_have: 1, skip: 0, total: 3 })).toBe(
      '2 Must-Do · 1 Nice-to-Have',
    );
    expect(formatVoteSummaryLabel({ must_do: 0, nice_to_have: 0, skip: 1, total: 1 })).toBe(
      '1 Skip',
    );
    expect(formatVoteSummaryLabel({ must_do: 0, nice_to_have: 0, skip: 0, total: 0 })).toBe('');
  });

  it('summarizes votes for a visit and locates the current user vote', () => {
    const votes = [
      makeVote({ id: 'vv1', visit: 'v1', user: 'u_jared', vote: 'must_do', note: 'Best tour' }),
      makeVote({ id: 'vv2', visit: 'v1', user: 'u_lani', vote: 'nice_to_have' }),
    ];
    const summary = summarizeVisitVotes(votes, 'v1', 'u_lani');
    expect(summary.counts).toEqual({ must_do: 1, nice_to_have: 1, skip: 0, total: 2 });
    expect(summary.score).toBe(4);
    expect(summary.myVote?.id).toBe('vv2');
    expect(summary.summaryLabel).toBe('1 Must-Do · 1 Nice-to-Have');
  });

  it('counts candidate visits needing the current user vote', () => {
    const visits = [
      makeVisit({ id: 'v1', sort_order: 1 }),
      makeVisit({ id: 'v2', sort_order: 2 }),
      makeVisit({ id: 'v3', date: '2026-07-24', sort_order: 3 }),
      makeVisit({ id: 'v4', status: 'skipped', sort_order: 4 }),
    ];
    const votesByVisit = groupVotesByVisit([
      makeVote({ id: 'vv1', visit: 'v1', user: 'u_jared', vote: 'must_do' }),
      makeVote({ id: 'vv2', visit: 'v2', user: 'u_lani', vote: 'nice_to_have' }),
    ]);

    expect(countVisitsNeedingMyVote(visits, votesByVisit, 'u_jared')).toBe(1);
    expect(countVisitsNeedingMyVote(visits, votesByVisit, 'u_lani')).toBe(1);
    expect(countVisitsNeedingMyVote(visits, votesByVisit, 'u_guest')).toBe(2);
    expect(countVisitsNeedingMyVote(visits, votesByVisit, null)).toBe(0);
  });

  it('filters by needs_my_vote and sorts candidates by consensus score and tie-breakers', () => {
    const vScheduled = makeVisit({ id: 'v_sched', date: '2026-07-24', sort_order: 1 });
    const vSkip = makeVisit({ id: 'v_skip', sort_order: 1 });
    const vUnvoted = makeVisit({ id: 'v_unvoted', sort_order: 2 });
    const vNice = makeVisit({ id: 'v_nice', sort_order: 3 });
    const vMust = makeVisit({ id: 'v_must', sort_order: 4 });
    const vTieMust = makeVisit({ id: 'v_tie_must', sort_order: 5 });

    const visits = [vScheduled, vSkip, vUnvoted, vNice, vMust, vTieMust];
    const votesByVisit = groupVotesByVisit([
      makeVote({ id: '1', visit: 'v_skip', user: 'u_jared', vote: 'skip' }),
      makeVote({ id: '2', visit: 'v_nice', user: 'u_jared', vote: 'nice_to_have' }),
      makeVote({ id: '3', visit: 'v_nice', user: 'u_lani', vote: 'nice_to_have' }),
      makeVote({ id: '4', visit: 'v_nice', user: 'u_guest', vote: 'nice_to_have' }), // score 3, 0 must_do
      makeVote({ id: '5', visit: 'v_must', user: 'u_jared', vote: 'must_do' }), // score 3, 1 must_do
      makeVote({ id: '6', visit: 'v_tie_must', user: 'u_jared', vote: 'must_do' }),
      makeVote({ id: '7', visit: 'v_tie_must', user: 'u_lani', vote: 'must_do' }), // score 6
    ]);

    const consensusSorted = filterAndSortVisitsByVotes(visits, votesByVisit, {
      currentUserId: 'u_jared',
      filter: 'all',
      sort: 'consensus',
    });
    expect(consensusSorted.map((v) => v.id)).toEqual([
      'v_tie_must', // score 6
      'v_must', // score 3, 1 must_do (beats 3 nice_to_have)
      'v_nice', // score 3, 0 must_do
      'v_unvoted', // score 0
      'v_skip', // score -2
      'v_sched', // scheduled visits after candidates in consensus view
    ]);

    const needsVote = filterAndSortVisitsByVotes(visits, votesByVisit, {
      currentUserId: 'u_lani',
      filter: 'needs_my_vote',
      sort: 'default',
    });
    expect(needsVote.map((v) => v.id)).toEqual(['v_skip', 'v_unvoted', 'v_must']);
  });

  it('derives readable initials from display names and emails', () => {
    expect(formatMemberInitials('Jared Smith')).toBe('JS');
    expect(formatMemberInitials('Lani')).toBe('LA');
    expect(formatMemberInitials('alex.jones@example.com')).toBe('AJ');
    expect(formatMemberInitials('')).toBe('?');
  });
});
