import { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  ListOrdered,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { ThemeMode, Track } from '../types/music';
import type { TrackSearchSuggestion } from '../utils/searchSuggestions';
import { CoverArt } from './CoverArt';

interface TopBarProps {
  searchQuery: string;
  searchPlaceholder?: string;
  searchSuggestions?: TrackSearchSuggestion[];
  showSearchSuggestions?: boolean;
  dismissNonce?: number;
  queueCount: number;
  isQueueOpen: boolean;
  isScanning: boolean;
  isNativeAndroid: boolean;
  theme: ThemeMode;
  onSearchChange: (q: string) => void;
  onSearchSubmit?: (q: string) => void;
  onSelectSuggestion?: (track: Track) => void;
  onToggleQueue: () => void;
  onRescan: () => void;
  onImportFiles: () => void;
  onToggleTheme: () => void;
  onNavigateHome: () => void;
}

export function TopBar({
  searchQuery,
  searchPlaceholder = 'Filter tracks, artists, albums, folders...',
  searchSuggestions = [],
  showSearchSuggestions = false,
  dismissNonce = 0,
  queueCount,
  isQueueOpen,
  isScanning,
  isNativeAndroid,
  theme,
  onSearchChange,
  onSearchSubmit,
  onSelectSuggestion,
  onToggleQueue,
  onRescan,
  onImportFiles,
  onToggleTheme,
  onNavigateHome,
}: TopBarProps) {
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchFormRef = useRef<HTMLFormElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const suppressInputUntilRef = useRef(0);

  const closeAndBlurSearch = (suppressMs = 350) => {
    suppressInputUntilRef.current = Date.now() + suppressMs;
    setSuggestionsOpen(false);
    const inputEl = searchInputRef.current;
    if (inputEl) {
      inputEl.value = '';
      if (typeof document !== 'undefined' && document.activeElement === inputEl) {
        inputEl.blur();
      } else {
        inputEl.blur();
      }
    }
  };

  const hasQuery = searchQuery.trim().length > 0;
  const shouldRenderDropdown =
    Boolean(showSearchSuggestions) && hasQuery && suggestionsOpen;

  useEffect(() => {
    if (!hasQuery || !showSearchSuggestions) {
      setSuggestionsOpen(false);
    }
  }, [hasQuery, showSearchSuggestions]);

  useEffect(() => {
    if (dismissNonce > 0) {
      closeAndBlurSearch(300);
    }
  }, [dismissNonce]);

  useEffect(() => {
    if (!shouldRenderDropdown) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (searchFormRef.current && target && searchFormRef.current.contains(target)) {
        return;
      }
      setSuggestionsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setSuggestionsOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [shouldRenderDropdown]);

  return (
    <header className="pt-safe sticky top-0 z-20 bg-white/85 dark:bg-[#111115]/85 backdrop-blur-xl border-b hairline-border-b border-black/[0.05] dark:border-white/[0.05] shrink-0">
      <div className="px-4 sm:px-8 py-2.5 lg:py-0 lg:h-16 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4">
        {/* Mobile Brand */}
        <button
          type="button"
          onClick={onNavigateHome}
          className="lg:hidden flex items-center gap-2 whitespace-nowrap shrink-0 order-1"
        >
          <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-[var(--accent-contrast)] flex items-center justify-center shadow-xs">
            <svg
              viewBox="0 0 20 20"
              aria-hidden="true"
              className="w-3.5 h-3.5 fill-none stroke-current"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <line x1="4" y1="12" x2="4" y2="8" />
              <line x1="8" y1="15" x2="8" y2="5" />
              <line x1="12" y1="13" x2="12" y2="7" />
              <line x1="16" y1="16" x2="16" y2="4" />
            </svg>
          </span>
          <span className="font-bold text-[17px] tracking-[-0.03em] text-[#111114] dark:text-[#F4F4F7]">
            Cadence
          </span>
        </button>

        {/* Right Controls */}
        <div className="flex items-center gap-2 order-2 sm:order-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
            }
            className="lg:hidden min-w-[38px] min-h-[38px] rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#1A1A21] flex items-center justify-center text-[#5C5C66] dark:text-[#9A9AA6]"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>

          {isNativeAndroid ? (
            <button
              type="button"
              onClick={onRescan}
              disabled={isScanning}
              aria-label="Scan device audio library"
              className="min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#1A1A21] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-[#23232C] inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--accent-ink)] ${
                  isScanning ? 'animate-spin' : ''
                }`}
              />
              <span>{isScanning ? 'Scanning...' : 'Scan'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onImportFiles}
              className="min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#1A1A21] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] hover:bg-black/[0.04] dark:hover:bg-[#23232C] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span className="hidden sm:inline">Add Audio</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleQueue}
            aria-label={isQueueOpen ? 'Hide queue' : 'Show queue'}
            aria-expanded={isQueueOpen}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-full border hairline-border text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              isQueueOpen
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)] shadow-xs'
                : 'bg-[#F5F5F7] dark:bg-[#1A1A21] border-black/[0.08] dark:border-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
            }`}
          >
            <ListOrdered className="w-4 h-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">Queue</span>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                isQueueOpen
                  ? 'opacity-90'
                  : 'text-[#8A8A94] dark:text-[#6C6C78]'
              }`}
            >
              {queueCount}
            </span>
          </button>
        </div>

        {/* Search Capsule & Dynamic Suggestions */}
        <form
          ref={searchFormRef}
          onSubmit={(e) => {
            e.preventDefault();
            closeAndBlurSearch(250);
            onSearchSubmit?.(searchQuery);
          }}
          className="relative w-full sm:flex-1 sm:max-w-md order-3 sm:order-2"
        >
          <label htmlFor="catalog-search" className="sr-only">
            {searchPlaceholder}
          </label>
          <Search
            className="w-4 h-4 text-[#8A8A94] dark:text-[#6C6C78] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            ref={searchInputRef}
            id="catalog-search"
            type="text"
            role="searchbox"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={searchQuery}
            onFocus={(e) => {
              if (Date.now() < suppressInputUntilRef.current) {
                e.currentTarget.blur();
                setSuggestionsOpen(false);
                return;
              }
              if (showSearchSuggestions && searchQuery.trim().length > 0) {
                setSuggestionsOpen(true);
              }
            }}
            onChange={(e) => {
              if (Date.now() < suppressInputUntilRef.current) {
                e.currentTarget.value = '';
                setSuggestionsOpen(false);
                return;
              }
              const nextVal = e.target.value;
              onSearchChange(nextVal);
              if (showSearchSuggestions && nextVal.trim().length > 0) {
                setSuggestionsOpen(true);
              } else {
                setSuggestionsOpen(false);
              }
            }}
            placeholder={searchPlaceholder}
            aria-expanded={shouldRenderDropdown}
            aria-controls={shouldRenderDropdown ? 'search-suggestions-listbox' : undefined}
            className="w-full h-9 sm:h-10 pl-10 pr-12 bg-[#EFEFF4] dark:bg-[#191920] border hairline-border border-black/[0.04] dark:border-white/[0.05] hover:border-black/[0.1] dark:hover:border-white/[0.1] focus:border-[var(--accent)] focus:bg-white dark:focus:bg-[#1E1E26] rounded-full text-sm text-[#111114] dark:text-[#F4F4F7] placeholder-[#8A8A94] dark:placeholder-[#6C6C78] focus:outline-none transition-colors"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSuggestionsOpen(false);
                onSearchChange('');
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#8A8A94] dark:text-[#6C6C78] hover:text-[#111114] dark:hover:text-[#F4F4F7] rounded-full"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden md:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono text-[#8A8A94] dark:text-[#6C6C78] bg-white/80 dark:bg-[#23232C] rounded border hairline-border border-black/[0.06] dark:border-white/[0.06] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              /
            </kbd>
          )}

          {shouldRenderDropdown && (
            <div
              id="search-suggestions-listbox"
              role="listbox"
              data-testid="search-suggestions-dropdown"
              aria-label="Matching local tracks"
              className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-2xl bg-white/95 dark:bg-[#191922]/95 backdrop-blur-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-80 overflow-y-auto py-1.5"
            >
              {searchSuggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-[#5C5C66] dark:text-[#9A9AA6] text-center">
                  No matching tracks found
                </div>
              ) : (
                searchSuggestions.map((item) => (
                  <button
                    key={item.track.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    data-testid="search-suggestion-item"
                    data-track-id={item.track.id}
                    onClick={() => {
                      closeAndBlurSearch(350);
                      onSelectSuggestion?.(item.track);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <CoverArt
                      src={item.track.artworkUrl}
                      thumbnailSrc={item.track.thumbnailUrl}
                      alt={`${item.track.album} artwork`}
                      size="sm"
                      className="w-9 h-9 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#111114] dark:text-[#F4F4F7] truncate">
                        {item.track.title}
                      </p>
                      <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] truncate">
                        {item.track.artist}
                        {item.track.album ? ` · ${item.track.album}` : ''}
                      </p>
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07] font-mono text-[10px] uppercase tracking-wider text-[#5C5C66] dark:text-[#9A9AA6] shrink-0">
                      {item.track.formatLabel}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </form>
      </div>
    </header>
  );
}
