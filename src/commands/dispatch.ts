import type {
  Destination,
  Item,
  ItemLocation,
  Location,
  Lodging,
  Module,
  Question,
  Rule,
  Setup,
  Spot,
  Transit,
  TripDocument,
} from '@/engine';
import type {
  CatalogCommand,
  DestinationCreatePayload,
  ItemCreatePayload,
  ItemLocationSetPayload,
  ItemUpdatePayload,
  LocationCreatePayload,
  LocationUpdatePayload,
  LodgingCreateCommandPayload,
  LodgingUpdateCommandPayload,
  ModuleCreatePayload,
  ModuleUpdatePayload,
  QuestionCreatePayload,
  QuestionUpdatePayload,
  RuleCreatePayload,
  RuleUpdatePayload,
  SetupCreatePayload,
  SetupUpdatePayload,
  SpotCreatePayload,
  TransitCreateCommandPayload,
  TransitUpdateCommandPayload,
  TripCreatePayload,
  TripDocumentUpdateCommandPayload,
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

  createModule(payload: ModuleCreatePayload): Promise<Module>;
  updateModule(payload: ModuleUpdatePayload): Promise<Module>;
  deleteModule(id: string): Promise<void>;

  createQuestion(payload: QuestionCreatePayload): Promise<Question>;
  updateQuestion(payload: QuestionUpdatePayload): Promise<Question>;
  deleteQuestion(id: string): Promise<void>;

  createRule(payload: RuleCreatePayload): Promise<Rule>;
  updateRule(payload: RuleUpdatePayload): Promise<Rule>;
  deleteRule(id: string): Promise<void>;

  createDestination?(payload: DestinationCreatePayload): Promise<Destination>;
  deleteDestination?(id: string): Promise<void>;
  createSpot?(payload: SpotCreatePayload): Promise<Spot>;
  deleteSpot?(id: string): Promise<void>;
  createTrip?(
    payload: TripCreatePayload,
    snapshot: CatalogSnapshot,
  ): Promise<{ id: string; name: string }>;
  deleteTrip?(id: string): Promise<void>;

  createLodging?(payload: LodgingCreateCommandPayload): Promise<Lodging>;
  updateLodging?(payload: LodgingUpdateCommandPayload): Promise<Lodging>;
  deleteLodging?(id: string): Promise<void>;

  createTransit?(payload: TransitCreateCommandPayload): Promise<Transit>;
  updateTransit?(payload: TransitUpdateCommandPayload): Promise<Transit>;
  deleteTransit?(id: string): Promise<void>;

  updateTripDocument?(payload: TripDocumentUpdateCommandPayload): Promise<TripDocument>;
  deleteTripDocument?(id: string): Promise<void>;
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

    case 'module.create':
      return gateway.createModule(command.payload);
    case 'module.update':
      return gateway.updateModule(command.payload);
    case 'module.delete':
      return gateway.deleteModule(command.payload.id);

    case 'module.addItem': {
      const mod = snapshot.modules.find((m) => m.id === command.payload.moduleId)!;
      if (mod.items.includes(command.payload.itemId)) {
        return mod;
      }
      return gateway.updateModule({
        id: mod.id,
        name: mod.name,
        description: mod.description,
        items: [...mod.items, command.payload.itemId],
      });
    }

    case 'module.removeItem': {
      const mod = snapshot.modules.find((m) => m.id === command.payload.moduleId)!;
      return gateway.updateModule({
        id: mod.id,
        name: mod.name,
        description: mod.description,
        items: mod.items.filter((id) => id !== command.payload.itemId),
      });
    }

    case 'question.create':
      return gateway.createQuestion(command.payload);
    case 'question.update':
      return gateway.updateQuestion(command.payload);
    case 'question.delete':
      return gateway.deleteQuestion(command.payload.id);

    case 'rule.create':
      return gateway.createRule(command.payload);
    case 'rule.update':
      return gateway.updateRule(command.payload);
    case 'rule.delete':
      return gateway.deleteRule(command.payload.id);

    case 'destination.create':
      if (!gateway.createDestination) {
        throw new Error('CatalogGateway does not support destination.create.');
      }
      return gateway.createDestination(command.payload);

    case 'spot.create':
      if (!gateway.createSpot) {
        throw new Error('CatalogGateway does not support spot.create.');
      }
      return gateway.createSpot(command.payload);

    case 'trip.create':
      if (!gateway.createTrip) {
        throw new Error('CatalogGateway does not support trip.create.');
      }
      return gateway.createTrip(command.payload, snapshot);

    case 'lodging.create':
      if (!gateway.createLodging) {
        throw new Error('CatalogGateway does not support lodging.create.');
      }
      return gateway.createLodging(command.payload);

    case 'lodging.update': {
      if (!gateway.updateLodging) {
        throw new Error('CatalogGateway does not support lodging.update.');
      }
      const { _meta: _ignored, ...clean } = command.payload;
      return gateway.updateLodging(clean);
    }

    case 'transit.create':
      if (!gateway.createTransit) {
        throw new Error('CatalogGateway does not support transit.create.');
      }
      return gateway.createTransit(command.payload);

    case 'transit.update': {
      if (!gateway.updateTransit) {
        throw new Error('CatalogGateway does not support transit.update.');
      }
      const { _meta: _ignored, ...clean } = command.payload;
      return gateway.updateTransit(clean);
    }

    case 'tripDocument.update':
      if (!gateway.updateTripDocument) {
        throw new Error('CatalogGateway does not support tripDocument.update.');
      }
      return gateway.updateTripDocument(command.payload);
  }
}
