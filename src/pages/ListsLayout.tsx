import { A, type RouteSectionProps } from '@solidjs/router';
import { Layers, Package, SlidersHorizontal } from 'lucide-solid';
import { For } from 'solid-js';
import { RequireAuth } from '@/components/RequireAuth';

const LISTS_SECTIONS = [
  { href: '/lists/catalog', label: 'Catalog', icon: Package },
  { href: '/lists/modules', label: 'Modules', icon: Layers },
  { href: '/lists/rules', label: 'Rules & Order Form', icon: SlidersHorizontal },
] as const;

export function ListsLayout(props: RouteSectionProps) {
  return (
    <RequireAuth>
      <div class="lists-shell">
        <nav class="lists-subnav" aria-label="Lists sections">
          <For each={LISTS_SECTIONS}>
            {(item) => {
              const Icon = item.icon;
              return (
                <A href={item.href} class="lists-subnav-link" activeClass="active">
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </A>
              );
            }}
          </For>
        </nav>
        {props.children}
      </div>
    </RequireAuth>
  );
}
