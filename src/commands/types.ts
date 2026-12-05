import type { DueAnchor, ItemKind, LocationRef } from '@/engine';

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
  | { type: 'itemLocation.set'; payload: ItemLocationSetPayload; summary: string };

export class CommandValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandValidationError';
  }
}
