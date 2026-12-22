import {
  BedDouble,
  BookOpen,
  Compass,
  MapPin,
  Plane,
} from 'lucide-solid';
import { Match, Show, Switch, createMemo, createSignal } from 'solid-js';
import { ItineraryOverviewTab } from '@/components/trips/ItineraryOverviewTab';
import { JournalTab } from '@/components/trips/JournalTab';
import { LodgingTab, type LodgingPrefill } from '@/components/trips/LodgingTab';
import { PlacesTab } from '@/components/trips/PlacesTab';
import { TransitTab, type TransitPrefill } from '@/components/trips/TransitTab';
import {
  computeTripLogisticsCoverage,
  type BookingReminderSuggestion,
  type Destination,
  type Expense,
  type ExpenseStatus,
  type IntakeDocumentTypeHint,
  type JournalEntry,
  type Lodging,
  type Transit,
  type TripClimateCache,
  type TripDocument,
  type TripEntry,
  type TripPhoto,
  type TripWaypoint,
  type Visit,
  type VisitVote,
} from '@/engine';
import type { HouseholdUser } from '@/lib/pb-catalog';
import type { TripRecord } from '@/lib/pb-trips';

export const ITINERARY_SECTIONS = [
  'overview',
  'places',
  'lodging',
  'transit',
  'journal',
] as const;

export type ItinerarySection = (typeof ITINERARY_SECTIONS)[number];

export interface ItineraryTabProps {
  section: ItinerarySection;
  onSelectSection: (section: ItinerarySection) => void;
  trip: TripRecord;
  allTrips: TripRecord[];
  destinations: Destination[];
  allVisits: Visit[];
  visitVotes: VisitVote[];
  lodgings: Lodging[];
  transits: Transit[];
  journalEntries: JournalEntry[];
  photos: TripPhoto[];
  documents?: TripDocument[];
  expenses: Expense[];
  entries?: TripEntry[];
  fileToken: string;
  usersById: Map<string, HouseholdUser>;
  pendingIds?: Set<string>;
  isOnline?: boolean;
  canEdit?: boolean;
  canVote?: boolean;
  climate?: TripClimateCache | null;
  climateHasCoords?: boolean;
  climateLoading?: boolean;
  climateError?: string | null;
  onRefreshClimate?: () => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onMarkBookingDone?: (entry: TripEntry) => void;
  onOpenPunchList?: () => void;
  onOpenAiImport?: (hint?: IntakeDocumentTypeHint) => void;
  onPromoteVisitToBudget: (visit: Visit, destination: Destination) => Promise<void>;
  onPromoteLodgingToBudget: (lodging: Lodging) => Promise<void>;
  onSplitLodgingToBudget: (
    lodging: Lodging,
    depositAmount: number,
    depositStatus: ExpenseStatus,
    depositDate: string | null,
  ) => Promise<void>;
  onAddLodgingBalanceToBudget: (
    lodging: Lodging,
    alreadyBudgetedAmount: number,
  ) => Promise<void>;
  onPromoteTransitToBudget: (transit: Transit) => Promise<void>;
  onOpenBudget: () => void;
  onUpdateWaypoints?: (waypoints: TripWaypoint[]) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function ItineraryTab(props: ItineraryTabProps) {
  const [lodgingPrefill, setLodgingPrefill] = createSignal<LodgingPrefill | null>(null);
  const [transitPrefill, setTransitPrefill] = createSignal<TransitPrefill | null>(null);
  const [discoverAnchorPrefill, setDiscoverAnchorPrefill] = createSignal<string | null>(null);

  const tripVisits = createMemo(() =>
    props.allVisits.filter((v) => v.trip === props.trip.id),
  );

  const coverage = createMemo(() =>
    computeTripLogisticsCoverage(props.trip, props.lodgings, props.transits),
  );

  const hasLodgingGap = createMemo(
    () => coverage().uncoveredNights.length > 0 || coverage().overlappingNights.length > 0,
  );

  const hasTransitGap = createMemo(() => coverage().interStayGaps.length > 0);

  const jumpToAddLodging = (prefill: LodgingPrefill) => {
    setLodgingPrefill(prefill);
    props.onSelectSection('lodging');
  };

  const jumpToAddTransit = (prefill: TransitPrefill) => {
    setTransitPrefill(prefill);
    props.onSelectSection('transit');
  };

  const jumpToDiscoverAnchor = (anchorId: string) => {
    setDiscoverAnchorPrefill(anchorId);
    props.onSelectSection('places');
  };

  return (
    <div class="tab-panel">
      <nav class="lists-subnav" role="tablist" aria-label="Itinerary sections">
        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'overview'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'overview' }}
          onClick={() => props.onSelectSection('overview')}
        >
          <Compass size={15} aria-hidden="true" />
          <span>Overview</span>
          <Show when={hasLodgingGap() || hasTransitGap()}>
            <span class="subtab-warn-dot" title="Schedule gaps detected" />
          </Show>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'places'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'places' }}
          onClick={() => props.onSelectSection('places')}
        >
          <MapPin size={15} aria-hidden="true" />
          <span>Places &amp; Visits</span>
          <span class="tab-count">{tripVisits().length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'lodging'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'lodging' }}
          onClick={() => props.onSelectSection('lodging')}
        >
          <BedDouble size={15} aria-hidden="true" />
          <span>Lodging</span>
          <span class="tab-count">{props.lodgings.length}</span>
          <Show when={hasLodgingGap()}>
            <span class="subtab-warn-dot" title="Uncovered or overlapping nights" />
          </Show>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'transit'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'transit' }}
          onClick={() => props.onSelectSection('transit')}
        >
          <Plane size={15} aria-hidden="true" />
          <span>Transit</span>
          <span class="tab-count">{props.transits.length}</span>
          <Show when={hasTransitGap()}>
            <span class="subtab-warn-dot" title="Missing transit between stays" />
          </Show>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={props.section === 'journal'}
          class="lists-subnav-link subtab-btn"
          classList={{ active: props.section === 'journal' }}
          onClick={() => props.onSelectSection('journal')}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Journal</span>
          <span class="tab-count">{props.journalEntries.length + props.photos.length}</span>
        </button>
      </nav>

      <Switch>
        <Match when={props.section === 'overview'}>
          <ItineraryOverviewTab
            trip={props.trip}
            destinations={props.destinations}
            visits={tripVisits()}
            lodgings={props.lodgings}
            transits={props.transits}
            entries={props.entries}
            climate={props.climate}
            climateHasCoords={props.climateHasCoords}
            climateLoading={props.climateLoading}
            climateError={props.climateError}
            isOnline={props.isOnline}
            canEdit={props.canEdit}
            onRefreshClimate={props.onRefreshClimate}
            onAcceptBookingReminder={props.onAcceptBookingReminder}
            onDismissBookingReminder={props.onDismissBookingReminder}
            onMarkBookingDone={props.onMarkBookingDone}
            onOpenPunchList={props.onOpenPunchList}
            onAddLodging={jumpToAddLodging}
            onAddTransit={jumpToAddTransit}
            onOpenSection={(s) => props.onSelectSection(s)}
            onOpenDiscoverAnchor={jumpToDiscoverAnchor}
            onUpdateWaypoints={props.onUpdateWaypoints}
          />
        </Match>

        <Match when={props.section === 'places'}>
          <PlacesTab
            trip={props.trip}
            allTrips={props.allTrips}
            destinations={props.destinations}
            lodgings={props.lodgings}
            allVisits={props.allVisits}
            visitVotes={props.visitVotes}
            usersById={props.usersById}
            photos={props.photos}
            documents={props.documents ?? []}
            expenses={props.expenses}
            entries={props.entries}
            canEdit={props.canEdit}
            canVote={props.canVote}
            isOnline={props.isOnline}
            fileToken={props.fileToken}
            pendingIds={props.pendingIds}
            onAcceptBookingReminder={props.onAcceptBookingReminder}
            onDismissBookingReminder={props.onDismissBookingReminder}
            onPromoteVisitToBudget={props.onPromoteVisitToBudget}
            onOpenBudget={props.onOpenBudget}
            onOpenOverview={() => props.onSelectSection('overview')}
            discoverAnchorPrefill={discoverAnchorPrefill()}
            onDiscoverAnchorPrefillConsumed={() => setDiscoverAnchorPrefill(null)}
            onRefresh={props.onRefresh}
          />
        </Match>

        <Match when={props.section === 'lodging'}>
          <LodgingTab
            trip={props.trip}
            destinations={props.destinations}
            lodgings={props.lodgings}
            expenses={props.expenses}
            entries={props.entries}
            canEdit={props.canEdit}
            documents={props.documents ?? []}
            fileToken={props.fileToken}
            prefill={lodgingPrefill()}
            onPrefillConsumed={() => setLodgingPrefill(null)}
            onAcceptBookingReminder={props.onAcceptBookingReminder}
            onDismissBookingReminder={props.onDismissBookingReminder}
            onPromoteLodgingToBudget={props.onPromoteLodgingToBudget}
            onSplitLodgingToBudget={props.onSplitLodgingToBudget}
            onAddLodgingBalanceToBudget={props.onAddLodgingBalanceToBudget}
            onOpenBudget={props.onOpenBudget}
            onOpenAiImport={props.onOpenAiImport ? () => props.onOpenAiImport?.('lodging') : undefined}
            onRefresh={props.onRefresh}
          />
        </Match>

        <Match when={props.section === 'transit'}>
          <TransitTab
            trip={props.trip}
            lodgings={props.lodgings}
            transits={props.transits}
            expenses={props.expenses}
            entries={props.entries}
            canEdit={props.canEdit}
            documents={props.documents ?? []}
            fileToken={props.fileToken}
            prefill={transitPrefill()}
            onPrefillConsumed={() => setTransitPrefill(null)}
            onAcceptBookingReminder={props.onAcceptBookingReminder}
            onDismissBookingReminder={props.onDismissBookingReminder}
            onPromoteTransitToBudget={props.onPromoteTransitToBudget}
            onOpenBudget={props.onOpenBudget}
            onOpenAiImport={props.onOpenAiImport ? () => props.onOpenAiImport?.('flight') : undefined}
            onRefresh={props.onRefresh}
          />
        </Match>

        <Match when={props.section === 'journal'}>
          <JournalTab
            trip={props.trip}
            visits={tripVisits()}
            lodgings={props.lodgings}
            transits={props.transits}
            destinations={props.destinations}
            journalEntries={props.journalEntries}
            photos={props.photos}
            fileToken={props.fileToken}
            usersById={props.usersById}
            pendingIds={props.pendingIds}
            isOnline={props.isOnline}
            canEdit={props.canEdit}
            onRefresh={props.onRefresh}
          />
        </Match>
      </Switch>
    </div>
  );
}
