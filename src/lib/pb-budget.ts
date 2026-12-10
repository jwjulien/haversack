import type { RecordModel } from 'pocketbase';
import {
  DEFAULT_BUDGET_CATEGORIES,
  DEFAULT_HOME_CURRENCY,
  type AllowanceMode,
  type BudgetCategory,
  type Expense,
  type ExpenseStatus,
} from '@/engine';
import { preparePhotoForUpload } from './pb-journal';
import { pb } from './pocketbase';

const ALLOWANCE_MODES: readonly AllowanceMode[] = [
  'none',
  'flat',
  'per_day',
  'per_night',
  'per_person_day',
];

const EXPENSE_STATUSES: readonly ExpenseStatus[] = ['estimated', 'booked', 'spent'];

function mapBudgetCategory(rec: RecordModel): BudgetCategory {
  const mode = ALLOWANCE_MODES.includes(rec.allowance_mode as AllowanceMode)
    ? (rec.allowance_mode as AllowanceMode)
    : 'none';
  const rawAmt = typeof rec.allowance_amount === 'number' ? rec.allowance_amount : null;
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    name: String(rec.name ?? ''),
    allowance_mode: mode,
    allowance_amount: mode === 'none' ? null : rawAmt !== null && rawAmt >= 0 ? rawAmt : 0,
    sort_order: typeof rec.sort_order === 'number' ? rec.sort_order : 0,
  };
}

function mapExpense(rec: RecordModel): Expense {
  const status = EXPENSE_STATUSES.includes(rec.status as ExpenseStatus)
    ? (rec.status as ExpenseStatus)
    : 'estimated';
  const rawHome = typeof rec.home_amount === 'number' ? rec.home_amount : 0;
  const receipts = Array.isArray(rec.receipts)
    ? rec.receipts.map(String).filter(Boolean)
    : typeof rec.receipts === 'string' && rec.receipts
      ? [rec.receipts]
      : [];

  return {
    id: rec.id,
    collectionId: rec.collectionId,
    collectionName: rec.collectionName,
    trip: String(rec.trip ?? ''),
    category: String(rec.category ?? ''),
    visit: typeof rec.visit === 'string' && rec.visit ? rec.visit : null,
    lodging: typeof rec.lodging === 'string' && rec.lodging ? rec.lodging : null,
    transit: typeof rec.transit === 'string' && rec.transit ? rec.transit : null,
    title: String(rec.title ?? ''),
    status,
    amount: typeof rec.amount === 'number' && Number.isFinite(rec.amount) ? rec.amount : 0,
    currency:
      typeof rec.currency === 'string' && rec.currency.trim()
        ? rec.currency.trim().toUpperCase()
        : DEFAULT_HOME_CURRENCY,
    home_amount: rawHome > 0 ? rawHome : null,
    date: typeof rec.date === 'string' && rec.date ? rec.date : null,
    receipts,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

export async function listBudgetCategories(tripId?: string): Promise<BudgetCategory[]> {
  const recs = await pb.collection('budget_categories').getFullList({
    ...(tripId ? { filter: `trip = "${tripId}"` } : {}),
    sort: 'sort_order,name',
    requestKey: null,
  });
  return recs.map(mapBudgetCategory);
}

export async function createBudgetCategory(
  payload: Omit<BudgetCategory, 'id'>,
): Promise<BudgetCategory> {
  const name = payload.name.trim();
  if (!name) throw new Error('Category name is required.');
  const rec = await pb.collection('budget_categories').create(
    {
      trip: payload.trip,
      name,
      allowance_mode: payload.allowance_mode,
      allowance_amount:
        payload.allowance_mode === 'none' ? 0 : Math.max(0, payload.allowance_amount ?? 0),
      sort_order: payload.sort_order,
    },
    { requestKey: null },
  );
  return mapBudgetCategory(rec);
}

export async function updateBudgetCategory(
  id: string,
  patch: Partial<Omit<BudgetCategory, 'id' | 'trip'>>,
): Promise<BudgetCategory> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error('Category name cannot be empty.');
    body.name = trimmed;
  }
  if (patch.allowance_mode !== undefined) {
    body.allowance_mode = patch.allowance_mode;
    if (patch.allowance_mode === 'none') {
      body.allowance_amount = 0;
    }
  }
  if (patch.allowance_amount !== undefined) {
    body.allowance_amount = Math.max(0, patch.allowance_amount ?? 0);
  }
  if (patch.sort_order !== undefined) body.sort_order = patch.sort_order;

  const rec = await pb.collection('budget_categories').update(id, body, { requestKey: null });
  return mapBudgetCategory(rec);
}

export async function deleteBudgetCategory(id: string): Promise<void> {
  await pb.collection('budget_categories').delete(id, { requestKey: null });
}

export async function seedDefaultBudgetCategories(tripId: string): Promise<BudgetCategory[]> {
  const existing = await listBudgetCategories(tripId);
  if (existing.length > 0) return existing;

  const created: BudgetCategory[] = [];
  for (let i = 0; i < DEFAULT_BUDGET_CATEGORIES.length; i++) {
    const cat = await createBudgetCategory({
      trip: tripId,
      name: DEFAULT_BUDGET_CATEGORIES[i],
      allowance_mode: 'none',
      allowance_amount: null,
      sort_order: i + 1,
    });
    created.push(cat);
  }
  return created;
}

export async function listExpenses(tripId?: string): Promise<Expense[]> {
  const recs = await pb.collection('expenses').getFullList({
    ...(tripId ? { filter: `trip = "${tripId}"` } : {}),
    sort: '-date,-created',
    requestKey: null,
  });
  return recs.map(mapExpense);
}

export interface CreateExpensePayload {
  trip: string;
  category: string;
  visit: string | null;
  lodging?: string | null;
  transit?: string | null;
  title: string;
  status: ExpenseStatus;
  amount: number;
  currency: string;
  home_amount: number | null;
  date: string | null;
  notes: string;
}

export async function createExpense(payload: CreateExpensePayload): Promise<Expense> {
  const title = payload.title.trim();
  if (!title) throw new Error('Expense title is required.');
  if (!payload.category) throw new Error('Budget category is required.');
  if (!Number.isFinite(payload.amount) || payload.amount < 0) {
    throw new Error('Expense amount must be zero or positive.');
  }

  const rec = await pb.collection('expenses').create(
    {
      trip: payload.trip,
      category: payload.category,
      visit: payload.visit ?? '',
      lodging: payload.lodging ?? '',
      transit: payload.transit ?? '',
      title,
      status: payload.status,
      amount: payload.amount,
      currency: payload.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
      home_amount: payload.home_amount && payload.home_amount > 0 ? payload.home_amount : 0,
      date: payload.date ?? '',
      notes: payload.notes.trim(),
    },
    { requestKey: null },
  );
  return mapExpense(rec);
}

export async function updateExpense(
  id: string,
  patch: Partial<Omit<CreateExpensePayload, 'trip'>>,
): Promise<Expense> {
  const body: Record<string, unknown> = {};
  if (patch.category !== undefined) body.category = patch.category;
  if (patch.visit !== undefined) body.visit = patch.visit ?? '';
  if (patch.lodging !== undefined) body.lodging = patch.lodging ?? '';
  if (patch.transit !== undefined) body.transit = patch.transit ?? '';
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) throw new Error('Expense title cannot be empty.');
    body.title = trimmed;
  }
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.amount !== undefined) body.amount = Math.max(0, patch.amount);
  if (patch.currency !== undefined) {
    body.currency = patch.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY;
  }
  if (patch.home_amount !== undefined) {
    body.home_amount = patch.home_amount && patch.home_amount > 0 ? patch.home_amount : 0;
  }
  if (patch.date !== undefined) body.date = patch.date ?? '';
  if (patch.notes !== undefined) body.notes = patch.notes.trim();

  const rec = await pb.collection('expenses').update(id, body, { requestKey: null });
  return mapExpense(rec);
}

export async function deleteExpense(id: string): Promise<void> {
  await pb.collection('expenses').delete(id, { requestKey: null });
}

export async function uploadExpenseReceipts(expenseId: string, files: File[]): Promise<Expense> {
  if (files.length === 0) {
    const rec = await pb.collection('expenses').getOne(expenseId, { requestKey: null });
    return mapExpense(rec);
  }
  const form = new FormData();
  for (const file of files) {
    const prepared =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
        ? file
        : await preparePhotoForUpload(file, 2048);
    form.append('receipts+', prepared);
  }
  const rec = await pb.collection('expenses').update(expenseId, form, { requestKey: null });
  return mapExpense(rec);
}

export async function removeExpenseReceipt(expenseId: string, filename: string): Promise<Expense> {
  const rec = await pb.collection('expenses').update(
    expenseId,
    { 'receipts-': [filename] },
    { requestKey: null },
  );
  return mapExpense(rec);
}

export function getReceiptUrl(
  expense: Pick<Expense, 'id' | 'collectionId' | 'collectionName'>,
  filename: string,
  token: string,
  thumb?: '300x300' | '1200x0',
): string {
  return pb.files.getURL(
    {
      id: expense.id,
      collectionId: expense.collectionId || 'expenses',
      collectionName: expense.collectionName || 'expenses',
    },
    filename,
    {
      token,
      ...(thumb ? { thumb } : {}),
    },
  );
}

export function isPdfReceipt(filename: string): boolean {
  return filename.toLowerCase().endsWith('.pdf');
}
