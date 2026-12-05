import { Plus, Trash2 } from 'lucide-solid';
import { For, Show, createEffect, createSignal } from 'solid-js';
import type {
  Condition,
  ConditionOperator,
  DerivedVariableName,
  Question,
  QuestionCondition,
  VariableCondition,
} from '@/engine';

export interface ConditionBuilderProps {
  value: Condition | null;
  questions: Question[];
  allowAlways?: boolean;
  alwaysLabel?: string;
  onChange: (next: Condition | null) => void;
}

const DERIVED_OPTIONS: Array<{ key: DerivedVariableName; label: string }> = [
  { key: 'duration_days', label: 'Duration (days)' },
  { key: 'nights', label: 'Nights' },
  { key: 'people', label: 'People count' },
  { key: 'month', label: 'Departure month (1–12)' },
  { key: 'departure_weekday', label: 'Departure weekday (0=Sun…6=Sat)' },
];

type CombineMode = 'always' | 'all' | 'any';

interface ConditionRow {
  target: string; // "q:<key>" or "var:<name>"
  op: ConditionOperator;
  value: string;
}

function defaultTarget(questions: Question[]): string {
  if (questions.length > 0) return `q:${questions[0].key}`;
  return 'var:duration_days';
}

function getTargetType(
  target: string,
  questions: Question[],
): 'bool' | 'single' | 'multi' | 'number' {
  if (target.startsWith('var:')) return 'number';
  const key = target.slice(2);
  const q = questions.find((x) => x.key === key);
  return q?.type ?? 'single';
}

function operatorsForType(
  type: 'bool' | 'single' | 'multi' | 'number',
): Array<{ op: ConditionOperator; label: string }> {
  switch (type) {
    case 'bool':
      return [
        { op: 'is_true', label: 'is true' },
        { op: 'is_false', label: 'is false' },
      ];
    case 'single':
      return [
        { op: 'eq', label: 'equals' },
        { op: 'neq', label: 'does not equal' },
        { op: 'in', label: 'is one of (comma list)' },
        { op: 'not_in', label: 'is not one of (comma list)' },
      ];
    case 'multi':
      return [
        { op: 'contains', label: 'includes' },
        { op: 'in', label: 'includes any of (comma list)' },
        { op: 'not_in', label: 'includes none of (comma list)' },
      ];
    case 'number':
      return [
        { op: 'gt', label: '>' },
        { op: 'gte', label: '≥' },
        { op: 'lt', label: '<' },
        { op: 'lte', label: '≤' },
        { op: 'eq', label: '=' },
        { op: 'neq', label: '≠' },
        { op: 'in', label: 'in list (comma numbers)' },
      ];
  }
}

function leafToRow(node: Condition, questions: Question[]): ConditionRow | null {
  if ('var' in node) {
    const target = `var:${node.var}`;
    const ops: ConditionOperator[] = ['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'in', 'not_in'];
    for (const op of ops) {
      const val = (node as unknown as Record<string, unknown>)[op];
      if (val !== undefined) {
        return {
          target,
          op,
          value: Array.isArray(val) ? val.join(', ') : String(val),
        };
      }
    }
    return { target, op: 'gt', value: '0' };
  }

  if ('q' in node) {
    const target = `q:${node.q}`;
    const ops: ConditionOperator[] = [
      'is_true',
      'is_false',
      'eq',
      'neq',
      'in',
      'not_in',
      'contains',
      'gt',
      'gte',
      'lt',
      'lte',
    ];
    for (const op of ops) {
      const val = (node as unknown as Record<string, unknown>)[op];
      if (val !== undefined) {
        return {
          target,
          op,
          value:
            op === 'is_true' || op === 'is_false'
              ? ''
              : Array.isArray(val)
                ? val.join(', ')
                : String(val),
        };
      }
    }
    const qType = getTargetType(target, questions);
    return { target, op: operatorsForType(qType)[0].op, value: '' };
  }

  return null;
}

function conditionToState(
  cond: Condition | null,
  questions: Question[],
): { mode: CombineMode; rows: ConditionRow[] } {
  if (!cond) {
    return { mode: 'always', rows: [] };
  }
  if ('all' in cond) {
    const rows = cond.all
      .map((c) => leafToRow(c, questions))
      .filter((r): r is ConditionRow => r !== null);
    return { mode: 'all', rows };
  }
  if ('any' in cond) {
    const rows = cond.any
      .map((c) => leafToRow(c, questions))
      .filter((r): r is ConditionRow => r !== null);
    return { mode: 'any', rows };
  }
  const single = leafToRow(cond, questions);
  return single ? { mode: 'all', rows: [single] } : { mode: 'always', rows: [] };
}

function rowToCondition(row: ConditionRow, questions: Question[]): Condition {
  const isVar = row.target.startsWith('var:');
  const type = getTargetType(row.target, questions);

  if (isVar) {
    const varName = row.target.slice(4) as DerivedVariableName;
    const base: VariableCondition = { var: varName };
    if (row.op === 'in' || row.op === 'not_in') {
      const nums = row.value
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
      base[row.op] = nums;
    } else if (
      row.op === 'eq' ||
      row.op === 'neq' ||
      row.op === 'gt' ||
      row.op === 'gte' ||
      row.op === 'lt' ||
      row.op === 'lte'
    ) {
      base[row.op] = Number(row.value) || 0;
    }
    return base;
  }

  const key = row.target.slice(2);
  const base: QuestionCondition = { q: key };
  if (row.op === 'is_true') {
    base.is_true = true;
  } else if (row.op === 'is_false') {
    base.is_false = true;
  } else if (row.op === 'in' || row.op === 'not_in') {
    const parts = row.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    base[row.op] = type === 'number' ? parts.map(Number).filter(Number.isFinite) : parts;
  } else if (row.op === 'gt' || row.op === 'gte' || row.op === 'lt' || row.op === 'lte') {
    base[row.op] = Number(row.value) || 0;
  } else if (row.op === 'contains') {
    base.contains = row.value.trim();
  } else if (row.op === 'eq' || row.op === 'neq') {
    base[row.op] = type === 'number' ? Number(row.value) || 0 : row.value.trim();
  }
  return base;
}

function stateToCondition(
  mode: CombineMode,
  rows: ConditionRow[],
  questions: Question[],
): Condition | null {
  if (mode === 'always' || rows.length === 0) return null;
  const leaves = rows.map((r) => rowToCondition(r, questions));
  if (leaves.length === 1) return leaves[0];
  return mode === 'any' ? { any: leaves } : { all: leaves };
}

export function ConditionBuilder(props: ConditionBuilderProps) {
  const initial = conditionToState(props.value, props.questions);
  const [mode, setMode] = createSignal<CombineMode>(initial.mode);
  const [rows, setRows] = createSignal<ConditionRow[]>(initial.rows);

  createEffect(() => {
    const parsed = conditionToState(props.value, props.questions);
    setMode(parsed.mode);
    setRows(parsed.rows);
  });

  const emit = (nextMode: CombineMode, nextRows: ConditionRow[]) => {
    setMode(nextMode);
    setRows(nextRows);
    props.onChange(stateToCondition(nextMode, nextRows, props.questions));
  };

  const makeDefaultRow = (): ConditionRow => {
    const target = defaultTarget(props.questions);
    const type = getTargetType(target, props.questions);
    const firstOp = operatorsForType(type)[0].op;
    let defaultVal = '';
    if (target.startsWith('q:')) {
      const q = props.questions.find((x) => x.key === target.slice(2));
      if (q?.options && q.options.length > 0 && firstOp !== 'is_true' && firstOp !== 'is_false') {
        defaultVal = q.options[0].value;
      }
    } else {
      defaultVal = '4';
    }
    return { target, op: firstOp, value: defaultVal };
  };

  const handleModeChange = (nextMode: CombineMode) => {
    if (nextMode === 'always') {
      emit('always', []);
      return;
    }
    const nextRows = rows().length > 0 ? rows() : [makeDefaultRow()];
    emit(nextMode, nextRows);
  };

  const updateRow = (index: number, patch: Partial<ConditionRow>) => {
    const next = rows().map((r, i) => {
      if (i !== index) return r;
      const merged = { ...r, ...patch };
      if (patch.target && patch.target !== r.target) {
        const type = getTargetType(patch.target, props.questions);
        const validOps = operatorsForType(type);
        merged.op = validOps[0].op;
        if (patch.target.startsWith('q:')) {
          const q = props.questions.find((x) => x.key === patch.target!.slice(2));
          merged.value = q?.options?.[0]?.value ?? (type === 'number' ? '1' : '');
        } else {
          merged.value = '4';
        }
      }
      return merged;
    });
    emit(mode(), next);
  };

  const addRow = () => {
    emit(mode() === 'always' ? 'all' : mode(), [...rows(), makeDefaultRow()]);
  };

  const removeRow = (index: number) => {
    const next = rows().filter((_, i) => i !== index);
    emit(next.length === 0 ? 'always' : mode(), next);
  };

  return (
    <div class="condition-builder">
      <div class="condition-mode-row">
        <select
          class="select-input compact-select"
          value={mode()}
          onChange={(e) => handleModeChange(e.currentTarget.value as CombineMode)}
        >
          <Show when={props.allowAlways !== false}>
            <option value="always">{props.alwaysLabel ?? 'Always (no condition)'}</option>
          </Show>
          <option value="all">Match ALL conditions</option>
          <option value="any">Match ANY condition</option>
        </select>

        <Show when={mode() !== 'always'}>
          <button type="button" class="btn btn-sm" onClick={addRow}>
            <Plus size={14} />
            Add Condition
          </button>
        </Show>
      </div>

      <Show when={mode() !== 'always' && rows().length > 0}>
        <div class="condition-rows">
          <For each={rows()}>
            {(row, index) => {
              const targetType = () => getTargetType(row.target, props.questions);
              const ops = () => operatorsForType(targetType());
              const question = () =>
                row.target.startsWith('q:')
                  ? props.questions.find((q) => q.key === row.target.slice(2))
                  : undefined;
              const usesDropdownOptions = () => {
                const q = question();
                return (
                  Boolean(q?.options && q.options.length > 0) &&
                  (row.op === 'eq' || row.op === 'neq' || row.op === 'contains')
                );
              };

              return (
                <div class="condition-row">
                  <select
                    class="select-input compact-select"
                    value={row.target}
                    onChange={(e) => updateRow(index(), { target: e.currentTarget.value })}
                  >
                    <Show when={props.questions.length > 0}>
                      <optgroup label="Order Form Questions">
                        <For each={props.questions}>
                          {(q) => (
                            <option value={`q:${q.key}`}>
                              {q.label} ({q.key})
                            </option>
                          )}
                        </For>
                      </optgroup>
                    </Show>
                    <optgroup label="Derived Trip Variables">
                      <For each={DERIVED_OPTIONS}>
                        {(v) => <option value={`var:${v.key}`}>{v.label}</option>}
                      </For>
                    </optgroup>
                  </select>

                  <select
                    class="select-input compact-select"
                    value={row.op}
                    onChange={(e) =>
                      updateRow(index(), { op: e.currentTarget.value as ConditionOperator })
                    }
                  >
                    <For each={ops()}>
                      {(o) => <option value={o.op}>{o.label}</option>}
                    </For>
                  </select>

                  <Show when={row.op !== 'is_true' && row.op !== 'is_false'}>
                    <Show
                      when={usesDropdownOptions()}
                      fallback={
                        <input
                          type={
                            targetType() === 'number' && row.op !== 'in' && row.op !== 'not_in'
                              ? 'number'
                              : 'text'
                          }
                          class="text-input compact-input"
                          placeholder={
                            row.op === 'in' || row.op === 'not_in'
                              ? 'Comma-separated values'
                              : 'Value'
                          }
                          value={row.value}
                          onInput={(e) => updateRow(index(), { value: e.currentTarget.value })}
                        />
                      }
                    >
                      <select
                        class="select-input compact-select"
                        value={row.value}
                        onChange={(e) => updateRow(index(), { value: e.currentTarget.value })}
                      >
                        <For each={question()?.options ?? []}>
                          {(opt) => <option value={opt.value}>{opt.label}</option>}
                        </For>
                      </select>
                    </Show>
                  </Show>

                  <button
                    type="button"
                    class="icon-btn"
                    title="Remove condition"
                    aria-label="Remove condition"
                    onClick={() => removeRow(index())}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
