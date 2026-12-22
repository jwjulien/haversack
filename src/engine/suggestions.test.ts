import { describe, expect, it } from 'vitest';
import {
  resolveLodgingAttributes,
  suggestAttributeValues,
  suggestLodgingAttributeKeys,
  type Lodging,
  type Transit,
} from './logistics';
import type { Destination, Visit } from './places';
import {
  applySuggestionToAnswers,
  computeItinerarySuggestions,
  formatSuggestionRuleSummary,
  isSuggestionApplied,
  isTruthyAttributeValue,
} from './suggestions';
import type { Question } from './types';

function makePlace(partial: Partial<Destination> & Pick<Destination, 'id' | 'name'>): Destination {
  return {
    category: 'lodging',
    stance: 'recommended',
    tags: [],
    recommended_by: '',
    url: '',
    address: '',
    latitude: null,
    longitude: null,
    estimated_cost: null,
    estimated_cost_currency: null,
    estimated_cost_unit: null,
    attributes: {},
    notes: '',
    ...partial,
  };
}

function makeLodging(partial: Partial<Lodging> & Pick<Lodging, 'id' | 'name'>): Lodging {
  return {
    trip: 'trip_1',
    destination: null,
    kind: 'hotel',
    status: 'booked',
    check_in: '2027-02-26',
    check_out: '2027-03-06',
    check_in_time: null,
    check_out_time: null,
    address: '',
    url: '',
    confirmation_number: '',
    latitude: null,
    longitude: null,
    estimated_cost: null,
    currency: 'USD',
    attributes: {},
    notes: '',
    ...partial,
  };
}

function makeVisit(partial: Partial<Visit> & Pick<Visit, 'id' | 'destination'>): Visit {
  return {
    trip: 'trip_1',
    status: 'planned',
    date: '2027-02-27',
    time: null,
    sort_order: 10,
    verdict: null,
    notes: '',
    ...partial,
  };
}

function makeTransit(partial: Partial<Transit> & Pick<Transit, 'id' | 'title'>): Transit {
  return {
    trip: 'trip_1',
    mode: 'flight',
    status: 'booked',
    departure_date: '2027-02-26',
    departure_time: '08:00',
    arrival_date: '2027-02-26',
    arrival_time: '11:30',
    sort_order: 10,
    from_lodging: null,
    to_lodging: null,
    origin_name: 'MBS',
    origin_lat: null,
    origin_lng: null,
    destination_name: 'FLL',
    destination_lat: null,
    destination_lng: null,
    carrier: '',
    reference_number: '',
    url: '',
    estimated_cost: null,
    currency: 'USD',
    notes: '',
    ...partial,
  };
}

describe('isTruthyAttributeValue', () => {
  it('treats descriptive affirmative values as truthy and negative words as falsy', () => {
    expect(isTruthyAttributeValue('Yes')).toBe(true);
    expect(isTruthyAttributeValue('On-site')).toBe(true);
    expect(isTruthyAttributeValue('In-unit washer/dryer')).toBe(true);
    expect(isTruthyAttributeValue('Easy launch')).toBe(true);

    expect(isTruthyAttributeValue('')).toBe(false);
    expect(isTruthyAttributeValue('No')).toBe(false);
    expect(isTruthyAttributeValue('none')).toBe(false);
    expect(isTruthyAttributeValue('N/A')).toBe(false);
    expect(isTruthyAttributeValue('false')).toBe(false);
    expect(isTruthyAttributeValue('0')).toBe(false);
    expect(isTruthyAttributeValue('Unavailable')).toBe(false);
  });
});

describe('resolveLodgingAttributes & suggestLodgingAttributeKeys', () => {
  it('inherits Place attributes and allows case-insensitive stay overrides', () => {
    const place = makePlace({
      id: 'dest_1',
      name: 'Site 64W',
      attributes: { Hammocks: 'Yes', Laundry: 'Shared', Shade: 'Full' },
    });
    const lodging = makeLodging({
      id: 'l_1',
      name: 'Site 64W Stay',
      destination: 'dest_1',
      kind: 'campground',
      attributes: { laundry: 'In-unit', Firewood: 'On-site' },
    });

    const resolved = resolveLodgingAttributes(lodging, place);
    expect(resolved).toEqual({
      Hammocks: 'Yes',
      laundry: 'In-unit',
      Shade: 'Full',
      Firewood: 'On-site',
    });
  });

  it('prioritizes keys from the same Lodging kind over other kinds and Places', () => {
    const lodgings = [
      makeLodging({ id: 'l1', name: 'Hotel A', kind: 'hotel', attributes: { Laundry: 'Yes', Pool: 'Yes' } }),
      makeLodging({ id: 'l2', name: 'Camp B', kind: 'campground', attributes: { Hammocks: 'Yes', Hookups: '30A' } }),
    ];
    const places = [
      makePlace({ id: 'd1', name: 'Museum', category: 'activity', attributes: { Tickets: 'Advance' } }),
    ];

    const hotelKeys = suggestLodgingAttributeKeys(lodgings, places, 'hotel');
    expect(hotelKeys.slice(0, 2)).toEqual(['Laundry', 'Pool']);

    const campKeys = suggestLodgingAttributeKeys(lodgings, places, 'campground');
    expect(campKeys.slice(0, 2)).toEqual(['Hammocks', 'Hookups']);
  });

  it('suggests previously used attribute values for a key sorted by frequency', () => {
    const lodgings = [
      makeLodging({ id: 'l1', name: 'A', attributes: { Laundry: 'On-site' } }),
      makeLodging({ id: 'l2', name: 'B', attributes: { laundry: 'In-unit' } }),
    ];
    const places = [
      makePlace({ id: 'd1', name: 'C', attributes: { Laundry: 'On-site', Hammocks: 'Yes' } }),
    ];

    expect(suggestAttributeValues('laundry', lodgings, places)).toEqual(['On-site', 'In-unit']);
    expect(suggestAttributeValues('Hammocks', lodgings, places)).toEqual(['Yes']);
    expect(suggestAttributeValues('', lodgings, places)).toEqual([]);
  });
});

describe('computeItinerarySuggestions', () => {
  const laundryQuestion: Question = {
    id: 'q_laundry',
    key: 'laundry',
    label: 'Laundry available?',
    type: 'bool',
    order: 10,
    show_when: null,
    suggest_from: [
      { source: 'attribute', scope: 'lodging', key: 'Laundry', op: 'truthy', suggest: true },
    ],
  };

  const activitiesQuestion: Question = {
    id: 'q_activities',
    key: 'activities',
    label: 'Activities',
    type: 'multi',
    options: [
      { value: 'kayaking', label: 'Kayaking' },
      { value: 'hammocks', label: 'Hammock Camping' },
      { value: 'swimming', label: 'Swimming' },
    ],
    order: 20,
    show_when: null,
    suggest_from: [
      { source: 'attribute', scope: 'any', key: 'Water Access', op: 'contains', match: 'kayak', suggest: 'kayaking' },
      { source: 'attribute', scope: 'lodging', key: 'Hammocks', op: 'truthy', suggest: 'hammocks' },
      { source: 'attribute', scope: 'any', key: 'Pool', op: 'truthy', suggest: 'swimming' },
    ],
  };

  const travelStyleQuestion: Question = {
    id: 'q_travel',
    key: 'travel_mode',
    label: 'How are we traveling?',
    type: 'single',
    options: [
      { value: 'fly', label: 'Flying' },
      { value: 'drive', label: 'Driving' },
    ],
    order: 30,
    show_when: null,
    suggest_from: [
      { source: 'transit_mode', mode: 'flight', suggest: 'fly' },
      { source: 'transit_mode', mode: 'drive', suggest: 'drive' },
    ],
  };

  const lodgingStyleQuestion: Question = {
    id: 'q_lodging',
    key: 'lodging_style',
    label: 'Lodging style',
    type: 'single',
    options: [
      { value: 'camp', label: 'Camping' },
      { value: 'hotel', label: 'Hotel / Resort' },
    ],
    order: 40,
    show_when: null,
    suggest_from: [
      { source: 'lodging_kind', kind: 'campground', suggest: 'camp' },
      { source: 'lodging_kind', kind: 'resort', suggest: 'hotel' },
    ],
  };

  it('suggests bool, multi, and single answers from lodging attributes, inherited place attributes, visits, and transit', () => {
    const resortPlace = makePlace({
      id: 'dest_resort',
      name: 'Caloosa Cove',
      attributes: { Pool: 'Heated', Laundry: 'On-site' },
    });
    const kayakPlace = makePlace({
      id: 'dest_kayak',
      name: 'Mangrove Launch',
      category: 'activity',
      attributes: { 'Water Access': 'Easy kayak launch' },
    });
    const lodging = makeLodging({
      id: 'l_resort',
      name: 'Caloosa Cove Resort',
      destination: 'dest_resort',
      kind: 'resort',
      attributes: { Hammocks: 'No' }, // falsy, should not suggest hammocks
    });
    const visit = makeVisit({ id: 'v_kayak', destination: 'dest_kayak' });
    const flight = makeTransit({ id: 't_flight', title: 'MBS to FLL', mode: 'flight' });

    const suggestions = computeItinerarySuggestions(
      [laundryQuestion, activitiesQuestion, travelStyleQuestion, lodgingStyleQuestion],
      {
        lodgings: [lodging],
        transits: [flight],
        visits: [visit],
        destinations: [resortPlace, kayakPlace],
      },
    );

    const byKey = new Map(suggestions.map((s) => [s.questionKey, s]));
    expect(byKey.get('laundry')?.suggestedValue).toBe(true);
    expect(byKey.get('laundry')?.reasons).toEqual(['Caloosa Cove Resort (Laundry: On-site)']);

    expect(byKey.get('activities')?.suggestedValue).toEqual(['kayaking', 'swimming']);
    expect(byKey.get('activities')?.reasons).toEqual([
      'Mangrove Launch (Water Access: Easy kayak launch)',
      'Caloosa Cove Resort (Pool: Heated)',
    ]);

    expect(byKey.get('travel_mode')?.suggestedValue).toBe('fly');
    expect(byKey.get('lodging_style')?.suggestedValue).toBe('hotel');
  });

  it('ignores cancelled lodgings, cancelled transits, and skipped visits', () => {
    const place = makePlace({
      id: 'dest_kayak',
      name: 'Skipped Launch',
      category: 'activity',
      attributes: { 'Water Access': 'Kayak dock' },
    });
    const cancelledLodging = makeLodging({
      id: 'l_cancel',
      name: 'Cancelled Resort',
      status: 'cancelled',
      attributes: { Laundry: 'Yes' },
    });
    const skippedVisit = makeVisit({ id: 'v_skip', destination: 'dest_kayak', status: 'skipped' });
    const cancelledFlight = makeTransit({
      id: 't_cancel',
      title: 'Cancelled Flight',
      mode: 'flight',
      status: 'cancelled',
    });

    const suggestions = computeItinerarySuggestions(
      [laundryQuestion, activitiesQuestion, travelStyleQuestion],
      {
        lodgings: [cancelledLodging],
        transits: [cancelledFlight],
        visits: [skippedVisit],
        destinations: [place],
      },
    );

    expect(suggestions).toEqual([]);
  });

  it('merges multi suggestions non-destructively and tracks applied status', () => {
    const sug = {
      questionKey: 'activities',
      suggestedValue: ['kayaking', 'swimming'],
      reasons: ['Mangrove Launch (Water Access: Kayak)'],
    };

    const initialAnswers = { activities: ['hammocks'] };
    expect(isSuggestionApplied(activitiesQuestion, initialAnswers, sug)).toBe(false);

    const updated = applySuggestionToAnswers(activitiesQuestion, initialAnswers, sug);
    expect(updated.activities).toEqual(['hammocks', 'kayaking', 'swimming']);
    expect(isSuggestionApplied(activitiesQuestion, updated, sug)).toBe(true);
  });

  it('formats concise rule summaries', () => {
    expect(
      formatSuggestionRuleSummary(
        { source: 'attribute', scope: 'lodging', key: 'Laundry', op: 'truthy', suggest: true },
        laundryQuestion,
      ),
    ).toBe('Lodging "Laundry" is available → Yes');

    expect(
      formatSuggestionRuleSummary(
        { source: 'transit_mode', mode: 'flight', suggest: 'fly' },
        travelStyleQuestion,
      ),
    ).toBe('Transit mode = flight → Flying');

    expect(
      formatSuggestionRuleSummary({
        source: 'climate',
        metric: 'expected_low_f',
        op: 'lt',
        threshold: 50,
        suggest: true,
      }),
    ).toBe('Expected low < 50°F → Yes');
  });

  it('evaluates historical climate thresholds on dated trips and ignores undated annual profiles', () => {
    const rainGearQuestion: Question = {
      id: 'q_rain',
      key: 'rain_gear',
      label: 'Bring Rain Gear?',
      type: 'bool',
      order: 10,
      show_when: null,
      suggest_from: [
        { source: 'climate', metric: 'rain_chance_pct', op: 'gte', threshold: 40, suggest: true },
      ],
    };
    const weatherTierQuestion: Question = {
      id: 'q_weather',
      key: 'weather_tier',
      label: 'Expected Weather',
      type: 'single',
      options: [
        { value: 'cold', label: 'Cold' },
        { value: 'cool', label: 'Cool' },
        { value: 'warm', label: 'Warm' },
      ],
      order: 11,
      show_when: null,
      suggest_from: [
        { source: 'climate', metric: 'expected_low_f', op: 'lt', threshold: 35, suggest: 'cold' },
        { source: 'climate', metric: 'expected_low_f', op: 'lt', threshold: 50, suggest: 'cool' },
        { source: 'climate', metric: 'expected_high_f', op: 'gte', threshold: 80, suggest: 'warm' },
      ],
    };

    const datedClimate = {
      version: 1 as const,
      fingerprint: 'fp1',
      mode: 'dated' as const,
      fetchedAt: '2026-12-21T20:00:00Z',
      yearsStart: 2021,
      yearsEnd: 2025,
      bases: [],
      envelope: {
        minExpectedLowF: 46,
        maxExpectedHighF: 62,
        avgLowF: 46,
        avgHighF: 62,
        maxRainDayPct: 60,
        coldestBaseLabel: 'Islay',
        warmestBaseLabel: 'Islay',
        wettestBaseLabel: 'Islay',
      },
    };

    const datedSuggestions = computeItinerarySuggestions([rainGearQuestion, weatherTierQuestion], {
      lodgings: [],
      transits: [],
      visits: [],
      destinations: [],
      climate: datedClimate,
    });
    expect(datedSuggestions).toHaveLength(2);
    expect(datedSuggestions[0].suggestedValue).toBe(true);
    expect(datedSuggestions[0].reasons[0]).toContain('60%');
    expect(datedSuggestions[0].reasons[0]).toContain('Islay');
    expect(datedSuggestions[1].suggestedValue).toBe('cool');
    expect(datedSuggestions[1].reasons[0]).toContain('46°F');

    // Undated annual climate profile must not fire dated packing suggestions
    const annualSuggestions = computeItinerarySuggestions([rainGearQuestion, weatherTierQuestion], {
      lodgings: [],
      transits: [],
      visits: [],
      destinations: [],
      climate: { ...datedClimate, mode: 'annual', envelope: null },
    });
    expect(annualSuggestions).toHaveLength(0);
  });
});
