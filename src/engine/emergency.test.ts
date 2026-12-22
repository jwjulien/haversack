import { describe, expect, it } from 'vitest';
import {
  buildTelHref,
  formatDistanceKm,
  isShareLinkActive,
  isTripActiveNow,
  resolveTripEmergencyProfiles,
  sortFacilitiesByDistance,
  type EmergencyFacility,
  type EmergencyProfile,
} from './emergency';

function makeProfile(overrides: Partial<EmergencyProfile>): EmergencyProfile {
  return {
    id: 'p1',
    household: 'hh1',
    user: null,
    name: 'Traveler',
    kind: 'person',
    date_of_birth: null,
    blood_type: '',
    allergies: '',
    medications: '',
    conditions: '',
    primary_provider: '',
    emergency_clinic: '',
    pharmacy: '',
    insurance_provider: '',
    insurance_policy: '',
    insurance_phone: '',
    emergency_contacts: [],
    share_token: null,
    share_expires_at: null,
    notes: '',
    ...overrides,
  };
}

describe('resolveTripEmergencyProfiles', () => {
  const jared = makeProfile({ id: 'p_jared', user: 'u_jared', name: 'Jared' });
  const lani = makeProfile({ id: 'p_lani', user: 'u_lani', name: 'Lani' });
  const dog = makeProfile({ id: 'p_dog', user: null, name: 'Cooper', kind: 'pet' });

  it('auto-includes profiles linked to trip members and excludes unattached pets by default', () => {
    const res = resolveTripEmergencyProfiles([jared, lani, dog], [], ['u_jared', 'u_lani']);
    expect(res.map((p) => p.id)).toEqual(['p_jared', 'p_lani']);
  });

  it('respects explicit opt-in for pets and opt-out for members', () => {
    const res = resolveTripEmergencyProfiles(
      [jared, lani, dog],
      [
        { id: 'a1', trip: 't1', household: 'hh1', profile: 'p_dog', included: true },
        { id: 'a2', trip: 't1', household: 'hh1', profile: 'p_lani', included: false },
      ],
      ['u_jared', 'u_lani'],
    );
    expect(res.map((p) => p.id)).toEqual(['p_jared', 'p_dog']);
  });
});

describe('share link & phone helpers', () => {
  it('validates active vs expired share tokens', () => {
    const now = Date.parse('2026-08-01T12:00:00Z');
    expect(isShareLinkActive({ share_token: null, share_expires_at: null }, now)).toBe(false);
    expect(isShareLinkActive({ share_token: 'abc123', share_expires_at: null }, now)).toBe(true);
    expect(
      isShareLinkActive({ share_token: 'abc123', share_expires_at: '2026-08-05T00:00:00Z' }, now),
    ).toBe(true);
    expect(
      isShareLinkActive({ share_token: 'abc123', share_expires_at: '2026-07-31T23:59:59Z' }, now),
    ).toBe(false);
  });

  it('formats tel: hrefs cleanly', () => {
    expect(buildTelHref('(989) 555-1234')).toBe('tel:9895551234');
    expect(buildTelHref('+1 800-555-0199')).toBe('tel:+18005550199');
    expect(buildTelHref('   ')).toBeNull();
  });

  it('sorts manual facilities ahead of auto-discovered and by distance', () => {
    const base: EmergencyFacility = {
      id: 'f',
      trip: 't1',
      lodging: null,
      name: 'Hospital',
      kind: 'hospital',
      address: '',
      phone: '',
      latitude: null,
      longitude: null,
      distance_km: 10,
      auto_discovered: true,
      notes: '',
    };
    const sorted = sortFacilitiesByDistance([
      { ...base, id: 'auto_far', distance_km: 12, auto_discovered: true },
      { ...base, id: 'auto_near', distance_km: 3, auto_discovered: true },
      { ...base, id: 'manual', distance_km: 20, auto_discovered: false },
    ]);
    expect(sorted.map((f) => f.id)).toEqual(['manual', 'auto_near', 'auto_far']);
    expect(formatDistanceKm(10)).toBe('6.2 mi (10.0 km)');
  });
});

describe('isTripActiveNow', () => {
  it('detects active status or date range inclusion', () => {
    expect(isTripActiveNow({ status: 'active', start: null, end: null }, '2026-07-25')).toBe(true);
    expect(
      isTripActiveNow({ status: 'planning', start: '2026-07-24', end: '2026-08-02' }, '2026-07-25'),
    ).toBe(true);
    expect(
      isTripActiveNow({ status: 'planning', start: '2026-07-24', end: '2026-08-02' }, '2026-07-20'),
    ).toBe(false);
    expect(
      isTripActiveNow({ status: 'done', start: '2026-07-24', end: '2026-08-02' }, '2026-08-10'),
    ).toBe(false);
    // Ended trips fall off automatically the day after end even if still marked active
    expect(
      isTripActiveNow({ status: 'active', start: '2026-12-15', end: '2026-12-19' }, '2026-12-19'),
    ).toBe(true);
    expect(
      isTripActiveNow({ status: 'active', start: '2026-12-15', end: '2026-12-19' }, '2026-12-20'),
    ).toBe(false);
    // Explicitly done or idea trips never surface even during their date range
    expect(
      isTripActiveNow({ status: 'done', start: '2026-12-15', end: '2026-12-19' }, '2026-12-17'),
    ).toBe(false);
    expect(
      isTripActiveNow({ status: 'idea', start: '2026-12-15', end: '2026-12-19' }, '2026-12-17'),
    ).toBe(false);
  });
});
