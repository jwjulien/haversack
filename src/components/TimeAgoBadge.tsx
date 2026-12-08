import { Show } from 'solid-js';
import { formatRelativeDate } from '@/engine';

export interface TimeAgoBadgeProps {
  date: string | null | undefined;
  endDate?: string | null;
  class?: string;
}

export function TimeAgoBadge(props: TimeAgoBadgeProps) {
  const label = () => formatRelativeDate(props.date, props.endDate);
  const title = () => {
    if (!props.date) return undefined;
    return props.endDate && props.endDate !== props.date
      ? `${props.date} → ${props.endDate}`
      : props.date;
  };

  return (
    <Show when={label()}>
      {(text) => (
        <span
          class={props.class ? `pill pill-timeago ${props.class}` : 'pill pill-timeago'}
          title={title()}
        >
          {text()}
        </span>
      )}
    </Show>
  );
}
