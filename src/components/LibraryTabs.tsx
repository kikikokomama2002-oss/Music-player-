import { Disc, FolderOpen, Heart, Mic2, Music2 } from 'lucide-react';
import type { ViewTab } from '../types/music';

interface LibraryTabsProps {
  activeView: ViewTab;
  counts?: {
    tracks?: number;
    albums?: number;
    artists?: number;
    folders?: number;
    favorites?: number;
  };
  onSelectView: (view: ViewTab) => void;
}

export function LibraryTabs({
  activeView,
  counts,
  onSelectView,
}: LibraryTabsProps) {
  const tabs: {
    id: ViewTab;
    label: string;
    icon: typeof Music2;
    count?: number;
  }[] = [
    { id: 'tracks', label: 'Tracks', icon: Music2, count: counts?.tracks },
    { id: 'albums', label: 'Albums', icon: Disc, count: counts?.albums },
    { id: 'artists', label: 'Artists', icon: Mic2, count: counts?.artists },
    { id: 'folders', label: 'Folders', icon: FolderOpen, count: counts?.folders },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: counts?.favorites },
  ];

  return (
    <div
      role="tablist"
      aria-label="Library sections"
      className="flex items-center gap-1 overflow-x-auto border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06] pb-0 -mx-1 px-1"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = activeView === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectView(tab.id)}
            className={`relative min-h-[42px] px-3.5 py-2 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              active
                ? 'text-[#111114] dark:text-[#F4F4F7]'
                : 'text-[#5C5C66] dark:text-[#8E8E9B] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
            }`}
          >
            <Icon
              className={`w-3.5 h-3.5 ${active ? 'text-[var(--accent-ink)]' : ''}`}
              strokeWidth={active ? 2.1 : 1.75}
            />
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && tab.count > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active
                    ? 'text-[var(--accent-ink)]'
                    : 'text-[#8A8A94] dark:text-[#666674]'
                }`}
              >
                {tab.count}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-2 right-2 h-[2px] rounded-full bg-[var(--accent)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
