import { Calendar, ChevronDown, ChevronRight, CloudRain, RefreshCw, Thermometer, WifiOff } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import {
  SHORT_MONTH_NAMES,
  buildPackingClimateTags,
  formatShortDateWindow,
  formatTemp,
  formatTempRange,
  type BaseClimateSummary,
  type MonthlyClimateStat,
  type TripClimateCache,
} from '@/engine';
import { setTempUnit, tempUnit } from '@/lib/weather';

export interface TripClimateCardProps {
  climate: TripClimateCache | null;
  hasCoordinates: boolean;
  isDated: boolean;
  loading: boolean;
  error: string | null;
  isOnline: boolean;
  compact?: boolean;
  onRefresh: () => void;
  onOpenPlaces?: () => void;
}

export function TripClimateCard(props: TripClimateCardProps) {
  const [showAnnualOnDated, setShowAnnualOnDated] = createSignal(false);
  const [selectedMonth, setSelectedMonth] = createSignal<number | null>(null);

  const unit = () => tempUnit();

  const yearSpanLabel = createMemo(() => {
    const c = props.climate;
    if (!c) return '';
    const years = Math.max(1, c.yearsEnd - c.yearsStart + 1);
    return `${years}-yr avg (${c.yearsStart}–${c.yearsEnd})`;
  });

  const envelopeTags = createMemo(() => {
    const env = props.climate?.envelope;
    if (!env) return [];
    return buildPackingClimateTags(
      {
        minLowF: env.minExpectedLowF,
        maxHighF: env.maxExpectedHighF,
        rainDayPct: env.maxRainDayPct,
      },
      unit(),
    );
  });

  const renderAnnualStrip = (base: BaseClimateSummary) => {
    const months = () => base.monthly ?? [];
    const bounds = createMemo(() => {
      const list = months();
      if (list.length === 0) return { minF: 0, maxF: 100 };
      let minF = Infinity;
      let maxF = -Infinity;
      for (const m of list) {
        if (m.avgLowF < minF) minF = m.avgLowF;
        if (m.avgHighF > maxF) maxF = m.avgHighF;
      }
      return { minF, maxF: Math.max(maxF, minF + 10) };
    });

    const activeMonthStat = createMemo<MonthlyClimateStat | null>(() => {
      const sel = selectedMonth();
      if (sel === null) return null;
      return months().find((m) => m.month === sel) ?? null;
    });

    return (
      <div class="climate-annual-block">
        <Show when={(props.climate?.bases.length ?? 0) > 1}>
          <div class="climate-annual-base-title">{base.label}</div>
        </Show>
        <div class="climate-month-grid" role="list" aria-label={`Monthly climate for ${base.label}`}>
          <For each={months()}>
            {(m) => {
              const span = () => bounds().maxF - bounds().minF;
              const bottomPct = () =>
                Math.max(0, Math.min(100, ((m.avgLowF - bounds().minF) / span()) * 100));
              const heightPct = () =>
                Math.max(10, Math.min(100 - bottomPct(), ((m.avgHighF - m.avgLowF) / span()) * 100));
              const isSelected = () => selectedMonth() === m.month;
              const label = () => SHORT_MONTH_NAMES[m.month - 1];
              return (
                <button
                  type="button"
                  role="listitem"
                  class="climate-month-col"
                  classList={{ active: isSelected() }}
                  title={`${label()}: High ${formatTemp(m.avgHighF, unit())}, Low ${formatTemp(m.avgLowF, unit())}, Rain ~${m.rainDayPct}% of days`}
                  onClick={() =>
                    setSelectedMonth((prev) => (prev === m.month ? null : m.month))
                  }
                >
                  <span class="climate-month-high">{formatTemp(m.avgHighF, unit()).replace(/°[FC]/, '°')}</span>
                  <div class="climate-temp-track" aria-hidden="true">
                    <div
                      class="climate-temp-bar"
                      style={{
                        bottom: `${bottomPct()}%`,
                        height: `${heightPct()}%`,
                      }}
                    />
                  </div>
                  <span class="climate-month-low">{formatTemp(m.avgLowF, unit()).replace(/°[FC]/, '°')}</span>
                  <span
                    class="climate-month-rain"
                    classList={{ wet: m.rainDayPct >= 40 }}
                    title={`Rain on ~${m.rainDayPct}% of days`}
                  >
                    {m.rainDayPct}%
                  </span>
                  <span class="climate-month-name">{label()}</span>
                </button>
              );
            }}
          </For>
        </div>

        <Show when={activeMonthStat()}>
          {(stat) => {
            const tags = () =>
              buildPackingClimateTags(
                {
                  minLowF: stat().avgLowF,
                  maxHighF: stat().avgHighF,
                  rainDayPct: stat().rainDayPct,
                },
                unit(),
              );
            return (
              <div class="climate-month-detail">
                <div class="climate-month-detail-text">
                  <strong>
                    {SHORT_MONTH_NAMES[stat().month - 1]} at {base.label}:
                  </strong>{' '}
                  Avg high {formatTemp(stat().avgHighF, unit())}, avg low{' '}
                  {formatTemp(stat().avgLowF, unit())}, rain on ~{stat().rainDayPct}% of days.
                </div>
                <div class="chip-list">
                  <For each={tags()}>
                    {(tag) => (
                      <span class={`pill climate-tag climate-tag-${tag.tone}`}>{tag.label}</span>
                    )}
                  </For>
                </div>
              </div>
            );
          }}
        </Show>
      </div>
    );
  };

  return (
    <Show
      when={props.hasCoordinates || props.climate}
      fallback={
        <Show when={!props.compact}>
          <div class="card climate-card climate-card-empty">
            <div class="climate-header">
              <div class="climate-title-wrap">
                <Thermometer size={16} aria-hidden="true" />
                <h3 class="card-title" style={{ margin: 0 }}>
                  {props.isDated ? 'Typical Weather' : 'Annual Climate Guide'}
                </h3>
              </div>
              <Show when={props.onOpenPlaces}>
                <button type="button" class="btn btn-sm" onClick={() => props.onOpenPlaces?.()}>
                  Add mapped destination
                </button>
              </Show>
            </div>
            <p class="list-row-sub" style={{ margin: 0 }}>
              Add coordinates to a linked Destination or Lodging stay to see 5-year historical
              temperatures, rain likelihood, and Order Form packing suggestions.
            </p>
          </div>
        </Show>
      }
    >
      <div class="card climate-card" classList={{ 'climate-card-compact': Boolean(props.compact) }}>
        <div class="climate-header">
          <div class="climate-title-wrap">
            <Thermometer size={16} aria-hidden="true" />
            <h3 class="card-title" style={{ margin: 0 }}>
              {props.climate?.mode === 'annual' || (!props.climate && !props.isDated)
                ? 'Annual Climate Guide'
                : 'Typical Weather'}
            </h3>
            <Show when={yearSpanLabel()}>
              {(lbl) => <span class="pill">{lbl()}</span>}
            </Show>
          </div>

          <div class="climate-controls">
            <div class="climate-unit-toggle" role="group" aria-label="Temperature unit">
              <button
                type="button"
                class="climate-unit-btn"
                classList={{ active: unit() === 'F' }}
                aria-pressed={unit() === 'F'}
                onClick={() => setTempUnit('F')}
              >
                °F
              </button>
              <button
                type="button"
                class="climate-unit-btn"
                classList={{ active: unit() === 'C' }}
                aria-pressed={unit() === 'C'}
                onClick={() => setTempUnit('C')}
              >
                °C
              </button>
            </div>

            <button
              type="button"
              class="icon-btn"
              title={props.isOnline ? 'Refresh historical climate from Open-Meteo' : 'Offline'}
              aria-label="Refresh historical climate"
              disabled={props.loading || !props.isOnline}
              onClick={() => props.onRefresh()}
            >
              <RefreshCw size={14} classList={{ spin: props.loading }} />
            </button>
          </div>
        </div>

        <Show when={props.loading && !props.climate}>
          <p class="list-row-sub" style={{ margin: 0 }}>
            Loading 5-year historical climate from Open-Meteo…
          </p>
        </Show>

        <Show when={!props.loading && !props.climate && !props.isOnline}>
          <div class="climate-offline-note">
            <WifiOff size={14} aria-hidden="true" />
            <span>Offline — historical climate will load automatically when you reconnect.</span>
          </div>
        </Show>

        <Show when={props.error && !props.climate}>
          <p class="list-row-sub" style={{ margin: 0, color: 'var(--danger)' }}>
            {props.error}
          </p>
        </Show>

        <Show when={props.climate}>
          {(climate) => (
            <div class="climate-body">
              {/* Dated trip view */}
              <Show when={climate().mode === 'dated'}>
                <Show when={climate().envelope}>
                  {(env) => (
                    <div class="climate-envelope">
                      <Show when={climate().bases.length > 1}>
                        <div class="climate-envelope-line">
                          <strong>Overall trip range:</strong>{' '}
                          {formatTemp(env().minExpectedLowF, unit())} –{' '}
                          {formatTemp(env().maxExpectedHighF, unit())} · Rain up to{' '}
                          {env().maxRainDayPct}% of days
                        </div>
                      </Show>
                      <div class="chip-list">
                        <For each={envelopeTags()}>
                          {(tag) => (
                            <span class={`pill climate-tag climate-tag-${tag.tone}`}>
                              {tag.label}
                            </span>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </Show>

                <div class="climate-bases-list">
                  <For each={climate().bases}>
                    {(base) => {
                      const winLabel = () => formatShortDateWindow(base.startDate, base.endDate);
                      return (
                        <Show when={base.window}>
                          {(win) => (
                            <div class="climate-base-row">
                              <div class="climate-base-meta">
                                <span class="climate-base-name">{base.label}</span>
                                <Show when={winLabel()}>
                                  {(wl) => (
                                    <span class="pill pill-warm">
                                      <Calendar size={11} aria-hidden="true" style={{ 'margin-right': '3px' }} />
                                      {wl()}
                                    </span>
                                  )}
                                </Show>
                              </div>
                              <div class="climate-base-stats">
                                <span>
                                  Highs{' '}
                                  <strong>
                                    {formatTempRange(win().highP25F, win().highP75F, unit())}
                                  </strong>
                                </span>
                                <span class="climate-dot">·</span>
                                <span>
                                  Lows{' '}
                                  <strong>
                                    {formatTempRange(win().lowP25F, win().lowP75F, unit())}
                                  </strong>
                                </span>
                                <span class="climate-dot">·</span>
                                <span class="climate-rain-stat">
                                  <CloudRain size={13} aria-hidden="true" />
                                  Rain ~<strong>{win().rainDayPct}%</strong> of days
                                </span>
                              </div>
                            </div>
                          )}
                        </Show>
                      );
                    }}
                  </For>
                </div>

                <Show when={!props.compact && climate().bases.some((b) => b.monthly.length === 12)}>
                  <div class="climate-annual-toggle-wrap">
                    <button
                      type="button"
                      class="climate-annual-toggle"
                      onClick={() => setShowAnnualOnDated((v) => !v)}
                    >
                      <Show
                        when={showAnnualOnDated()}
                        fallback={<ChevronRight size={14} aria-hidden="true" />}
                      >
                        <ChevronDown size={14} aria-hidden="true" />
                      </Show>
                      <span>
                        {showAnnualOnDated()
                          ? 'Hide full year (Jan–Dec)'
                          : 'View full year (Jan–Dec) to compare dates'}
                      </span>
                    </button>
                    <Show when={showAnnualOnDated()}>
                      <div class="climate-annual-list">
                        <For each={climate().bases}>{(base) => renderAnnualStrip(base)}</For>
                      </div>
                    </Show>
                  </div>
                </Show>
              </Show>

              {/* Undated / Idea trip view: Annual Jan-Dec Summary */}
              <Show when={climate().mode === 'annual'}>
                <p class="list-row-sub" style={{ margin: 0 }}>
                  No dates chosen yet — compare typical monthly highs, lows, and rainy-day % to
                  pick the best season. Tap any month for packing takeaways.
                </p>
                <div class="climate-annual-list">
                  <For each={climate().bases}>{(base) => renderAnnualStrip(base)}</For>
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>
    </Show>
  );
}
