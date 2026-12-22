export type ItemKind = 'pack' | 'task';

export type DueAnchor = 'departure' | 'return';

export type LocationTargetKind = 'location' | 'item';

export interface LocationRef {
  kind: LocationTargetKind;
  id: string;
}

export interface Setup {
  id: string;
  name: string;
  description?: string;
}

export interface Location {
  id: string;
  name: string;
  parent: string | null;
  sort_order: number;
}

export interface Item {
  id: string;
  name: string;
  kind: ItemKind;
  default_location: LocationRef | null;
  is_container: boolean;
  qty_expr: string | null;
  notes?: string;
  tags?: string[];
  due_offset_days: number | null;
  due_anchor: DueAnchor | null;
  default_assignee: string | null;
}

export interface ItemLocation {
  id: string;
  item: string;
  setup: string;
  target: LocationRef;
}

export interface Module {
  id: string;
  name: string;
  description?: string;
  items: string[];
}

export type QuestionType = 'bool' | 'single' | 'multi' | 'number';

export interface QuestionOption {
  value: string;
  label: string;
}

export type AnswerValue = boolean | string | string[] | number | null | undefined;
export type AnswersMap = Record<string, AnswerValue>;

export type AttributeSuggestionScope = 'any' | 'lodging' | 'visit';
export type AttributeMatchOp = 'truthy' | 'equals' | 'contains';
export type ClimateMetric = 'expected_low_f' | 'expected_high_f' | 'rain_chance_pct';
export type ClimateCompareOp = 'lt' | 'lte' | 'gt' | 'gte';

export type QuestionSuggestionRule =
  | {
      source: 'attribute';
      scope: AttributeSuggestionScope;
      key: string;
      op: AttributeMatchOp;
      match?: string;
      suggest: boolean | string;
    }
  | {
      source: 'lodging_kind';
      kind: string;
      suggest: boolean | string;
    }
  | {
      source: 'transit_mode';
      mode: string;
      suggest: boolean | string;
    }
  | {
      source: 'climate';
      metric: ClimateMetric;
      op: ClimateCompareOp;
      threshold: number;
      suggest: boolean | string;
    };

export interface Question {
  id: string;
  key: string;
  label: string;
  type: QuestionType;
  options?: QuestionOption[];
  default_value?: AnswerValue;
  order: number;
  show_when: Condition | null;
  suggest_from?: QuestionSuggestionRule[] | null;
}

export type DerivedVariableName =
  | 'duration_days'
  | 'nights'
  | 'people'
  | 'month'
  | 'departure_weekday';

export interface DerivedVariables {
  duration_days: number | null;
  nights: number | null;
  people: number;
  month: number | null;
  departure_weekday: number | null;
}

export type ConditionOperator =
  | 'eq'
  | 'neq'
  | 'in'
  | 'not_in'
  | 'contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_true'
  | 'is_false';

export interface QuestionCondition {
  q: string;
  eq?: AnswerValue;
  neq?: AnswerValue;
  in?: AnswerValue[];
  not_in?: AnswerValue[];
  contains?: string | number | boolean;
  gt?: number;
  gte?: number;
  lt?: number;
  lte?: number;
  is_true?: true;
  is_false?: true;
}

export interface VariableCondition {
  var: DerivedVariableName;
  eq?: number | null;
  neq?: number | null;
  in?: number[];
  not_in?: number[];
  gt?: number;
  gte?: number;
  lt?: number;
  lte?: number;
}

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | QuestionCondition
  | VariableCondition;

export interface Rule {
  id: string;
  name?: string;
  when: Condition | null;
  include_module: string | null;
  include_item: string | null;
  set_setup: string | null;
  qty_override: string | null;
  enabled: boolean;
}

export type TripStatus = 'idea' | 'planning' | 'active' | 'done';

export interface TripInput {
  id?: string;
  name: string;
  start: string | null;
  end: string | null;
  members: string[];
  answers: AnswersMap;
  setup_override?: string | null;
}

export type TripEntryState = 'pending' | 'done' | 'skipped';

export type BookingSourceKind = 'lodging' | 'transit' | 'visit';

export interface GeneratedEntry {
  item: string;
  name: string;
  kind: ItemKind;
  qty: number;
  location_path: string[];
  sources: string[];
  assignee: string | null;
  due: string | null;
}

export interface TripEntry extends Omit<GeneratedEntry, 'item'> {
  id: string;
  trip: string;
  household?: string;
  item: string | null;
  state: TripEntryState;
  added_late: boolean;
  skip_reason?: string;
  updated_by?: string | null;
  booking_source_kind?: BookingSourceKind | null;
  booking_source_id?: string | null;
  booking_url?: string | null;
  booking_open_time?: string | null;
}

export interface GenerationCatalog {
  items: Item[];
  locations: Location[];
  setups: Setup[];
  item_locations: ItemLocation[];
  modules: Module[];
  questions: Question[];
  rules: Rule[];
}

export interface GenerationResult {
  setupId: string | null;
  derived: DerivedVariables;
  visibleQuestionKeys: string[];
  activeAnswers: AnswersMap;
  matchedRuleIds: string[];
  entries: GeneratedEntry[];
}

export interface EntryUpdateDiff {
  existing: TripEntry;
  next: GeneratedEntry;
  changedFields: Array<'name' | 'qty' | 'location_path' | 'sources' | 'due' | 'assignee'>;
}

export interface PreservedEntryNote {
  existing: TripEntry;
  reason: 'done' | 'skipped' | 'added_late' | 'booking_linked';
  expectedQty?: number;
}

export interface RegenerateDiff {
  toAdd: GeneratedEntry[];
  toUpdate: EntryUpdateDiff[];
  toRemove: TripEntry[];
  preserved: PreservedEntryNote[];
}
