import { Dialog } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { NAV_GROUP_LABELS, navFeaturesByGroup } from '@/registry';
import type { NavGroup } from '@/registry/types';
import type { AppState } from '@/state/store';

export function AppLauncherDialog({
  open,
  onClose,
  appState,
  activeId,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  appState: AppState;
  activeId: string;
  onNavigate: (href: string) => void;
}) {
  const groups: NavGroup[] = ['study', 'review', 'manage'];

  return (
    <Dialog open={open} title="全部功能" onClose={onClose}>
      <div class="space-y-5 max-h-[65vh] overflow-y-auto pr-1">
        {groups.map(group => {
          const items = navFeaturesByGroup(group);
          if (!items.length) return null;
          return (
            <div key={group}>
              <div class="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                {NAV_GROUP_LABELS[group]}
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {items.map(feature => {
                  const selected = feature.id === activeId;
                  const badge = feature.nav?.badge?.(appState);
                  return (
                    <button
                      key={feature.id}
                      type="button"
                      onClick={() => {
                        onNavigate(`#${feature.route}`);
                        onClose();
                      }}
                      class={`md-press relative flex flex-col items-center gap-2 rounded-2xl border p-3.5 text-center cursor-pointer ${
                        selected
                          ? 'border-primary bg-primary-container/70 text-on-primary-container'
                          : 'border-outline-variant/60 bg-surface-low text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span
                        class={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${
                          selected ? 'bg-primary text-on-primary' : 'bg-secondary-container text-on-secondary-container'
                        }`}
                      >
                        <Icon name={feature.nav!.icon} size={20} />
                      </span>
                      <span class="text-[13px] font-medium leading-tight">{feature.title}</span>
                      {badge != null && badge > 0 && (
                        <span class="absolute right-2.5 top-2.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-on-primary">
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
