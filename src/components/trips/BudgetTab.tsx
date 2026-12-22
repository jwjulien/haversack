import { A } from '@solidjs/router';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Paperclip,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { TripDatePicker } from '@/components/TripDatePicker';
import {
  computeBudgetSummary,
  computeDerivedVariables,
  computePastDestinationSpend,
  destinationHref,
  exportExpensesToCsv,
  formatCurrency,
  formatMoneyInput,
  getCurrencySymbol,
  nextExpenseStatus,
  normalizeCurrency,
  parseMoneyInput,
  resolveExpenseHomeAmount,
  type AllowanceMode,
  type BudgetCategory,
  type Destination,
  type Expense,
  type ExpenseStatus,
  type Lodging,
  type PastTripSpendSummary,
  type Transit,
  type Visit,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { enqueueExpense } from '@/lib/offline-sync';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import {
  createBudgetCategory,
  createExpense,
  deleteBudgetCategory,
  deleteExpense,
  getReceiptUrl,
  isPdfReceipt,
  removeExpenseReceipt,
  seedDefaultBudgetCategories,
  updateBudgetCategory,
  updateExpense,
  uploadExpenseReceipts,
} from '@/lib/pb-budget';
import { updateTrip, type TripRecord } from '@/lib/pb-trips';

export interface BudgetTabProps {
  trip: TripRecord;
  allTrips: TripRecord[];
  categories: BudgetCategory[];
  expenses: Expense[];
  allCategories: BudgetCategory[];
  allExpenses: Expense[];
  visits: Visit[];
  allVisits?: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  destinations: Destination[];
  fileToken: string;
  pendingIds?: Set<string>;
  onRefresh: () => Promise<void>;
}

const ALLOWANCE_LABELS: Record<AllowanceMode, string> = {
  none: 'Sum discrete expenses',
  flat: 'Flat amount',
  per_day: 'Per day',
  per_night: 'Per night',
  per_person_day: 'Per person / day',
};

const STATUS_LABELS: Record<ExpenseStatus, string> = {
  estimated: 'Estimated',
  booked: 'Booked',
  spent: 'Spent',
};

const COMMON_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'MXN', 'JPY', 'AUD', 'CHF', 'NZD', 'ISK'];

export function BudgetTab(props: BudgetTabProps) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [seededTripId, setSeededTripId] = createSignal<string | null>(null);

  // Past spend collapsible
  const [pastSpendOpen, setPastSpendOpen] = createSignal(false);

  // Currency & rates editor
  const [showRatesEditor, setShowRatesEditor] = createSignal(false);
  const [homeCurrencyDraft, setHomeCurrencyDraft] = createSignal(props.trip.home_currency || 'USD');
  const [newRateCode, setNewRateCode] = createSignal('GBP');
  const [newRateValue, setNewRateValue] = createSignal('');

  // Category editor
  const [editingCatId, setEditingCatId] = createSignal<string | 'new' | null>(null);
  const [catName, setCatName] = createSignal('');
  const [catMode, setCatMode] = createSignal<AllowanceMode>('none');
  const [catAmount, setCatAmount] = createSignal('');
  let catNameInput: HTMLInputElement | undefined;

  // Expense filter
  const [filterCatId, setFilterCatId] = createSignal<string>('all');
  const [filterStatus, setFilterStatus] = createSignal<ExpenseStatus | 'all'>('all');

  // Expense editor
  const [editingExpId, setEditingExpId] = createSignal<string | 'new' | null>(null);
  const [expTitle, setExpTitle] = createSignal('');
  const [expCategory, setExpCategory] = createSignal('');
  const [expStatus, setExpStatus] = createSignal<ExpenseStatus>('estimated');
  const [expAmount, setExpAmount] = createSignal('');
  const [expCurrency, setExpCurrency] = createSignal(props.trip.home_currency || 'USD');
  const [expHomeAmount, setExpHomeAmount] = createSignal('');
  const [expDate, setExpDate] = createSignal('');
  const [expVisit, setExpVisit] = createSignal('');
  const [expLodging, setExpLodging] = createSignal('');
  const [expTransit, setExpTransit] = createSignal('');
  const [expNotes, setExpNotes] = createSignal('');
  const [pendingFiles, setPendingFiles] = createSignal<File[]>([]);
  let expTitleInput: HTMLInputElement | undefined;

  // Receipt lightbox modal for images
  const [previewReceipt, setPreviewReceipt] = createSignal<{
    url: string;
    title: string;
    filename: string;
  } | null>(null);

  // Auto-seed default categories on first open if trip has none (online only)
  createEffect(() => {
    const tripId = props.trip.id;
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (online && props.categories.length === 0 && seededTripId() !== tripId && !busy()) {
      setSeededTripId(tripId);
      setBusy(true);
      void seedDefaultBudgetCategories(tripId)
        .then(() => props.onRefresh())
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Failed to initialize budget categories.');
        })
        .finally(() => setBusy(false));
    }
  });

  const derived = createMemo(() =>
    computeDerivedVariables(
      { start: props.trip.start, end: props.trip.end, members: props.trip.members },
      props.trip.answers,
    ),
  );

  const summary = createMemo(() =>
    computeBudgetSummary(props.categories, props.expenses, props.trip, derived()),
  );

  const pastSpends = createMemo(() =>
    computePastDestinationSpend(
      props.trip,
      props.allTrips,
      props.allCategories,
      props.allExpenses,
      props.allVisits ?? props.visits,
    ),
  );

  const categoriesById = createMemo(() => new Map(props.categories.map((c) => [c.id, c])));
  const destinationsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));
  const visitsById = createMemo(() => new Map(props.visits.map((v) => [v.id, v])));
  const lodgingsById = createMemo(() => new Map(props.lodgings.map((l) => [l.id, l])));
  const transitsById = createMemo(() => new Map(props.transits.map((t) => [t.id, t])));
  const visitNamesById = createMemo(() => {
    const map = new Map<string, string>();
    const dMap = destinationsById();
    for (const v of props.visits) {
      const placeName = dMap.get(v.destination)?.name ?? 'Visit';
      map.set(v.id, v.date ? `${placeName} (${v.date})` : placeName);
    }
    return map;
  });

  const filteredExpenses = createMemo(() => {
    const catFilter = filterCatId();
    const statusFilter = filterStatus();
    return props.expenses
      .filter((e) => (catFilter === 'all' ? true : e.category === catFilter))
      .filter((e) => (statusFilter === 'all' ? true : e.status === statusFilter))
      .sort(
        (a, b) =>
          (b.date ?? '').localeCompare(a.date ?? '') || a.title.localeCompare(b.title),
      );
  });

  const editingExpenseRecord = createMemo(() => {
    const id = editingExpId();
    if (!id || id === 'new') return null;
    return props.expenses.find((e) => e.id === id) ?? null;
  });

  const isForeignDraft = createMemo(
    () => normalizeCurrency(expCurrency(), summary().homeCurrency) !== summary().homeCurrency,
  );

  const currencyChoices = createMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (code: string) => {
      const norm = normalizeCurrency(code, '');
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        ordered.push(norm);
      }
    };
    add(summary().homeCurrency);
    for (const code of Object.keys(props.trip.exchange_rates)) add(code);
    add(expCurrency());
    for (const code of COMMON_CURRENCIES) add(code);
    return ordered;
  });

  const draftRatePreview = createMemo(() => {
    const amt = parseMoneyInput(expAmount());
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const manualHome = parseMoneyInput(expHomeAmount());
    return resolveExpenseHomeAmount(
      {
        amount: amt,
        currency: expCurrency(),
        home_amount: Number.isFinite(manualHome) && manualHome > 0 ? manualHome : null,
      },
      summary().homeCurrency,
      props.trip.exchange_rates,
    );
  });

  // --- Currency & exchange rate handlers ---
  const handleSaveHomeCurrency = async () => {
    const next = normalizeCurrency(homeCurrencyDraft());
    if (next === summary().homeCurrency) return;
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, { home_currency: next });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update home currency.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRate = async (e: SubmitEvent) => {
    e.preventDefault();
    const code = normalizeCurrency(newRateCode(), '');
    const rate = Number(newRateValue());
    if (!code || code === summary().homeCurrency) {
      setError('Enter a foreign 3-letter currency code (e.g. GBP, EUR).');
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('Exchange rate must be a positive number.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, {
        exchange_rates: {
          ...props.trip.exchange_rates,
          [code]: rate,
        },
      });
      setNewRateValue('');
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save exchange rate.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRate = async (code: string) => {
    setError(null);
    setBusy(true);
    try {
      const next = { ...props.trip.exchange_rates };
      delete next[code];
      await updateTrip(props.trip.id, { exchange_rates: next });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove exchange rate.');
    } finally {
      setBusy(false);
    }
  };

  // --- Past spend seeding ---
  const handleSeedFromPastTrip = async (past: PastTripSpendSummary) => {
    setError(null);
    setBusy(true);
    try {
      const existingByLower = new Map(
        props.categories.map((c) => [c.name.trim().toLowerCase(), c]),
      );
      let nextOrder =
        props.categories.reduce((max, c) => Math.max(max, c.sort_order), 0) + 1;

      for (const item of past.categories) {
        const match = existingByLower.get(item.categoryName.trim().toLowerCase());
        if (match) {
          await updateBudgetCategory(match.id, {
            allowance_mode: 'flat',
            allowance_amount: item.actualTotal,
          });
        } else {
          await createBudgetCategory({
            trip: props.trip.id,
            name: item.categoryName,
            allowance_mode: 'flat',
            allowance_amount: item.actualTotal,
            sort_order: nextOrder++,
          });
        }
      }
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed budget from past trip.');
    } finally {
      setBusy(false);
    }
  };

  // --- Category CRUD ---
  const catDirty = createFormDirtyTracker(() => ({
    name: catName(),
    mode: catMode(),
    amount: catAmount(),
  }));

  const closeCategoryEditor = () => {
    setEditingCatId(null);
    catDirty.clearBaseline();
  };

  const openNewCategory = () => {
    guardNavigation(() => {
      setEditingCatId('new');
      setCatName('');
      setCatMode('none');
      setCatAmount('');
      catDirty.captureBaseline();
      focusField(catNameInput);
    });
  };

  const openEditCategory = (cat: BudgetCategory) => {
    guardNavigation(() => {
      setEditingCatId(cat.id);
      setCatName(cat.name);
      setCatMode(cat.allowance_mode);
      setCatAmount(cat.allowance_amount !== null ? cat.allowance_amount.toFixed(2) : '');
      catDirty.captureBaseline();
      focusField(catNameInput);
    });
  };

  const saveCategory = async (): Promise<boolean> => {
    const id = editingCatId();
    if (!id) return true;
    setError(null);
    if (!catName().trim()) {
      setError('Category name is required.');
      return false;
    }
    setBusy(true);
    try {
      const amountNum = catMode() === 'none' ? null : parseMoneyInput(catAmount() || '0');
      if (catMode() !== 'none' && (!Number.isFinite(amountNum) || (amountNum ?? 0) < 0)) {
        setError('Allowance amount must be zero or positive.');
        return false;
      }
      if (id === 'new') {
        const nextOrder =
          props.categories.reduce((max, c) => Math.max(max, c.sort_order), 0) + 1;
        await createBudgetCategory({
          trip: props.trip.id,
          name: catName(),
          allowance_mode: catMode(),
          allowance_amount: amountNum,
          sort_order: nextOrder,
        });
      } else {
        await updateBudgetCategory(id, {
          name: catName(),
          allowance_mode: catMode(),
          allowance_amount: amountNum,
        });
      }
      closeCategoryEditor();
      await props.onRefresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveCategory();
  };

  registerUnsavedForm({
    label: () => (editingCatId() === 'new' ? 'Add Budget Category' : 'Edit Budget Category'),
    isDirty: () => editingCatId() !== null && catDirty.isDirty(),
    save: saveCategory,
    discard: closeCategoryEditor,
  });

  const handleDeleteCategory = async (cat: BudgetCategory, expenseCount: number) => {
    if (expenseCount > 0) {
      setError(
        `Move or delete the ${expenseCount} expense(s) in "${cat.name}" before removing the category.`,
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteBudgetCategory(cat.id);
      if (editingCatId() === cat.id) setEditingCatId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete category.');
    } finally {
      setBusy(false);
    }
  };

  // --- Expense CRUD ---
  const expDirty = createFormDirtyTracker(() => ({
    title: expTitle(),
    category: expCategory(),
    status: expStatus(),
    amount: expAmount(),
    currency: expCurrency(),
    homeAmount: expHomeAmount(),
    date: expDate(),
    visit: expVisit(),
    lodging: expLodging(),
    transit: expTransit(),
    notes: expNotes(),
    pendingFiles: pendingFiles().map((f) => f.name),
  }));

  const closeExpenseEditor = () => {
    setEditingExpId(null);
    setPendingFiles([]);
    expDirty.clearBaseline();
  };

  const openNewExpense = (presetCategoryId?: string) => {
    guardNavigation(() => {
      setEditingExpId('new');
      setExpTitle('');
      setExpCategory(
        presetCategoryId ||
          (filterCatId() !== 'all' ? filterCatId() : props.categories[0]?.id ?? ''),
      );
      setExpStatus('estimated');
      setExpAmount('');
      setExpCurrency(summary().homeCurrency);
      setExpHomeAmount('');
      setExpDate('');
      setExpVisit('');
      setExpLodging('');
      setExpTransit('');
      setExpNotes('');
      setPendingFiles([]);
      expDirty.captureBaseline();
      focusField(expTitleInput);
    });
  };

  const openEditExpense = (exp: Expense) => {
    guardNavigation(() => {
      setEditingExpId(exp.id);
      setExpTitle(exp.title);
      setExpCategory(exp.category);
      setExpStatus(exp.status);
      setExpAmount(exp.amount.toFixed(2));
      setExpCurrency(exp.currency || summary().homeCurrency);
      setExpHomeAmount(exp.home_amount !== null ? exp.home_amount.toFixed(2) : '');
      setExpDate(exp.date ?? '');
      setExpVisit(exp.visit ?? '');
      setExpLodging(exp.lodging ?? '');
      setExpTransit(exp.transit ?? '');
      setExpNotes(exp.notes);
      setPendingFiles([]);
      expDirty.captureBaseline();
      focusField(expTitleInput);
    });
  };

  const saveExpense = async (): Promise<boolean> => {
    const id = editingExpId();
    if (!id) return true;
    setError(null);
    if (!expTitle().trim()) {
      setError('Expense title is required.');
      return false;
    }
    const amountNum = parseMoneyInput(expAmount());
    if (!Number.isFinite(amountNum) || amountNum < 0) {
      setError('Enter a valid amount.');
      return false;
    }
    const homeNum = expHomeAmount().trim() ? parseMoneyInput(expHomeAmount()) : null;
    if (homeNum !== null && (!Number.isFinite(homeNum) || homeNum < 0)) {
      setError('Manual home amount must be zero or positive.');
      return false;
    }

    setBusy(true);
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      let savedId = id;
      const payload = {
        category: expCategory(),
        visit: expVisit() || null,
        lodging: expLodging() || null,
        transit: expTransit() || null,
        title: expTitle(),
        status: expStatus(),
        amount: amountNum,
        currency: normalizeCurrency(expCurrency(), summary().homeCurrency),
        home_amount: isForeignDraft() ? homeNum : null,
        date: expDate() || null,
        notes: expNotes(),
      };

      if (offline) {
        if (id !== 'new') {
          throw new Error(
            'Editing existing expenses requires a connection. You can add new expenses while offline.',
          );
        }
        await enqueueExpense(props.trip.id, payload, pendingFiles());
      } else {
        if (id === 'new') {
          const created = await createExpense({ trip: props.trip.id, ...payload });
          savedId = created.id;
        } else {
          await updateExpense(id, payload);
        }

        if (pendingFiles().length > 0) {
          await uploadExpenseReceipts(savedId, pendingFiles());
        }
      }

      closeExpenseEditor();
      if (!offline) {
        await props.onRefresh();
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExpense = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveExpense();
  };

  registerUnsavedForm({
    label: () => (editingExpId() === 'new' ? 'Add Expense' : 'Edit Expense'),
    isDirty: () => editingExpId() !== null && expDirty.isDirty(),
    save: saveExpense,
    discard: closeExpenseEditor,
  });

  const handleAdvanceStatus = async (exp: Expense) => {
    const next = nextExpenseStatus(exp.status);
    if (next === exp.status) return;
    setError(null);
    setBusy(true);
    try {
      await updateExpense(exp.id, { status: next });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update expense status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (exp: Expense) => {
    setError(null);
    setBusy(true);
    try {
      await deleteExpense(exp.id);
      if (editingExpId() === exp.id) setEditingExpId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveReceipt = async (exp: Expense, filename: string) => {
    setError(null);
    setBusy(true);
    try {
      await removeExpenseReceipt(exp.id, filename);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove receipt.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportExpensesToCsv(
      props.expenses,
      categoriesById(),
      visitNamesById(),
      summary().homeCurrency,
      props.trip.exchange_rates,
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = props.trip.name.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'trip';
    link.href = url;
    link.download = `${safeName}_expenses.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderCategoryForm = (inline: boolean) => (
<form
            class={inline ? "inline-edit-form" : "editor-section budget-inline-editor"}
            onSubmit={(e) => void handleSaveCategory(e)}
          >
            <div class="editor-grid">
              <div class="field">
                <label>Category Name</label>
                <input
                  ref={catNameInput}
                  type="text"
                  required
                  placeholder="e.g. Food & Drink"
                  value={catName()}
                  onInput={(e) => setCatName(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label>Allowance Mode</label>
                <select
                  class="select-input"
                  value={catMode()}
                  onChange={(e) => setCatMode(e.currentTarget.value as AllowanceMode)}
                >
                  <For each={Object.entries(ALLOWANCE_LABELS)}>
                    {([val, label]) => <option value={val}>{label}</option>}
                  </For>
                </select>
              </div>
              <Show when={catMode() !== 'none'}>
                <div class="field">
                  <label>Amount ({summary().homeCurrency})</label>
                  <div class="currency-input-group">
                    <span class="currency-prefix-static" aria-hidden="true">
                      {getCurrencySymbol(summary().homeCurrency)}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={catAmount()}
                      onInput={(e) => setCatAmount(e.currentTarget.value)}
                      onBlur={() => setCatAmount(formatMoneyInput(catAmount()))}
                    />
                  </div>
                </div>
              </Show>
            </div>
            <div class="editor-actions">
              <button type="button" class="btn btn-sm" onClick={closeCategoryEditor}>
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {editingCatId() === 'new' ? 'Create Category' : 'Save Category'}
              </button>
            </div>
          </form>
  );

  const renderExpenseForm = (inline: boolean) => (
<form
            class={inline ? "inline-edit-form" : "editor-section budget-inline-editor"}
            onSubmit={(e) => void handleSaveExpense(e)}
          >
            <div class="editor-grid">
              <div class="field">
                <label>Title</label>
                <input
                  ref={expTitleInput}
                  type="text"
                  required
                  placeholder="e.g. Delta Flights, Bertie's Fish & Chips"
                  value={expTitle()}
                  onInput={(e) => setExpTitle(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label>Category</label>
                <select
                  class="select-input"
                  required
                  value={expCategory()}
                  onChange={(e) => setExpCategory(e.currentTarget.value)}
                >
                  <For each={props.categories}>
                    {(c) => <option value={c.id}>{c.name}</option>}
                  </For>
                </select>
              </div>
              <div class="field">
                <label>Status</label>
                <select
                  class="select-input"
                  value={expStatus()}
                  onChange={(e) => setExpStatus(e.currentTarget.value as ExpenseStatus)}
                >
                  <option value="estimated">Estimated</option>
                  <option value="booked">Booked</option>
                  <option value="spent">Spent</option>
                </select>
              </div>
              <div class="field">
                <label>Amount</label>
                <div class="currency-input-group">
                  <select
                    class="currency-prefix-select"
                    aria-label="Currency"
                    value={normalizeCurrency(expCurrency(), summary().homeCurrency)}
                    onChange={(e) => setExpCurrency(e.currentTarget.value)}
                  >
                    <For each={currencyChoices()}>
                      {(code) => (
                        <option value={code}>
                          {getCurrencySymbol(code)} {code}
                        </option>
                      )}
                    </For>
                  </select>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="0.00"
                    value={expAmount()}
                    onInput={(e) => setExpAmount(e.currentTarget.value)}
                    onBlur={() => setExpAmount(formatMoneyInput(expAmount()))}
                  />
                </div>
              </div>
              <Show when={isForeignDraft()}>
                <div class="field">
                  <label>
                    Manual {summary().homeCurrency} Amount (optional)
                  </label>
                  <div class="currency-input-group">
                    <span class="currency-prefix-static" aria-hidden="true">
                      {getCurrencySymbol(summary().homeCurrency)}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Leave blank to use trip rate"
                      value={expHomeAmount()}
                      onInput={(e) => setExpHomeAmount(e.currentTarget.value)}
                      onBlur={() => setExpHomeAmount(formatMoneyInput(expHomeAmount()))}
                    />
                  </div>
                  <Show when={draftRatePreview()}>
                    {(prev) => (
                      <span class="list-row-sub">
                        {prev().amount !== null
                          ? `Resolves to ${formatCurrency(prev().amount!, summary().homeCurrency)} (${prev().source})`
                          : `No ${normalizeCurrency(expCurrency())} rate set on trip`}
                      </span>
                    )}
                  </Show>
                </div>
              </Show>
              <div class="field">
                <label>Date (optional)</label>
                <TripDatePicker
                  ariaLabel="Expense Date"
                  value={expDate()}
                  onChange={setExpDate}
                  tripStart={props.trip.start}
                  tripEnd={props.trip.end}
                />
              </div>
              <div class="field">
                <label>Linked Visit (optional)</label>
                <select
                  class="select-input"
                  value={expVisit()}
                  onChange={(e) => setExpVisit(e.currentTarget.value)}
                >
                  <option value="">None</option>
                  <For each={props.visits}>
                    {(v) => (
                      <option value={v.id}>{visitNamesById().get(v.id) ?? 'Visit'}</option>
                    )}
                  </For>
                </select>
              </div>
              <Show when={props.lodgings.length > 0}>
                <div class="field">
                  <label>Linked Lodging (optional)</label>
                  <select
                    class="select-input"
                    value={expLodging()}
                    onChange={(e) => setExpLodging(e.currentTarget.value)}
                  >
                    <option value="">None</option>
                    <For each={props.lodgings}>
                      {(l) => (
                        <option value={l.id}>
                          {l.name} ({l.check_in})
                        </option>
                      )}
                    </For>
                  </select>
                </div>
              </Show>
              <Show when={props.transits.length > 0}>
                <div class="field">
                  <label>Linked Transit (optional)</label>
                  <select
                    class="select-input"
                    value={expTransit()}
                    onChange={(e) => setExpTransit(e.currentTarget.value)}
                  >
                    <option value="">None</option>
                    <For each={props.transits}>
                      {(t) => (
                        <option value={t.id}>
                          {t.title}
                          {t.departure_date ? ` (${t.departure_date})` : ''}
                        </option>
                      )}
                    </For>
                  </select>
                </div>
              </Show>
            </div>

            <div class="field">
              <label>Notes (optional)</label>
              <textarea
                class="textarea-input"
                rows={2}
                placeholder="Confirmation #, payment method, split notes…"
                value={expNotes()}
                onInput={(e) => setExpNotes(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label>Receipts (Images or PDFs — stored privately)</label>
              <input
                type="file"
                multiple
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const files = Array.from(e.currentTarget.files ?? []);
                  setPendingFiles(files);
                }}
              />
              <Show when={pendingFiles().length > 0}>
                <div class="list-row-sub">
                  Ready to upload: {pendingFiles().map((f) => f.name).join(', ')}
                </div>
              </Show>

              <Show when={editingExpenseRecord() && editingExpenseRecord()!.receipts.length > 0}>
                <div class="chip-list" style={{ 'margin-top': '8px' }}>
                  <For each={editingExpenseRecord()!.receipts}>
                    {(filename) => {
                      const exp = () => editingExpenseRecord()!;
                      const url = () => getReceiptUrl(exp(), filename, props.fileToken);
                      return (
                        <span class="receipt-chip">
                          <Show
                            when={isPdfReceipt(filename)}
                            fallback={
                              <button
                                type="button"
                                class="receipt-link-btn"
                                onClick={() =>
                                  setPreviewReceipt({
                                    url: getReceiptUrl(exp(), filename, props.fileToken, '1200x0'),
                                    title: exp().title,
                                    filename,
                                  })
                                }
                              >
                                <Receipt size={13} />
                                {filename}
                              </button>
                            }
                          >
                            <a
                              href={url()}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="receipt-link-btn"
                            >
                              <FileText size={13} />
                              {filename}
                            </a>
                          </Show>
                          <button
                            type="button"
                            class="icon-btn"
                            style={{ padding: '0 2px' }}
                            title="Remove receipt"
                            aria-label={`Remove receipt ${filename}`}
                            disabled={busy()}
                            onClick={() => void handleRemoveReceipt(exp(), filename)}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </div>

            <div class="editor-actions">
              <button
                type="button"
                class="btn btn-sm"
                onClick={closeExpenseEditor}
              >
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {editingExpId() === 'new' ? 'Add Expense' : 'Save Expense'}
              </button>
            </div>
          </form>
  );

  return (
    <div class="tab-panel">
      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      {/* Summary Header */}
      <div class="budget-summary-grid">
        <div class="card budget-stat-card">
          <div class="budget-stat-label">Projected Total</div>
          <div class="budget-stat-value">
            {formatCurrency(summary().projectedTotal, summary().homeCurrency)}
          </div>
          <div class="budget-stat-sub">
            {derived().duration_days
              ? `${derived().duration_days}d · ${derived().nights ?? 0}n · ${Math.max(1, derived().people)}p`
              : 'Dates TBD'}
          </div>
        </div>

        <div class="card budget-stat-card">
          <div class="budget-stat-label">Booked + Spent</div>
          <div class="budget-stat-value">
            {formatCurrency(summary().bookedAndSpent, summary().homeCurrency)}
          </div>
          <div class="budget-stat-sub">
            <span class="budget-amt-booked">
              {formatCurrency(summary().bookedTotal, summary().homeCurrency)} booked
            </span>{' '}
            ·{' '}
            <span class="budget-amt-spent">
              {formatCurrency(summary().spentTotal, summary().homeCurrency)} spent
            </span>
          </div>
        </div>

        <div class="card budget-stat-card">
          <div class="budget-stat-label">Remaining to Pay</div>
          <div class="budget-stat-value">
            {formatCurrency(summary().remainingToPay, summary().homeCurrency)}
          </div>
          <div class="budget-stat-sub">Projected minus booked &amp; spent</div>
        </div>

        <Show when={summary().monthlySavingsPace !== null}>
          <div class="card budget-stat-card">
            <div class="budget-stat-label">Savings Pace</div>
            <div class="budget-stat-value">
              {formatCurrency(summary().monthlySavingsPace!, summary().homeCurrency)}
              <span class="budget-stat-unit">/mo</span>
            </div>
            <div class="budget-stat-sub">
              ~{summary().monthsUntilDeparture} mo until {props.trip.start}
            </div>
          </div>
        </Show>
      </div>

      {/* Missing exchange rate alert */}
      <Show when={summary().missingRateCurrencies.length > 0}>
        <div class="card editor-card budget-warning-bar">
          <AlertTriangle size={16} style={{ color: 'var(--accent-warm)', 'flex-shrink': 0 }} />
          <span>
            Unconverted foreign expenses in{' '}
            <strong>{summary().missingRateCurrencies.join(', ')}</strong>. Set a trip default
            exchange rate below or enter a manual {summary().homeCurrency} amount on the expense.
          </span>
          <button
            type="button"
            class="btn btn-sm"
            onClick={() => setShowRatesEditor(true)}
          >
            Set Rates
          </button>
        </div>
      </Show>

      {/* Currency & Exchange Rates Bar */}
      <div class="card editor-card">
        <div class="toolbar">
          <div class="chip-list" style={{ 'align-items': 'center' }}>
            <span class="section-label" style={{ margin: 0 }}>
              Currency: <strong>{summary().homeCurrency}</strong>
            </span>
            <For each={Object.entries(props.trip.exchange_rates)}>
              {([code, rate]) => (
                <span class="pill">
                  1 {code} = {rate} {summary().homeCurrency}
                </span>
              )}
            </For>
          </div>
          <button
            type="button"
            class="btn btn-sm"
            onClick={() => {
              setHomeCurrencyDraft(summary().homeCurrency);
              setShowRatesEditor((v) => !v);
            }}
          >
            {showRatesEditor() ? 'Done' : 'Currency & Rates'}
          </button>
        </div>

        <Show when={showRatesEditor()}>
          <div class="editor-section" style={{ 'margin-top': '12px' }}>
            <div class="editor-grid">
              <div class="field">
                <label>Trip Home Currency</label>
                <div class="inline-form">
                  <input
                    type="text"
                    maxLength={8}
                    list="haversack-currency-codes"
                    value={homeCurrencyDraft()}
                    onInput={(e) => setHomeCurrencyDraft(e.currentTarget.value.toUpperCase())}
                    style={{ 'max-width': '110px' }}
                  />
                  <button
                    type="button"
                    class="btn btn-sm"
                    disabled={busy()}
                    onClick={() => void handleSaveHomeCurrency()}
                  >
                    Save
                  </button>
                </div>
              </div>

              <form class="field" onSubmit={(e) => void handleAddRate(e)}>
                <label>Add Default Exchange Rate (1 Foreign = X {summary().homeCurrency})</label>
                <div class="inline-form">
                  <input
                    type="text"
                    maxLength={8}
                    list="haversack-currency-codes"
                    placeholder="GBP"
                    value={newRateCode()}
                    onInput={(e) => setNewRateCode(e.currentTarget.value.toUpperCase())}
                    style={{ 'max-width': '90px' }}
                  />
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    placeholder="e.g. 1.28"
                    value={newRateValue()}
                    onInput={(e) => setNewRateValue(e.currentTarget.value)}
                    style={{ 'max-width': '120px' }}
                  />
                  <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                    Set Rate
                  </button>
                </div>
              </form>
            </div>

            <Show when={Object.keys(props.trip.exchange_rates).length > 0}>
              <div class="chip-list" style={{ 'margin-top': '8px' }}>
                <For each={Object.entries(props.trip.exchange_rates)}>
                  {([code, rate]) => (
                    <span class="pill">
                      1 {code} = {rate} {summary().homeCurrency}
                      <button
                        type="button"
                        class="icon-btn"
                        style={{ padding: '0 2px', 'margin-left': '4px' }}
                        title={`Remove ${code} rate`}
                        aria-label={`Remove ${code} rate`}
                        disabled={busy()}
                        onClick={() => void handleRemoveRate(code)}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </Show>
      </div>

      {/* Collapsible Past Spend Reference */}
      <Show when={pastSpends().length > 0}>
        <div class="card editor-card">
          <button
            type="button"
            class="toolbar budget-collapse-btn"
            onClick={() => setPastSpendOpen((v) => !v)}
            aria-expanded={pastSpendOpen()}
          >
            <span class="card-title" style={{ margin: 0, display: 'inline-flex', 'align-items': 'center', gap: '6px' }}>
              <Show when={pastSpendOpen()} fallback={<ChevronRight size={16} />}>
                <ChevronDown size={16} />
              </Show>
              Past Spend Reference ({pastSpends().length} prior{' '}
              {pastSpends().length === 1 ? 'trip' : 'trips'} to these destinations)
            </span>
          </button>

          <Show when={pastSpendOpen()}>
            <div class="list-stack" style={{ 'margin-top': '12px' }}>
              <For each={pastSpends()}>
                {(past) => (
                  <div class="review-row" style={{ 'flex-direction': 'column', 'align-items': 'stretch', gap: '8px' }}>
                    <div class="toolbar">
                      <div>
                        <div class="list-row-title-line">
                          <span class="list-row-title">{past.tripName}</span>
                          <TimeAgoBadge date={past.start} endDate={past.end} />
                        </div>
                        <div class="list-row-sub">
                          {past.start ? `${past.start}${past.end ? ` → ${past.end}` : ''}` : 'Dates unset'}
                          {' · '}
                          Total: <strong>{formatCurrency(past.totalActual, past.homeCurrency)}</strong>
                          {past.perDayAverage !== null
                            ? ` (${formatCurrency(past.perDayAverage, past.homeCurrency)}/day)`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        class="btn btn-sm"
                        disabled={busy()}
                        onClick={() => void handleSeedFromPastTrip(past)}
                      >
                        <Sparkles size={14} />
                        Seed Budget from Past Trip
                      </button>
                    </div>
                    <div class="chip-list">
                      <For each={past.categories}>
                        {(c) => (
                          <span class="pill">
                            {c.categoryName}: {formatCurrency(c.actualTotal, past.homeCurrency)}
                          </span>
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </Show>

      {/* Categories Breakdown */}
      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Budget Categories ({summary().categories.length})
          </h3>
          <button type="button" class="btn btn-sm" disabled={busy()} onClick={openNewCategory}>
            <Plus size={14} />
            Add Category
          </button>
        </div>

        <Show when={editingCatId() === "new"}>{renderCategoryForm(false)}</Show>

        <div class="list-stack" style={{ 'margin-top': '10px' }}>
          <For each={summary().categories}>
            {(row) => {
              const pct = () =>
                row.target > 0 ? Math.min(100, Math.round((row.committed / row.target) * 100)) : 0;
              return (
                <Show when={editingCatId() === row.category.id} fallback={
                <div class="budget-cat-row">
                  <div class="budget-cat-top">
                    <div class="list-row-title-line">
                      <span class="list-row-title">{row.category.name}</span>
                      <Show when={row.allowance.formulaLabel}>
                        {(label) => <span class="pill">{label()}</span>}
                      </Show>
                      <Show when={row.overBudget}>
                        <span class="pill budget-pill-over">Over budget</span>
                      </Show>
                      <Show when={row.missingRateCurrencies.length > 0}>
                        <span class="pill pill-warm">
                          Needs {row.missingRateCurrencies.join('/')} rate
                        </span>
                      </Show>
                    </div>
                    <div class="review-controls">
                      <span class="budget-cat-figures">
                        <strong>{formatCurrency(row.committed, summary().homeCurrency)}</strong>
                        <span class="list-row-sub">
                          {' '}
                          / {formatCurrency(row.target, summary().homeCurrency)}
                        </span>
                      </span>
                      <button
                        type="button"
                        class="icon-btn"
                        title={`Add expense in ${row.category.name}`}
                        aria-label={`Add expense in ${row.category.name}`}
                        disabled={busy()}
                        onClick={() => openNewExpense(row.category.id)}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        title={`Edit ${row.category.name}`}
                        aria-label={`Edit ${row.category.name}`}
                        disabled={busy()}
                        onClick={() => openEditCategory(row.category)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        title={`Delete ${row.category.name}`}
                        aria-label={`Delete ${row.category.name}`}
                        disabled={busy()}
                        onClick={() => void handleDeleteCategory(row.category, row.expenseCount)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div class="budget-progress-track">
                    <div
                      class="budget-progress-fill"
                      classList={{ over: row.overBudget }}
                      style={{ width: `${pct()}%` }}
                    />
                  </div>
                  <div class="budget-cat-sub">
                    <span>
                      <span class="budget-amt-estimated">
                        Est: {formatCurrency(row.estimated, summary().homeCurrency)}
                      </span>
                      {' · '}
                      <span class="budget-amt-booked">
                        Booked: {formatCurrency(row.booked, summary().homeCurrency)}
                      </span>
                      {' · '}
                      <span class="budget-amt-spent">
                        Spent: {formatCurrency(row.spent, summary().homeCurrency)}
                      </span>
                    </span>
                    <span classList={{ 'budget-over-text': row.overBudget }}>
                      {row.remaining >= 0
                        ? `${formatCurrency(row.remaining, summary().homeCurrency)} left`
                        : `${formatCurrency(Math.abs(row.remaining), summary().homeCurrency)} over`}
                    </span>
                  </div>
                </div>
                }>{renderCategoryForm(true)}</Show>
              );
            }}
          </For>
        </div>
      </div>

      {/* Expenses Ledger */}
      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Expenses ({filteredExpenses().length})
          </h3>
          <div class="review-controls">
            <select
              class="select-input compact-select"
              aria-label="Filter by category"
              value={filterCatId()}
              onChange={(e) => setFilterCatId(e.currentTarget.value)}
            >
              <option value="all">All categories</option>
              <For each={props.categories}>
                {(c) => <option value={c.id}>{c.name}</option>}
              </For>
            </select>
            <select
              class="select-input compact-select"
              aria-label="Filter by status"
              value={filterStatus()}
              onChange={(e) => setFilterStatus(e.currentTarget.value as ExpenseStatus | 'all')}
            >
              <option value="all">All statuses</option>
              <option value="estimated">Estimated</option>
              <option value="booked">Booked</option>
              <option value="spent">Spent</option>
            </select>
            <Show when={props.expenses.length > 0}>
              <button type="button" class="btn btn-sm" onClick={handleExportCsv}>
                <Download size={14} />
                Export CSV
              </button>
            </Show>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              disabled={busy() || props.categories.length === 0}
              onClick={() => openNewExpense()}
            >
              <Plus size={14} />
              Add Expense
            </button>
          </div>
        </div>

        {/* Add / Edit Expense Form */}
        <Show when={editingExpId() === "new"}>{renderExpenseForm(false)}</Show>

        <Show
          when={filteredExpenses().length > 0}
          fallback={
            <p class="card-body" style={{ 'margin-top': '10px' }}>
              No expenses match this filter yet. Click <strong>Add Expense</strong> to log
              estimates, bookings, or receipts.
            </p>
          }
        >
          <div class="list-stack" style={{ 'margin-top': '10px' }}>
            <For each={filteredExpenses()}>
              {(exp) => {
                const catName = () => categoriesById().get(exp.category)?.name ?? 'Other';
                const visitLabel = () => (exp.visit ? visitNamesById().get(exp.visit) : null);
                const linkedLodging = () => (exp.lodging ? lodgingsById().get(exp.lodging) : undefined);
                const linkedTransit = () => (exp.transit ? transitsById().get(exp.transit) : undefined);
                const linkedDestination = () => {
                  if (!exp.visit) return undefined;
                  const visit = visitsById().get(exp.visit);
                  return visit ? destinationsById().get(visit.destination) : undefined;
                };
                const resolved = () =>
                  resolveExpenseHomeAmount(exp, summary().homeCurrency, props.trip.exchange_rates);
                const isForeign = () =>
                  normalizeCurrency(exp.currency, summary().homeCurrency) !==
                  summary().homeCurrency;

                return (
                  <Show when={editingExpId() === exp.id} fallback={
                  <div class="review-row">
                    <div class="list-row-main" style={{ flex: 1 }}>
                      <div class="list-row-title-line">
                        <span class="list-row-title">{exp.title}</span>
                        <Show when={props.pendingIds?.has(exp.id)}>
                          <span class="pending-sync-badge">Pending sync</span>
                        </Show>
                        <span class="pill">{catName()}</span>
                        <span
                          class="pill"
                          classList={{
                            'pill-warm': exp.status === 'booked',
                            'budget-pill-spent': exp.status === 'spent',
                          }}
                        >
                          {STATUS_LABELS[exp.status]}
                        </span>
                        <Show when={exp.date}>
                          <span class="pill">{exp.date}</span>
                        </Show>
                        <Show when={visitLabel()}>
                          {(vl) => (
                            <Show
                              when={linkedDestination()}
                              fallback={<span class="pill">Visit: {vl()}</span>}
                            >
                              {(d) => (
                                <A
                                  href={destinationHref(d().id)}
                                  class="pill pill-link"
                                  title={`Open ${d().name} in Places`}
                                >
                                  Visit: {vl()}
                                </A>
                              )}
                            </Show>
                          )}
                        </Show>
                        <Show when={linkedLodging()}>
                          {(l) => <span class="pill">Lodging: {l().name}</span>}
                        </Show>
                        <Show when={linkedTransit()}>
                          {(t) => <span class="pill">Transit: {t().title}</span>}
                        </Show>
                      </div>

                      <Show when={exp.notes.trim()}>
                        <MarkdownContent content={exp.notes} class="md-compact" />
                      </Show>

                      <Show when={exp.receipts.length > 0}>
                        <div class="chip-list" style={{ 'margin-top': '6px' }}>
                          <For each={exp.receipts}>
                            {(filename) => {
                              const fullUrl = () => getReceiptUrl(exp, filename, props.fileToken);
                              return (
                                <Show
                                  when={isPdfReceipt(filename)}
                                  fallback={
                                    <button
                                      type="button"
                                      class="receipt-chip receipt-link-btn"
                                      onClick={() =>
                                        setPreviewReceipt({
                                          url: getReceiptUrl(
                                            exp,
                                            filename,
                                            props.fileToken,
                                            '1200x0',
                                          ),
                                          title: exp.title,
                                          filename,
                                        })
                                      }
                                    >
                                      <Paperclip size={12} />
                                      Receipt photo
                                    </button>
                                  }
                                >
                                  <a
                                    href={fullUrl()}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="receipt-chip receipt-link-btn"
                                  >
                                    <FileText size={12} />
                                    PDF receipt
                                  </a>
                                </Show>
                              );
                            }}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="review-controls">
                      <div class="budget-expense-amount">
                        <strong
                          classList={{
                            'budget-amt-estimated': exp.status === 'estimated',
                            'budget-amt-booked': exp.status === 'booked',
                            'budget-amt-spent': exp.status === 'spent',
                          }}
                        >
                          {resolved().amount !== null
                            ? formatCurrency(resolved().amount!, summary().homeCurrency)
                            : 'Rate needed'}
                        </strong>
                        <Show when={isForeign()}>
                          <span class="list-row-sub">
                            {formatCurrency(exp.amount, exp.currency)}
                          </span>
                        </Show>
                      </div>

                      <Show when={exp.status !== 'spent'}>
                        <button
                          type="button"
                          class="btn btn-sm"
                          title={`Mark as ${STATUS_LABELS[nextExpenseStatus(exp.status)]}`}
                          disabled={busy()}
                          onClick={() => void handleAdvanceStatus(exp)}
                        >
                          <ArrowRight size={13} />
                          {STATUS_LABELS[nextExpenseStatus(exp.status)]}
                        </button>
                      </Show>

                      <button
                        type="button"
                        class="icon-btn"
                        title={`Edit ${exp.title}`}
                        aria-label={`Edit ${exp.title}`}
                        disabled={busy()}
                        onClick={() => openEditExpense(exp)}
                      >
                        <Pencil size={14} />
                      </button>

                      <button
                        type="button"
                        class="icon-btn"
                        title={`Delete ${exp.title}`}
                        aria-label={`Delete ${exp.title}`}
                        disabled={busy()}
                        onClick={() => void handleDeleteExpense(exp)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  }>{renderExpenseForm(true)}</Show>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      <datalist id="haversack-currency-codes">
        <For each={COMMON_CURRENCIES}>{(code) => <option value={code} />}</For>
      </datalist>

      {/* Protected receipt image preview modal */}
      <Show when={previewReceipt()}>
        {(item) => (
          <div
            class="lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Receipt for ${item().title}`}
            onClick={() => setPreviewReceipt(null)}
          >
            <div class="receipt-modal" onClick={(e) => e.stopPropagation()}>
              <div class="toolbar" style={{ 'margin-bottom': '10px' }}>
                <span class="card-title" style={{ margin: 0 }}>
                  {item().title}
                </span>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Close receipt preview"
                  onClick={() => setPreviewReceipt(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <img src={item().url} alt={`Receipt for ${item().title}`} class="receipt-modal-img" />
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
