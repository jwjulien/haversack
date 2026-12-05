import type { Item, ItemLocation, Location, Setup } from '@/engine';
import type {
  CatalogCommand,
  ItemCreatePayload,
  ItemLocationSetPayload,
  ItemUpdatePayload,
  LocationCreatePayload,
  LocationUpdatePayload,
  SetupCreatePayload,
  SetupUpdatePayload,
} from './types';
import { validateCatalogCommand, type CatalogSnapshot } from './validators';

export interface CatalogGateway {
  createSetup(payload: SetupCreatePayload): Promise<Setup>;
  updateSetup(payload: SetupUpdatePayload): Promise<Setup>;
  deleteSetup(id: string): Promise<void>;

  createLocation(payload: LocationCreatePayload): Promise<Location>;
  updateLocation(payload: LocationUpdatePayload): Promise<Location>;
  deleteLocation(id: string): Promise<void>;

  createItem(payload: ItemCreatePayload): Promise<Item>;
  updateItem(payload: ItemUpdatePayload): Promise<Item>;
  deleteItem(id: string): Promise<void>;

  setItemLocation(payload: ItemLocationSetPayload): Promise<ItemLocation | null>;
}

/**
 * Validates and executes a typed CatalogCommand through the provided gateway.
 */
export async function dispatchCatalogCommand(
  command: CatalogCommand,
  snapshot: CatalogSnapshot,
  gateway: CatalogGateway,
): Promise<unknown> {
  validateCatalogCommand(command, snapshot);

  switch (command.type) {
    case 'setup.create':
      return gateway.createSetup(command.payload);
    case 'setup.update':
      return gateway.updateSetup(command.payload);
    case 'setup.delete':
      return gateway.deleteSetup(command.payload.id);

    case 'location.create':
      return gateway.createLocation(command.payload);
    case 'location.update':
      return gateway.updateLocation(command.payload);
    case 'location.delete':
      return gateway.deleteLocation(command.payload.id);

    case 'item.create':
      return gateway.createItem(command.payload);
    case 'item.update':
      return gateway.updateItem(command.payload);
    case 'item.delete':
      return gateway.deleteItem(command.payload.id);

    case 'itemLocation.set':
      return gateway.setItemLocation(command.payload);
  }
}
