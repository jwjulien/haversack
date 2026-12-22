import { describe, expect, it } from 'vitest';
import {
  canEditDestination,
  canEditTrip,
  canManageDestinationSharing,
  canManageTripSharing,
  canVoteOnTrip,
  isSharedDestination,
  isSharedTrip,
  resolveDestinationRole,
  resolveTransitEndpointCoords,
  resolveTripRole,
} from './permissions';

describe('resolveTripRole', () => {
  const trip = {
    household: 'hh_jl',
    owners: ['u_jared'],
    editors: ['u_friend'],
    viewers: ['u_guest'],
    shared_editor_households: ['hh_parents'],
    shared_viewer_households: ['hh_cousins'],
  };

  it('grants owner to owning household members and explicit owners', () => {
    expect(resolveTripRole(trip, 'u_lani', ['hh_jl'])).toBe('owner');
    expect(resolveTripRole(trip, 'u_jared', ['hh_other'])).toBe('owner');
  });

  it('grants editor to shared editor households and explicit editors', () => {
    expect(resolveTripRole(trip, 'u_mom', ['hh_parents'])).toBe('editor');
    expect(resolveTripRole(trip, 'u_friend', ['hh_other'])).toBe('editor');
  });

  it('grants viewer to shared viewer households and explicit viewers', () => {
    expect(resolveTripRole(trip, 'u_cousin', ['hh_cousins'])).toBe('viewer');
    expect(resolveTripRole(trip, 'u_guest', ['hh_other'])).toBe('viewer');
  });

  it('enforces role precedence owner > editor > viewer', () => {
    expect(
      resolveTripRole(
        {
          household: 'hh_jl',
          editors: ['u_jared'],
          viewers: ['u_jared'],
        },
        'u_jared',
        ['hh_jl'],
      ),
    ).toBe('owner');
    expect(
      resolveTripRole(
        {
          household: 'hh_jl',
          editors: ['u_mom'],
          viewers: ['u_mom'],
        },
        'u_mom',
        ['hh_parents'],
      ),
    ).toBe('editor');
  });

  it('returns null for outsiders and unauthenticated users', () => {
    expect(resolveTripRole(trip, 'u_stranger', ['hh_stranger'])).toBeNull();
    expect(resolveTripRole(trip, null, ['hh_jl'])).toBeNull();
  });

  it('falls back to legacy members array when household metadata is absent', () => {
    expect(resolveTripRole({ members: ['u_jared'] }, 'u_jared', [])).toBe('owner');
    expect(resolveTripRole({ members: ['u_jared'] }, 'u_mom', [])).toBeNull();
  });
});

describe('resolveDestinationRole', () => {
  const dest = {
    household: 'hh_jl',
    shared_editor_households: ['hh_parents'],
    shared_viewer_households: ['hh_cousins'],
    shared_editors: ['u_friend'],
    shared_viewers: ['u_guest'],
  };

  it('grants owner, editor, viewer, and null accurately', () => {
    expect(resolveDestinationRole(dest, 'u_jared', ['hh_jl'])).toBe('owner');
    expect(resolveDestinationRole(dest, 'u_mom', ['hh_parents'])).toBe('editor');
    expect(resolveDestinationRole(dest, 'u_friend', ['hh_other'])).toBe('editor');
    expect(resolveDestinationRole(dest, 'u_cousin', ['hh_cousins'])).toBe('viewer');
    expect(resolveDestinationRole(dest, 'u_guest', ['hh_other'])).toBe('viewer');
    expect(resolveDestinationRole(dest, 'u_stranger', ['hh_stranger'])).toBeNull();
  });

  it('checks permission predicates and shared badges', () => {
    expect(canEditTrip('owner')).toBe(true);
    expect(canEditTrip('editor')).toBe(true);
    expect(canEditTrip('viewer')).toBe(false);
    expect(canVoteOnTrip('owner')).toBe(true);
    expect(canVoteOnTrip('editor')).toBe(true);
    expect(canVoteOnTrip('viewer')).toBe(true);
    expect(canVoteOnTrip(null)).toBe(false);
    expect(canManageTripSharing('owner')).toBe(true);
    expect(canManageTripSharing('editor')).toBe(false);

    expect(canEditDestination('owner')).toBe(true);
    expect(canEditDestination('editor')).toBe(true);
    expect(canEditDestination('viewer')).toBe(false);
    expect(canManageDestinationSharing('owner')).toBe(true);
    expect(canManageDestinationSharing('editor')).toBe(false);

    expect(isSharedTrip(dest, 'hh_jl')).toBe(true);
    expect(isSharedTrip({ household: 'hh_jl' }, 'hh_jl')).toBe(false);
    expect(isSharedDestination(dest, 'hh_jl')).toBe(true);
    expect(isSharedDestination({ household: 'hh_jl' }, 'hh_jl')).toBe(false);
  });
});

describe('resolveTransitEndpointCoords', () => {
  const hh = {
    home_label: 'Bay City, MI',
    home_latitude: 43.5945,
    home_longitude: -83.8889,
  };

  it('prefers explicit transit coordinates over household home coordinates', () => {
    const res = resolveTransitEndpointCoords(
      'origin',
      {
        origin_name: 'MBS Airport',
        origin_lat: 43.5329,
        origin_lng: -84.0796,
        destination_lat: null,
        destination_lng: null,
      },
      hh,
      true,
    );
    expect(res).toEqual({
      label: 'MBS Airport',
      latitude: 43.5329,
      longitude: -84.0796,
      fromHome: false,
    });
  });

  it('falls back to household home coordinates when requested and unset on transit', () => {
    const res = resolveTransitEndpointCoords(
      'origin',
      {
        origin_name: '',
        origin_lat: null,
        origin_lng: null,
        destination_lat: null,
        destination_lng: null,
      },
      hh,
      true,
    );
    expect(res).toEqual({
      label: 'Bay City, MI',
      latitude: 43.5945,
      longitude: -83.8889,
      fromHome: true,
    });
  });

  it('returns null when fallback is disabled or household lacks coordinates', () => {
    expect(
      resolveTransitEndpointCoords(
        'origin',
        { origin_lat: null, origin_lng: null, destination_lat: null, destination_lng: null },
        hh,
        false,
      ),
    ).toBeNull();
    expect(
      resolveTransitEndpointCoords(
        'origin',
        { origin_lat: null, origin_lng: null, destination_lat: null, destination_lng: null },
        { home_label: 'Home', home_latitude: null, home_longitude: null },
        true,
      ),
    ).toBeNull();
  });
});
