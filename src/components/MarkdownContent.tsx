import { Show, createMemo } from 'solid-js';
import { renderMarkdownToHtml } from '@/engine';

export interface MarkdownContentProps {
  content: string | null | undefined;
  class?: string;
}

export function MarkdownContent(props: MarkdownContentProps) {
  const html = createMemo(() => renderMarkdownToHtml(props.content));

  return (
    <Show when={html()}>
      {(rendered) => (
        <div
          class={props.class ? `md-content ${props.class}` : 'md-content'}
          innerHTML={rendered()}
        />
      )}
    </Show>
  );
}
