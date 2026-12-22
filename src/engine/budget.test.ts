import { describe, expect, it } from 'vitest';
import {
  buildLodgingBalanceExpenseDraft,
  buildLodgingExpenseDraft,
  buildLodgingSplitExpenseDrafts,
  buildSpotExpenseDraft,
  buildTransitExpenseDraft,
  computeBudgetSummary,
  computeCategoryAllowance,
  computePastDestinationSpend,
  exportExpensesToCsv,
  resolveExpenseHomeAmount,
  type BudgetCategory,
  type BudgetTripContext,
  type Expense,
} from './budget';
import { computeDerivedVariables } from './derived';
import type { Lodging, Transit } from './logistics';
import type { Destination, Visit } from './places';

function makeCat(overrides: Partial<BudgetCategory> = {}): BudgetCategory {
  return {
    id: 'cat-1',
    trip: 'trip-1',
    name: 'Food & Drink',
    allowance_mode: 'none',
    allowance_amount: null,
    sort_order: 1,
    ...overrides,
  };
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1',
    trip: 'trip-1',
    category: 'cat-1',
    visit: null,
    lodging: null,
    transit: null,
    title: 'Dinner',
    status: 'spent',
    amount: 50,
    currency: 'USD',
    home_amount: null,
    date: '2026-07-25',
    receipts: [],
    notes: '',
    ...overrides,
  };
}

describe('budget engine', () => {
  it('computes flat and derived allowances (per_day, per_night, per_person_day)', () => {
    const derived = computeDerivedVariables(
      { start: '2026-07-24', end: '2026-07-30', members: ['u1', 'u2'] },
      { people: 2 },
    );
    expect(derived.duration_days).toBe(7);
    expect(derived.nights).toBe(6);

    expect(
      computeCategoryAllowance({ allowance_mode: 'none', allowance_amount: null }, derived).target,
    ).toBeNull();
    expect(
      computeCategoryAllowance({ allowance_mode: 'flat', allowance_amount: 300 }, derived).target,
    ).toBe(300);
    expect(
      computeCategoryAllowance({ allowance_mode: 'per_day', allowance_amount: 120 }, derived).target,
    ).toBe(840);
    expect(
      computeCategoryAllowance({ allowance_mode: 'per_night', allowance_amount: 150 }, derived)
        .target,
    ).toBe(900);
    expect(
      computeCategoryAllowance({ allowance_mode: 'per_person_day', allowance_amount: 50 }, derived)
        .target,
    ).toBe(700);
  });

  it('marks formula allowances uncomputed when trip dates are unset (idea trip)', () => {
    const derived = computeDerivedVariables({ start: null, end: null, members: ['u1'] });
    const res = computeCategoryAllowance(
      { allowance_mode: 'per_day', allowance_amount: 100 },
      derived,
    );
    expect(res.uncomputed).toBe(true);
    expect(res.target).toBeNull();
  });

  it('resolves home currency directly, via manual override, via trip rate, or flags missing rate', () => {
    expect(
      resolveExpenseHomeAmount({ amount: 184, currency: 'USD', home_amount: null }, 'USD', {}),
    ).toEqual({ amount: 184, source: 'direct' });

    expect(
      resolveExpenseHomeAmount(
        { amount: 148.5, currency: 'GBP', home_amount: 191.2 },
        'USD',
        { GBP: 1.25 },
      ),
    ).toEqual({ amount: 191.2, source: 'override' });

    expect(
      resolveExpenseHomeAmount(
        { amount: 100, currency: 'GBP', home_amount: null },
        'USD',
        { GBP: 1.28 },
      ),
    ).toEqual({ amount: 128, source: 'rate', rate: 1.28 });

    expect(
      resolveExpenseHomeAmount({ amount: 50, currency: 'EUR', home_amount: null }, 'USD', {
        GBP: 1.28,
      }),
    ).toEqual({ amount: null, source: 'missing_rate' });
  });

  it('summarizes trip budget with allowances, over-budget detection, and savings pace', () => {
    const derived = computeDerivedVariables(
      { start: '2026-09-01', end: '2026-09-07', members: ['u1', 'u2'] },
      { people: 2 },
    );
    const categories: BudgetCategory[] = [
      makeCat({ id: 'lodging', name: 'Lodging', allowance_mode: 'none', sort_order: 1 }),
      makeCat({
        id: 'food',
        name: 'Food & Drink',
        allowance_mode: 'per_day',
        allowance_amount: 100,
        sort_order: 2,
      }),
      makeCat({
        id: 'fuel',
        name: 'Fuel',
        allowance_mode: 'flat',
        allowance_amount: 200,
        sort_order: 3,
      }),
    ];
    const expenses: Expense[] = [
      makeExpense({ id: 'e1', category: 'lodging', status: 'booked', amount: 1000 }),
      makeExpense({ id: 'e2', category: 'lodging', status: 'estimated', amount: 200 }),
      makeExpense({ id: 'e3', category: 'food', status: 'spent', amount: 150 }),
      makeExpense({ id: 'e4', category: 'fuel', status: 'spent', amount: 250 }),
    ];

    const summary = computeBudgetSummary(
      categories,
      expenses,
      { start: '2026-09-01', home_currency: 'USD', exchange_rates: {} },
      derived,
      '2026-06-01',
    );

    // Lodging projected = 1200, Food projected = max(700, 150) = 700, Fuel projected = max(200, 250) = 250
    expect(summary.projectedTotal).toBe(2150);
    expect(summary.bookedTotal).toBe(1000);
    expect(summary.spentTotal).toBe(400);
    expect(summary.bookedAndSpent).toBe(1400);
    expect(summary.remainingToPay).toBe(750);
    expect(summary.monthlySavingsPace).toBeGreaterThan(200);
    expect(summary.monthlySavingsPace).toBeLessThan(300);

    const fuelCat = summary.categories.find((c) => c.category.id === 'fuel')!;
    expect(fuelCat.overBudget).toBe(true);
    expect(fuelCat.remaining).toBe(-50);

    const foodCat = summary.categories.find((c) => c.category.id === 'food')!;
    expect(foodCat.overBudget).toBe(false);
    expect(foodCat.remaining).toBe(550);
  });

  it('promotes Spot estimated_cost with per_person and per_night scaling', () => {
    const derived = computeDerivedVariables(
      { start: '2026-07-24', end: '2026-07-28', members: ['u1', 'u2'] },
      { people: 3 },
    );
    const categories = [
      makeCat({ id: 'cat-lodging', name: 'Lodging' }),
      makeCat({ id: 'cat-act', name: 'Activities' }),
    ];
    const tourPlace: Destination = {
      id: 'dest-1',
      name: 'Ardbeg Warehouse Tasting',
      category: 'activity',
      stance: 'recommended',
      tags: [],
      recommended_by: '',
      url: '',
      address: '',
      latitude: null,
      longitude: null,
      estimated_cost: 45,
      estimated_cost_currency: 'GBP',
      estimated_cost_unit: 'per_person',
      attributes: {},
      notes: '',
    };
    const visit: Visit = {
      id: 'v-1',
      trip: 'trip-1',
      destination: 'dest-1',
      status: 'planned',
      date: '2026-07-25',
      time: null,
      sort_order: 1,
      verdict: null,
      notes: '',
    };

    const tourDraft = buildSpotExpenseDraft(tourPlace, visit, categories, derived, 'USD');
    expect(tourDraft?.categoryId).toBe('cat-act');
    expect(tourDraft?.amount).toBe(135);
    expect(tourDraft?.currency).toBe('GBP');

    const lodging: Lodging = {
      id: 'l-1',
      trip: 'trip-1',
      destination: null,
      name: 'Burt Lake Campground',
      kind: 'campground',
      status: 'booked',
      check_in: '2026-07-24',
      check_out: '2026-07-28',
      check_in_time: null,
      check_out_time: null,
      address: '',
      url: '',
      confirmation_number: '',
      latitude: null,
      longitude: null,
      estimated_cost: 184,
      currency: 'USD',
      notes: '',
    };
    const lodgingDraft = buildLodgingExpenseDraft(lodging, categories, 'USD');
    expect(lodgingDraft?.categoryId).toBe('cat-lodging');
    expect(lodgingDraft?.amount).toBe(184);
    expect(lodgingDraft?.status).toBe('booked');

    const splitDrafts = buildLodgingSplitExpenseDrafts(
      lodging,
      46,
      'spent',
      categories,
      'USD',
      '2026-01-15',
    );
    expect(splitDrafts).not.toBeNull();
    expect(splitDrafts![0].title).toBe('Burt Lake Campground – Deposit');
    expect(splitDrafts![0].amount).toBe(46);
    expect(splitDrafts![0].status).toBe('spent');
    expect(splitDrafts![0].date).toBe('2026-01-15');
    expect(splitDrafts![1].title).toBe('Burt Lake Campground – Balance');
    expect(splitDrafts![1].amount).toBe(138);
    expect(splitDrafts![1].status).toBe('booked');
    expect(splitDrafts![1].date).toBe('2026-07-24');

    const balanceDraft = buildLodgingBalanceExpenseDraft(lodging, 46, categories, 'USD');
    expect(balanceDraft?.amount).toBe(138);
    expect(buildLodgingBalanceExpenseDraft(lodging, 184, categories, 'USD')).toBeNull();

    const categoriesWithTransport = [
      ...categories,
      makeCat({ id: 'cat-trans', name: 'Transport' }),
    ];
    const transit: Transit = {
      id: 'tr-1',
      trip: 'trip-1',
      mode: 'flight',
      title: 'Delta MBS → FLL',
      status: 'booked',
      departure_date: '2027-02-26',
      departure_time: '08:00',
      arrival_date: '2027-02-26',
      arrival_time: '11:30',
      sort_order: 1,
      from_lodging: null,
      to_lodging: null,
      origin_name: 'MBS',
      origin_lat: null,
      origin_lng: null,
      destination_name: 'FLL',
      destination_lat: null,
      destination_lng: null,
      carrier: 'Delta',
      reference_number: 'DL412',
      url: '',
      estimated_cost: 640,
      currency: 'USD',
      notes: '',
    };
    const transitDraft = buildTransitExpenseDraft(transit, categoriesWithTransport, 'USD');
    expect(transitDraft?.categoryId).toBe('cat-trans');
    expect(transitDraft?.amount).toBe(640);
    expect(transitDraft?.status).toBe('booked');
  });

  it('computes past destination spend reference from prior trips', () => {
    const current: BudgetTripContext = {
      id: 'trip-2026',
      name: '2026 Scotland',
      start: '2026-09-01',
      end: '2026-09-10',
    };
    const past: BudgetTripContext = {
      id: 'trip-2024',
      name: '2024 Scotland',
      start: '2024-09-14',
      end: '2024-09-21',
      home_currency: 'USD',
      exchange_rates: { GBP: 1.3 },
    };
    const allVisits: Visit[] = [
      {
        id: 'v-2026',
        trip: 'trip-2026',
        destination: 'dest-islay',
        status: 'planned',
        date: '2026-09-02',
        time: null,
        sort_order: 1,
        verdict: null,
        notes: '',
      },
      {
        id: 'v-2024',
        trip: 'trip-2024',
        destination: 'dest-islay',
        status: 'visited',
        date: '2024-09-15',
        time: null,
        sort_order: 1,
        verdict: 'repeat',
        notes: '',
      },
    ];
    const allCats: BudgetCategory[] = [
      makeCat({ id: 'pc-1', trip: 'trip-2024', name: 'Food & Drink' }),
      makeCat({ id: 'pc-2', trip: 'trip-2024', name: 'Lodging' }),
    ];
    const allExps: Expense[] = [
      makeExpense({
        id: 'pe-1',
        trip: 'trip-2024',
        category: 'pc-1',
        status: 'spent',
        amount: 100,
        currency: 'GBP',
        home_amount: null,
      }),
      makeExpense({
        id: 'pe-2',
        trip: 'trip-2024',
        category: 'pc-2',
        status: 'booked',
        amount: 1200,
        currency: 'USD',
      }),
      makeExpense({
        id: 'pe-3',
        trip: 'trip-2024',
        category: 'pc-2',
        status: 'estimated',
        amount: 999,
        currency: 'USD',
      }),
    ];

    const pastSpends = computePastDestinationSpend(current, [current, past], allCats, allExps, allVisits);
    expect(pastSpends).toHaveLength(1);
    expect(pastSpends[0].tripId).toBe('trip-2024');
    expect(pastSpends[0].totalActual).toBe(1330);
    expect(pastSpends[0].durationDays).toBe(8);
    expect(pastSpends[0].categories[0]).toEqual({
      categoryName: 'Lodging',
      spent: 0,
      booked: 1200,
      actualTotal: 1200,
    });
    expect(pastSpends[0].categories[1]).toEqual({
      categoryName: 'Food & Drink',
      spent: 130,
      booked: 0,
      actualTotal: 130,
    });
  });

  it('exports expenses to RFC-4180 CSV with resolved home amounts', () => {
    const cat = makeCat({ id: 'c1', name: 'Food & Drink' });
    const exp = makeExpense({
      category: 'c1',
      title: 'Bertie\'s, "Best" Fish & Chips',
      amount: 42.5,
      currency: 'GBP',
      home_amount: 54.8,
      visit: 'v1',
      notes: 'Great lunch',
    });
    const csv = exportExpensesToCsv(
      [exp],
      new Map([['c1', cat]]),
      new Map([['v1', "Bertie's"]]),
      'USD',
      {},
    );
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Home Amount (USD)');
    expect(lines[1]).toContain('"Bertie\'s, ""Best"" Fish & Chips"');
    expect(lines[1]).toContain('54.80');
    expect(lines[1]).toContain('override');
  });
});
