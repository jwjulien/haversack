import type {
  AnswerValue,
  Condition,
  DueAnchor,
  EstimatedCostUnit,
  ItemKind,
  LocationRef,
  QuestionOption,
  QuestionSuggestionRule,
  QuestionType,
  SpotCategory,
  SpotStance,
  TripStatus,
} from '@/engine';

export interface SetupCreatePayload {
  name: string;
  description?: string;
}

export interface SetupUpdatePayload {
  id: string;
  name: string;
  description?: string;
}

export interface SetupDeletePayload {
  id: string;
}

export interface LocationCreatePayload {
  name: string;
  parent: string | null;
  sort_order?: number;
}

export interface LocationUpdatePayload {
  id: string;
  name: string;
  parent: string | null;
  sort_order: number;
}

export interface LocationDeletePayload {
  id: string;
}

export interface ItemCreatePayload {
  /** Optional temporary ID (e.g. "$new_item_1") referenced by subsequent commands in a Change Set. */
  tempId?: string;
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
  /** Optional initial per-setup location overrides keyed by setupId. */
  setup_locations?: Record<string, LocationRef | null>;
}

export interface ItemUpdatePayload extends ItemCreatePayload {
  id: string;
}

export interface ItemDeletePayload {
  id: string;
}

export interface ItemLocationSetPayload {
  item: string;
  setup: string;
  target: LocationRef | null;
}

export interface ModuleCreatePayload {
  name: string;
  description?: string;
  items?: string[];
}

export interface ModuleUpdatePayload {
  id: string;
  name: string;
  description?: string;
  items: string[];
}

export interface ModuleDeletePayload {
  id: string;
}

export interface ModuleItemMembershipPayload {
  moduleId: string;
  itemId: string;
}

export interface QuestionCreatePayload {
  key: string;
  label: string;
  type: QuestionType;
  options?: QuestionOption[];
  default_value?: AnswerValue;
  order: number;
  show_when: Condition | null;
  suggest_from?: QuestionSuggestionRule[] | null;
}

export interface QuestionUpdatePayload extends QuestionCreatePayload {
  id: string;
}

export interface QuestionDeletePayload {
  id: string;
}

export interface RuleCreatePayload {
  name?: string;
  when: Condition | null;
  include_module: string | null;
  include_item: string | null;
  set_setup: string | null;
  qty_override: string | null;
  enabled: boolean;
  sort_order?: number;
}

export interface RuleUpdatePayload extends RuleCreatePayload {
  id: string;
}

export interface RuleDeletePayload {
  id: string;
}

export interface DestinationCreatePayload {
  /** Optional temporary ID (e.g. "$dest_1") referenced by subsequent spot.create or trip.create commands. */
  tempId?: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string;
}

export interface SpotCreatePayload {
  /** Optional temporary ID (e.g. "$spot_1") for chaining. */
  tempId?: string;
  destination: string;
  name: string;
  category: SpotCategory;
  stance?: SpotStance;
  recommended_by?: string;
  url?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  estimated_cost?: number | null;
  estimated_cost_currency?: string;
  estimated_cost_unit?: EstimatedCostUnit | null;
  attributes?: Record<string, string>;
  notes?: string;
}

export interface TripCreatePayload {
  name: string;
  start?: string | null;
  end?: string | null;
  destinations?: string[];
  members?: string[];
  answers?: Record<string, AnswerValue>;
  setup?: string | null;
  status?: TripStatus;
  notes?: string;
  /** When true (default), auto-generates packing & punch list entries from catalog rules and answers. */
  generate_list?: boolean;
}

export type CatalogCommand =
  | { type: 'setup.create'; payload: SetupCreatePayload; summary: string }
  | { type: 'setup.update'; payload: SetupUpdatePayload; summary: string }
  | { type: 'setup.delete'; payload: SetupDeletePayload; summary: string }
  | { type: 'location.create'; payload: LocationCreatePayload; summary: string }
  | { type: 'location.update'; payload: LocationUpdatePayload; summary: string }
  | { type: 'location.delete'; payload: LocationDeletePayload; summary: string }
  | { type: 'item.create'; payload: ItemCreatePayload; summary: string }
  | { type: 'item.update'; payload: ItemUpdatePayload; summary: string }
  | { type: 'item.delete'; payload: ItemDeletePayload; summary: string }
  | { type: 'itemLocation.set'; payload: ItemLocationSetPayload; summary: string }
  | { type: 'module.create'; payload: ModuleCreatePayload; summary: string }
  | { type: 'module.update'; payload: ModuleUpdatePayload; summary: string }
  | { type: 'module.delete'; payload: ModuleDeletePayload; summary: string }
  | { type: 'module.addItem'; payload: ModuleItemMembershipPayload; summary: string }
  | { type: 'module.removeItem'; payload: ModuleItemMembershipPayload; summary: string }
  | { type: 'question.create'; payload: QuestionCreatePayload; summary: string }
  | { type: 'question.update'; payload: QuestionUpdatePayload; summary: string }
  | { type: 'question.delete'; payload: QuestionDeletePayload; summary: string }
  | { type: 'rule.create'; payload: RuleCreatePayload; summary: string }
  | { type: 'rule.update'; payload: RuleUpdatePayload; summary: string }
  | { type: 'rule.delete'; payload: RuleDeletePayload; summary: string }
  | { type: 'destination.create'; payload: DestinationCreatePayload; summary: string }
  | { type: 'spot.create'; payload: SpotCreatePayload; summary: string }
  | { type: 'trip.create'; payload: TripCreatePayload; summary: string };

export class CommandValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandValidationError';
  }
}
