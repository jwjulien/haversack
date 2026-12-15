import { A } from '@solidjs/router';
import { ExternalLink, X } from 'lucide-solid';
import { Show } from 'solid-js';
import type { GenerationCatalog } from '@/engine';
import type { ChangeSetRecord } from '@/lib/pb-change-sets';
import { ChangeSetReviewCard } from './ChangeSetReviewCard';

export interface ChangeSetReviewDrawerProps {
  changeSet: ChangeSetRecord | null;
  catalog: GenerationCatalog;
  isOnline: boolean;
  onClose: () => void;
  onApplied?: (appliedCount: number, title: string) => void | Promise<void>;
  onDiscarded?: (title: string) => void | Promise<void>;
}

export function ChangeSetReviewDrawer(props: ChangeSetReviewDrawerProps) {
  return (
    <Show when={props.changeSet}>
      {(cs) => (
        <div
          class="cs-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Review change set ${cs().title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) props.onClose();
          }}
        >
          <div class="cs-drawer-panel">
            <div class="cs-drawer-topbar">
              <div>
                <strong>Review Proposed Import</strong>
                <p class="cs-drawer-subtext">
                  Review or edit fields below before applying, or close to finish later on{' '}
                  <A href="/changes" onClick={props.onClose}>
                    /changes <ExternalLink size={11} aria-hidden="true" />
                  </A>
                  .
                </p>
              </div>
              <button
                type="button"
                class="btn btn-sm"
                aria-label="Close review drawer"
                onClick={props.onClose}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div class="cs-drawer-body">
              <ChangeSetReviewCard
                changeSet={cs()}
                catalog={props.catalog}
                isOnline={props.isOnline}
                inDrawer={true}
                onApplied={async (count, title) => {
                  await props.onApplied?.(count, title);
                  props.onClose();
                }}
                onDiscarded={async (title) => {
                  await props.onDiscarded?.(title);
                  props.onClose();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}
