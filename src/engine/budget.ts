import { parseIsoDateUtc } from './derived';
import { computeLodgingNights, type Lodging, type Transit } from './logistics';
import type { Destination, PlaceCategory, Visit } from './places';
import type { DerivedVariables } from './types';

export type AllowanceMode = 'none' | 'flat' | 'per_day' | 'per_night' | 'per_person_day';

export type ExpenseStatus = 'estimated' | 'booked' | 'spent';

export type TripExchangeRates = Record<string, number>;

export interface BudgetCategory {
  id: string;
  trip: string;
  name: string;
  allowance_mode: AllowanceMode;
  allowance_amount: number | null;
  sort_order: number;
}

export interface Expense {
  id: string;
  collectionId?: string;
  collectionName?: string;
  trip: string;
  category: string;
  visit: string | null;
  lodging: string | null;
  transit: string | null;
  title: string;
  status: ExpenseStatus;
  amount: number;
  currency: string;
  home_amount: number | null;
  date: string | null;
  receipts: string[];
  notes: string;
}

export interface BudgetTripContext {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  destinations?: string[];
  home_currency?: string;
  exchange_rates?: TripExchangeRates;
  status?: string;
}

export interface ResolvedHomeAmount {
  amount: number | null;
  source: 'direct' | 'override' | 'rate' | 'missing_rate';
  rate?: number;
}

export interface ComputedAllowance {
  target: number | null;
  uncomputed: boolean;
  formulaLabel: string | null;
}

export interface CategoryBudgetSummary {
  category: BudgetCategory;
  allowance: ComputedAllowance;
  estimated: number;
  booked: number;
  spent: number;
  committed: number;
  target: number;
  projected: number;
  remaining: number;
  overBudget: boolean;
  expenseCount: number;
  missingRateCurrencies: string[];
}

export interface TripBudgetSummary {
  homeCurrency: string;
  categories: CategoryBudgetSummary[];
  projectedTotal: number;
  bookedTotal: number;
  spentTotal: number;
  bookedAndSpent: number;
  remainingToPay: number;
  monthlySavingsPace: number | null;
  monthsUntilDeparture: number | null;
  missingRateCurrencies: string[];
}

export interface PastTripCategorySpend {
  categoryName: string;
  spent: number;
  booked: number;
  actualTotal: number;
}

export interface PastTripSpendSummary {
  tripId: string;
  tripName: string;
  start: string | null;
  end: string | null;
  durationDays: number | null;
  homeCurrency: string;
  totalActual: number;
  perDayAverage: number | null;
  categories: PastTripCategorySpend[];
}

export interface SpotExpenseDraft {
  title: string;
  categoryId: string | null;
  suggestedCategoryName: string;
  status: ExpenseStatus;
  amount: number;
  currency: string;
  visit: string;
  date: string | null;
  notes: string;
}

export interface LodgingExpenseDraft {
  title: string;
  categoryId: string | null;
  suggestedCategoryName: string;
  status: ExpenseStatus;
  amount: number;
  currency: string;
  lodging: string;
  date: string | null;
  notes: string;
}

export interface TransitExpenseDraft {
  title: string;
  categoryId: string | null;
  suggestedCategoryName: string;
  status: ExpenseStatus;
  amount: number;
  currency: string;
  transit: string;
  date: string | null;
  notes: string;
}

export const DEFAULT_HOME_CURRENCY = 'USD';

export const DEFAULT_BUDGET_CATEGORIES: readonly string[] = [
  'Lodging',
  'Transport',
  'Fuel',
  'Food & Drink',
  'Activities',
  'Shopping',
  'Other',
];

const MS_PER_DAY = 86_400_000;
const DAYS_PER_MONTH = 30.4375;

export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeCurrency(code: string | null | undefined, fallback = DEFAULT_HOME_CURRENCY): string {
  const cleaned = (code ?? '').trim().toUpperCase();
  return cleaned || fallback;
}

export function formatCurrency(amount: number, currency = DEFAULT_HOME_CURRENCY): string {
  const code = normalizeCurrency(currency);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  GBP: '£',
  EUR: '€',
  CAD: 'CA$',
  MXN: 'MX$',
  JPY: '¥',
  AUD: 'A$',
  NZD: 'NZ$',
  CHF: 'CHF',
  ISK: 'kr',
};

export function getCurrencySymbol(currency = DEFAULT_HOME_CURRENCY): string {
  const code = normalizeCurrency(currency);
  if (CURRENCY_SYMBOLS[code]) return CURRENCY_SYMBOLS[code];
  try {
    const part = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((p) => p.type === 'currency');
    return part?.value || code;
  } catch {
    return code;
  }
}

export function formatMoneyInput(raw: string): string {
  const cleaned = raw.replace(/[,\s]/g, '').trim();
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return raw;
  return roundCents(num).toFixed(2);
}

export function parseMoneyInput(raw: string): number {
  const cleaned = raw.replace(/[,\s]/g, '').trim();
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

export function nextExpenseStatus(status: ExpenseStatus): ExpenseStatus {
  if (status === 'estimated') return 'booked';
  if (status === 'booked') return 'spent';
  return 'spent';
}

export function resolveExpenseHomeAmount(
  expense: Pick<Expense, 'amount' | 'currency' | 'home_amount'>,
  homeCurrency: string,
  exchangeRates: TripExchangeRates = {},
): ResolvedHomeAmount {
  const home = normalizeCurrency(homeCurrency);
  const curr = normalizeCurrency(expense.currency, home);
  const amt = Number.isFinite(expense.amount) ? Math.max(0, expense.amount) : 0;

  if (curr === home) {
    return { amount: roundCents(amt), source: 'direct' };
  }

  if (
    expense.home_amount !== null &&
    expense.home_amount !== undefined &&
    Number.isFinite(expense.home_amount) &&
    expense.home_amount > 0
  ) {
    return { amount: roundCents(expense.home_amount), source: 'override' };
  }

  if (amt === 0) {
    return { amount: 0, source: 'direct' };
  }

  const rate = lookupExchangeRate(curr, exchangeRates);
  if (rate !== null && rate > 0) {
    return { amount: roundCents(amt * rate), source: 'rate', rate };
  }

  return { amount: null, source: 'missing_rate' };
}

export function lookupExchangeRate(
  currency: string,
  exchangeRates: TripExchangeRates = {},
): number | null {
  const target = normalizeCurrency(currency, '');
  if (!target) return null;
  for (const [k, v] of Object.entries(exchangeRates)) {
    if (normalizeCurrency(k, '') === target && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      return v;
    }
  }
  return null;
}

export function computeCategoryAllowance(
  category: Pick<BudgetCategory, 'allowance_mode' | 'allowance_amount'>,
  derived: DerivedVariables,
  homeCurrency = DEFAULT_HOME_CURRENCY,
): ComputedAllowance {
  const base =
    category.allowance_amount !== null &&
    Number.isFinite(category.allowance_amount) &&
    category.allowance_amount >= 0
      ? category.allowance_amount
      : null;

  switch (category.allowance_mode) {
    case 'none':
      return { target: null, uncomputed: false, formulaLabel: null };
    case 'flat':
      return {
        target: base !== null ? roundCents(base) : 0,
        uncomputed: false,
        formulaLabel: base !== null ? `${formatCurrency(base, homeCurrency)} flat` : null,
      };
    case 'per_day':
      if (base === null) return { target: 0, uncomputed: false, formulaLabel: null };
      if (derived.duration_days === null) {
        return {
          target: null,
          uncomputed: true,
          formulaLabel: `${formatCurrency(base, homeCurrency)}/day (dates TBD)`,
        };
      }
      return {
        target: roundCents(base * derived.duration_days),
        uncomputed: false,
        formulaLabel: `${formatCurrency(base, homeCurrency)}/day × ${derived.duration_days}d`,
      };
    case 'per_night':
      if (base === null) return { target: 0, uncomputed: false, formulaLabel: null };
      if (derived.nights === null) {
        return {
          target: null,
          uncomputed: true,
          formulaLabel: `${formatCurrency(base, homeCurrency)}/night (dates TBD)`,
        };
      }
      return {
        target: roundCents(base * derived.nights),
        uncomputed: false,
        formulaLabel: `${formatCurrency(base, homeCurrency)}/night × ${derived.nights}n`,
      };
    case 'per_person_day': {
      if (base === null) return { target: 0, uncomputed: false, formulaLabel: null };
      const people = Math.max(1, derived.people);
      if (derived.duration_days === null) {
        return {
          target: null,
          uncomputed: true,
          formulaLabel: `${formatCurrency(base, homeCurrency)}/person/day (dates TBD)`,
        };
      }
      return {
        target: roundCents(base * people * derived.duration_days),
        uncomputed: false,
        formulaLabel: `${formatCurrency(base, homeCurrency)} × ${people}p × ${derived.duration_days}d`,
      };
    }
  }
}

export function computeBudgetSummary(
  categories: BudgetCategory[],
  expenses: Expense[],
  trip: Pick<BudgetTripContext, 'start' | 'home_currency' | 'exchange_rates'>,
  derived: DerivedVariables,
  todayIso?: string,
): TripBudgetSummary {
  const homeCurrency = normalizeCurrency(trip.home_currency);
  const rates = trip.exchange_rates ?? {};
  const sortedCategories = [...categories].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  );

  const expensesByCategory = new Map<string, Expense[]>();
  for (const exp of expenses) {
    const list = expensesByCategory.get(exp.category) ?? [];
    list.push(exp);
    expensesByCategory.set(exp.category, list);
  }

  const globalMissing = new Set<string>();
  const catSummaries: CategoryBudgetSummary[] = [];

  let projectedTotal = 0;
  let bookedTotal = 0;
  let spentTotal = 0;

  for (const category of sortedCategories) {
    const allowance = computeCategoryAllowance(category, derived, homeCurrency);
    const catExpenses = expensesByCategory.get(category.id) ?? [];
    const catMissing = new Set<string>();

    let estimated = 0;
    let booked = 0;
    let spent = 0;

    for (const exp of catExpenses) {
      const resolved = resolveExpenseHomeAmount(exp, homeCurrency, rates);
      if (resolved.amount === null) {
        const curr = normalizeCurrency(exp.currency, homeCurrency);
        catMissing.add(curr);
        globalMissing.add(curr);
        continue;
      }
      if (exp.status === 'estimated') estimated += resolved.amount;
      else if (exp.status === 'booked') booked += resolved.amount;
      else spent += resolved.amount;
    }

    estimated = roundCents(estimated);
    booked = roundCents(booked);
    spent = roundCents(spent);

    const committed = roundCents(booked + spent);
    const discreteTotal = roundCents(estimated + booked + spent);
    const hasAllowanceTarget = category.allowance_mode !== 'none' && allowance.target !== null;

    const target = hasAllowanceTarget ? allowance.target! : discreteTotal;
    const projected = hasAllowanceTarget ? Math.max(target, discreteTotal) : discreteTotal;
    const remaining = roundCents(target - committed);
    const overBudget = hasAllowanceTarget && committed > target;

    projectedTotal += projected;
    bookedTotal += booked;
    spentTotal += spent;

    catSummaries.push({
      category,
      allowance,
      estimated,
      booked,
      spent,
      committed,
      target,
      projected,
      remaining,
      overBudget,
      expenseCount: catExpenses.length,
      missingRateCurrencies: [...catMissing].sort(),
    });
  }

  projectedTotal = roundCents(projectedTotal);
  bookedTotal = roundCents(bookedTotal);
  spentTotal = roundCents(spentTotal);
  const bookedAndSpent = roundCents(bookedTotal + spentTotal);
  const remainingToPay = roundCents(Math.max(0, projectedTotal - bookedAndSpent));

  let monthlySavingsPace: number | null = null;
  let monthsUntilDeparture: number | null = null;

  const refToday = todayIso ?? new Date().toISOString().slice(0, 10);
  const startTs = parseIsoDateUtc(trip.start);
  const todayTs = parseIsoDateUtc(refToday);
  if (startTs !== null && todayTs !== null && startTs > todayTs) {
    const daysUntil = (startTs - todayTs) / MS_PER_DAY;
    monthsUntilDeparture = Math.max(1, Math.round((daysUntil / DAYS_PER_MONTH) * 10) / 10);
    monthlySavingsPace = roundCents(remainingToPay / Math.max(1, daysUntil / DAYS_PER_MONTH));
  }

  return {
    homeCurrency,
    categories: catSummaries,
    projectedTotal,
    bookedTotal,
    spentTotal,
    bookedAndSpent,
    remainingToPay,
    monthlySavingsPace,
    monthsUntilDeparture,
    missingRateCurrencies: [...globalMissing].sort(),
  };
}

export function mapPlaceCategoryToBudgetName(placeCategory: PlaceCategory): string {
  switch (placeCategory) {
    case 'lodging':
      return 'Lodging';
    case 'restaurant':
      return 'Food & Drink';
    case 'activity':
    case 'park':
      return 'Activities';
    case 'shop':
      return 'Shopping';
    case 'tip':
    case 'other':
    default:
      return 'Other';
  }
}

export function buildSpotExpenseDraft(
  place: Destination,
  visit: Visit,
  categories: BudgetCategory[],
  derived: DerivedVariables,
  homeCurrency = DEFAULT_HOME_CURRENCY,
): SpotExpenseDraft | null {
  if (
    place.estimated_cost === null ||
    !Number.isFinite(place.estimated_cost) ||
    place.estimated_cost <= 0
  ) {
    return null;
  }

  const unit = place.estimated_cost_unit ?? 'total';
  let multiplier = 1;
  let scaleNote = '';

  if (unit === 'per_person') {
    multiplier = Math.max(1, derived.people);
    scaleNote = `${formatCurrency(place.estimated_cost, place.estimated_cost_currency || homeCurrency)}/person × ${multiplier}`;
  } else if (unit === 'per_night') {
    multiplier = 1;
    scaleNote = `${formatCurrency(place.estimated_cost, place.estimated_cost_currency || homeCurrency)}/night × 1`;
  }

  const suggestedCategoryName = mapPlaceCategoryToBudgetName(place.category);
  const matchedCategory =
    categories.find((c) => c.name.toLowerCase() === suggestedCategoryName.toLowerCase()) ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0] ??
    null;

  return {
    title: place.name,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status: 'estimated',
    amount: roundCents(place.estimated_cost * multiplier),
    currency: normalizeCurrency(place.estimated_cost_currency, homeCurrency),
    visit: visit.id,
    date: visit.date,
    notes: scaleNote ? `Promoted from Place (${scaleNote})` : 'Promoted from Place estimate',
  };
}

export function buildLodgingExpenseDraft(
  lodging: Lodging,
  categories: BudgetCategory[],
  homeCurrency = DEFAULT_HOME_CURRENCY,
): LodgingExpenseDraft | null {
  if (
    lodging.estimated_cost === null ||
    !Number.isFinite(lodging.estimated_cost) ||
    lodging.estimated_cost <= 0
  ) {
    return null;
  }

  const suggestedCategoryName = 'Lodging';
  const matchedCategory =
    categories.find((c) => c.name.toLowerCase() === 'lodging') ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0] ??
    null;

  const nights = computeLodgingNights(lodging);
  const status: ExpenseStatus =
    lodging.status === 'stayed'
      ? 'spent'
      : lodging.status === 'booked'
        ? 'booked'
        : 'estimated';

  return {
    title: lodging.name,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status,
    amount: roundCents(lodging.estimated_cost),
    currency: normalizeCurrency(lodging.currency, homeCurrency),
    lodging: lodging.id,
    date: lodging.check_in || null,
    notes:
      nights > 0
        ? `Lodging (${lodging.check_in} → ${lodging.check_out}, ${nights} night${nights === 1 ? '' : 's'})`
        : 'Promoted from Lodging',
  };
}

export function buildLodgingSplitExpenseDrafts(
  lodging: Lodging,
  depositAmount: number,
  depositStatus: ExpenseStatus,
  categories: BudgetCategory[],
  homeCurrency = DEFAULT_HOME_CURRENCY,
  depositDate: string | null = null,
): [LodgingExpenseDraft, LodgingExpenseDraft] | null {
  if (
    lodging.estimated_cost === null ||
    !Number.isFinite(lodging.estimated_cost) ||
    lodging.estimated_cost <= 0 ||
    !Number.isFinite(depositAmount) ||
    depositAmount <= 0 ||
    depositAmount >= lodging.estimated_cost
  ) {
    return null;
  }

  const suggestedCategoryName = 'Lodging';
  const matchedCategory =
    categories.find((c) => c.name.toLowerCase() === 'lodging') ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0] ??
    null;

  const currency = normalizeCurrency(lodging.currency, homeCurrency);
  const dep = roundCents(depositAmount);
  const bal = roundCents(lodging.estimated_cost - dep);
  const spanLabel =
    lodging.check_in && lodging.check_out
      ? ` (${lodging.check_in} → ${lodging.check_out})`
      : '';

  const balanceStatus: ExpenseStatus =
    lodging.status === 'stayed'
      ? 'spent'
      : lodging.status === 'booked'
        ? 'booked'
        : 'estimated';

  const depositDraft: LodgingExpenseDraft = {
    title: `${lodging.name} – Deposit`,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status: depositStatus,
    amount: dep,
    currency,
    lodging: lodging.id,
    date: depositDate || null,
    notes: `Lodging deposit${spanLabel}`,
  };

  const balanceDraft: LodgingExpenseDraft = {
    title: `${lodging.name} – Balance`,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status: balanceStatus,
    amount: bal,
    currency,
    lodging: lodging.id,
    date: lodging.check_in || null,
    notes: `Remaining lodging balance due at check-in${spanLabel}`,
  };

  return [depositDraft, balanceDraft];
}

export function buildLodgingBalanceExpenseDraft(
  lodging: Lodging,
  alreadyBudgetedAmount: number,
  categories: BudgetCategory[],
  homeCurrency = DEFAULT_HOME_CURRENCY,
): LodgingExpenseDraft | null {
  if (
    lodging.estimated_cost === null ||
    !Number.isFinite(lodging.estimated_cost) ||
    lodging.estimated_cost <= 0
  ) {
    return null;
  }
  const remaining = roundCents(lodging.estimated_cost - Math.max(0, alreadyBudgetedAmount));
  if (remaining <= 0) return null;

  const suggestedCategoryName = 'Lodging';
  const matchedCategory =
    categories.find((c) => c.name.toLowerCase() === 'lodging') ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0] ??
    null;

  const balanceStatus: ExpenseStatus =
    lodging.status === 'stayed'
      ? 'spent'
      : lodging.status === 'booked'
        ? 'booked'
        : 'estimated';

  return {
    title: `${lodging.name} – Balance`,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status: balanceStatus,
    amount: remaining,
    currency: normalizeCurrency(lodging.currency, homeCurrency),
    lodging: lodging.id,
    date: lodging.check_in || null,
    notes: `Remaining lodging balance (${lodging.check_in} → ${lodging.check_out})`,
  };
}

export function buildTransitExpenseDraft(
  transit: Transit,
  categories: BudgetCategory[],
  homeCurrency = DEFAULT_HOME_CURRENCY,
): TransitExpenseDraft | null {
  if (
    transit.estimated_cost === null ||
    !Number.isFinite(transit.estimated_cost) ||
    transit.estimated_cost <= 0
  ) {
    return null;
  }

  const suggestedCategoryName = 'Transport';
  const matchedCategory =
    categories.find((c) => c.name.toLowerCase() === 'transport') ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0] ??
    null;

  const status: ExpenseStatus =
    transit.status === 'completed'
      ? 'spent'
      : transit.status === 'booked'
        ? 'booked'
        : 'estimated';

  return {
    title: transit.title,
    categoryId: matchedCategory?.id ?? null,
    suggestedCategoryName,
    status,
    amount: roundCents(transit.estimated_cost),
    currency: normalizeCurrency(transit.currency, homeCurrency),
    transit: transit.id,
    date: transit.departure_date,
    notes: transit.reference_number
      ? `Transit (${transit.mode}) · Ref: ${transit.reference_number}`
      : `Promoted from Transit (${transit.mode})`,
  };
}

export function computePastDestinationSpend(
  currentTrip: Pick<BudgetTripContext, 'id' | 'destinations'>,
  allTrips: BudgetTripContext[],
  allCategories: BudgetCategory[],
  allExpenses: Expense[],
  allVisits: Visit[] = [],
): PastTripSpendSummary[] {
  const destIdsForTrip = (tripId: string, fallback?: string[]): Set<string> => {
    const s = new Set<string>(fallback ?? []);
    for (const v of allVisits) {
      if (v.trip === tripId) s.add(v.destination);
    }
    return s;
  };

  const destSet = destIdsForTrip(currentTrip.id, currentTrip.destinations);
  if (destSet.size === 0) return [];

  const candidateTrips = allTrips
    .filter((t) => {
      if (t.id === currentTrip.id) return false;
      const otherDests = destIdsForTrip(t.id, t.destinations);
      for (const d of otherDests) {
        if (destSet.has(d)) return true;
      }
      return false;
    })
    .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));

  const catNameById = new Map(allCategories.map((c) => [c.id, c.name]));
  const summaries: PastTripSpendSummary[] = [];

  for (const trip of candidateTrips) {
    const tripExpenses = allExpenses.filter(
      (e) => e.trip === trip.id && (e.status === 'spent' || e.status === 'booked'),
    );
    if (tripExpenses.length === 0) continue;

    const homeCurrency = normalizeCurrency(trip.home_currency);
    const rates = trip.exchange_rates ?? {};
    const byCat = new Map<string, { spent: number; booked: number }>();

    for (const exp of tripExpenses) {
      const resolved = resolveExpenseHomeAmount(exp, homeCurrency, rates);
      if (resolved.amount === null) continue;
      const catName = catNameById.get(exp.category) ?? 'Other';
      const entry = byCat.get(catName) ?? { spent: 0, booked: 0 };
      if (exp.status === 'spent') entry.spent += resolved.amount;
      else entry.booked += resolved.amount;
      byCat.set(catName, entry);
    }

    const categories: PastTripCategorySpend[] = [...byCat.entries()]
      .map(([categoryName, vals]) => ({
        categoryName,
        spent: roundCents(vals.spent),
        booked: roundCents(vals.booked),
        actualTotal: roundCents(vals.spent + vals.booked),
      }))
      .filter((c) => c.actualTotal > 0)
      .sort((a, b) => b.actualTotal - a.actualTotal);

    if (categories.length === 0) continue;

    const totalActual = roundCents(categories.reduce((sum, c) => sum + c.actualTotal, 0));
    const startTs = parseIsoDateUtc(trip.start);
    const endTs = parseIsoDateUtc(trip.end);
    const durationDays =
      startTs !== null && endTs !== null && endTs >= startTs
        ? Math.round((endTs - startTs) / MS_PER_DAY) + 1
        : null;

    summaries.push({
      tripId: trip.id,
      tripName: trip.name,
      start: trip.start,
      end: trip.end,
      durationDays,
      homeCurrency,
      totalActual,
      perDayAverage: durationDays ? roundCents(totalActual / durationDays) : null,
      categories,
    });
  }

  return summaries;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportExpensesToCsv(
  expenses: Expense[],
  categoriesById: Map<string, BudgetCategory>,
  visitNamesById: Map<string, string>,
  homeCurrency: string,
  exchangeRates: TripExchangeRates = {},
): string {
  const home = normalizeCurrency(homeCurrency);
  const header = [
    'Date',
    'Title',
    'Category',
    'Status',
    'Amount',
    'Currency',
    `Home Amount (${home})`,
    'Conversion Source',
    'Linked Visit',
    'Notes',
  ];

  const sorted = [...expenses].sort(
    (a, b) => (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99') || a.title.localeCompare(b.title),
  );

  const rows = [header.map(escapeCsvCell).join(',')];
  for (const exp of sorted) {
    const resolved = resolveExpenseHomeAmount(exp, home, exchangeRates);
    const catName = categoriesById.get(exp.category)?.name ?? '';
    const visitName = exp.visit ? (visitNamesById.get(exp.visit) ?? '') : '';
    rows.push(
      [
        exp.date ?? '',
        exp.title,
        catName,
        exp.status,
        exp.amount.toFixed(2),
        normalizeCurrency(exp.currency, home),
        resolved.amount !== null ? resolved.amount.toFixed(2) : '',
        resolved.source,
        visitName,
        exp.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return rows.join('\r\n');
}
