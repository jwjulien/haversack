import { CheckSquare, Package, SlidersHorizontal, WifiOff } from 'lucide-solid';
import { Match, Show, Switch, createMemo } from 'solid-js';
import { PackingTab } from '@/components/trips/PackingTab';
import { PunchListTab } from '@/components/trips/PunchListTab';
import { RegenerateTab } from '@/components/trips/RegenerateTab';
import type {
  BookingReminderSuggestion,
  Destination,
  GenerationCatalog,
  Lodging,
  Transit,
  TripClimateCache,
  TripEntry,
  Visit,
} from '@/engine';
import type { HouseholdUser } from '@/lib/pb-catalog';
import type { TripRecord } from '@/lib/pb-trips';

export const TRIP_LIST_SECTIONS = ['packing', 'punch', 'order'] as const;

export type TripListSection = (typeof TRIP_LIST_SECTIONS)[number];

export interface TripListsTabProps {
  section: TripListSection;
  onSelectSection: (section: TripListSection) => void;
  trip: TripRecord;
  entries: TripEntry[];
  catalog: GenerationCatalog;
  lodgings: Lodging[];
  transits: Transit[];
  visits: Visit[];
  destinations: Destination[];
  members: HouseholdUser[];
  usersById: Map<string, HouseholdUser>;
  isOnline?: boolean;
  canEdit?: boolean;
  climate?: TripClimateCache | null;
  climateHasCoords?: boolean;
  climateLoading?: boolean;
  climateError?: string | null;
  onRefreshClimate?: () => void;
  onToggleDone: (entry: TripEntry) => void;
  onSkip: (entry: TripEntry, reason: string) => void;
  onRestore: (entry: TripEntry) => void;
  onReassign: (entry: TripEntry, assigneeId: string | null) => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onMarkBookingEntityBooked?: (
    kind: 'lodging' | 'transit',
    entityId: string,
    confirmationNumber: string,
  ) => Promise<void>;
  onAddLatePack: (payload: {
    item: string | null;
    name: string;
    qty: number;
    location_path: string[];
    assignee?: string | null;
  }) => Promise<void>;
  onAddLateTask: (payload: {
    name: string;
    due: string | null;
    assignee: string | null;
  }) => Promise<void>;
  onOrderApplied: () => Promise<void>;
}

export function TripListsTab(props: TripListsTabProps) {
  const packCount = createMemo(() => props.entries.filter((e) => e.kind === 'pack').length);
  const taskCount = createMemo(() => props.entries.filter((e) => e.kind === 'task').length);

  return (
    <div class="tab-panel">
      <Show when={props.isOnline === false}>
        <div class="offline-readonly-notice">
          <WifiOff size={15} aria-hidden="true" />
          <span>Packing lists, punch lists, and order form are read-only while offline.</span>
        </div>
      </Show>
      <nav class="lists-subnav" role="tablist" aria-label="Trip lists sections">
        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'packing'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'packing' }}
          onClick={() => props.onSelectSection('packing')}
        >
          <Package size={15} aria-hidden="true" />
          <span>Packing List</span>
          <span class="tab-count">{packCount()}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'punch'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'punch' }}
          onClick={() => props.onSelectSection('punch')}
        >
          <CheckSquare size={15} aria-hidden="true" />
          <span>Punch List</span>
          <span class="tab-count">{taskCount()}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'order'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'order' }}
          onClick={() => props.onSelectSection('order')}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>{props.entries.length > 0 ? 'Order Form' : 'Order Form & Generate'}</span>
        </button>
      </nav>

      <Switch>
        <Match when={props.section === 'packing'}>
          <PackingTab
            entries={props.entries}
            catalogItems={props.catalog.items}
            members={props.members}
            usersById={props.usersById}
            onToggleDone={props.onToggleDone}
            onSkip={props.onSkip}
            onRestore={props.onRestore}
            onReassign={props.onReassign}
            onAddLate={props.onAddLatePack}
            onOpenOrderForm={() => props.onSelectSection('order')}
          />
        </Match>

        <Match when={props.section === 'punch'}>
          <PunchListTab
            trip={props.trip}
            entries={props.entries}
            lodgings={props.lodgings}
            transits={props.transits}
            visits={props.visits}
            destinations={props.destinations}
            canEdit={props.canEdit}
            members={props.members}
            usersById={props.usersById}
            onToggleDone={props.onToggleDone}
            onSkip={props.onSkip}
            onRestore={props.onRestore}
            onReassign={props.onReassign}
            onAcceptBookingReminder={props.onAcceptBookingReminder}
            onDismissBookingReminder={props.onDismissBookingReminder}
            onMarkBookingEntityBooked={props.onMarkBookingEntityBooked}
            onAddLateTask={props.onAddLateTask}
          />
        </Match>

        <Match when={props.section === 'order'}>
          <RegenerateTab
            trip={props.trip}
            entries={props.entries}
            catalog={props.catalog}
            lodgings={props.lodgings}
            transits={props.transits}
            visits={props.visits}
            destinations={props.destinations}
            climate={props.climate}
            climateHasCoords={props.climateHasCoords}
            climateLoading={props.climateLoading}
            climateError={props.climateError}
            isOnline={props.isOnline}
            onRefreshClimate={props.onRefreshClimate}
            onApplied={async () => {
              await props.onOrderApplied();
              props.onSelectSection('packing');
            }}
          />
        </Match>
      </Switch>
    </div>
  );
}
