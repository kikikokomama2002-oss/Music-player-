import { RotateCcw, SlidersHorizontal, Star, X } from 'lucide-react';
import type { LibraryFilterState } from '../types/music';
import type { LibraryFilterFacets } from '../utils/libraryFilters';

interface LibraryFilterBarProps {
  filters: LibraryFilterState;
  facets: LibraryFilterFacets;
  activeCount: number;
  totalCount: number;
  filteredCount: number;
  onChangeFilters: (next: LibraryFilterState) => void;
  onClearFilters: () => void;
}

export function LibraryFilterBar({
  filters,
  facets,
  activeCount,
  totalCount,
  filteredCount,
  onChangeFilters,
  onClearFilters,
}: LibraryFilterBarProps) {
  const toggleGenre = (genre: string) => {
    const exists = filters.genres.includes(genre);
    onChangeFilters({
      ...filters,
      genres: exists
        ? filters.genres.filter((g) => g !== genre)
        : [...filters.genres, genre],
    });
  };

  const toggleFormat = (fmt: string) => {
    const exists = filters.formats.includes(fmt);
    onChangeFilters({
      ...filters,
      formats: exists
        ? filters.formats.filter((f) => f !== fmt)
        : [...filters.formats, fmt],
    });
  };

  const durationOptions: {
    id: LibraryFilterState['durationPreset'];
    label: string;
  }[] = [
    { id: 'all', label: 'Any Length' },
    { id: 'short', label: '< 2m' },
    { id: 'medium', label: '2–6m' },
    { id: 'long', label: '> 6m' },
  ];

  const dateAddedOptions: {
    id: LibraryFilterState['dateAddedPreset'];
    label: string;
  }[] = [
    { id: 'all', label: 'All Time' },
    { id: '7d', label: 'Last 7 Days' },
    { id: '30d', label: 'Last 30 Days' },
    { id: '90d', label: 'Last 90 Days' },
    { id: 'older', label: '90+ Days' },
  ];

  return (
    <section
      aria-label="Library Filters"
      className="p-4 sm:p-5 rounded-2xl bg-[#F4F4F8] dark:bg-[#16161C] border hairline-border border-black/[0.07] dark:border-white/[0.08] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[var(--accent-ink)]" />
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#111114] dark:text-[#F4F4F7]">
            Filter Library
          </h2>
          <span className="font-mono text-[11px] tabular-nums text-[#5C5C66] dark:text-[#9A9AA6]">
            {filteredCount} of {totalCount} shown
          </span>
        </div>

        {activeCount > 0 && (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-[32px] px-3 py-1 rounded-full bg-white dark:bg-[#22222B] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[var(--accent-ink)] inline-flex items-center gap-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.06]"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Clear All Filters ({activeCount})</span>
          </button>
        )}
      </div>

      {/* Format & Duration & Date Added */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
            Audio Format
          </p>
          {facets.formats.length === 0 ? (
            <p className="text-xs text-[#8A8A94]">No formats detected</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {facets.formats.map((fmt) => {
                const selected = filters.formats.includes(fmt);
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleFormat(fmt)}
                    className={`px-2.5 py-1 rounded-lg font-mono text-[11px] border hairline-border transition-colors ${
                      selected
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                        : 'bg-white dark:bg-[#0D0D12] border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#C4C4CC] hover:text-[#111114] dark:hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
            Track Duration
          </p>
          <div className="flex flex-wrap gap-1.5">
            {durationOptions.map((opt) => {
              const selected = filters.durationPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onChangeFilters({ ...filters, durationPreset: opt.id })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border hairline-border transition-colors ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'bg-white dark:bg-[#0D0D12] border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#C4C4CC] hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="filter-date-added"
            className="block text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
          >
            Date Added
          </label>
          <select
            id="filter-date-added"
            aria-label="Filter by date added"
            value={filters.dateAddedPreset}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                dateAddedPreset: e.target
                  .value as LibraryFilterState['dateAddedPreset'],
              })
            }
            className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
          >
            {dateAddedOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Artist / Album / Folder dropdowns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <label
            htmlFor="filter-artist-select"
            className="block text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
          >
            Artist
          </label>
          <select
            id="filter-artist-select"
            aria-label="Filter by artist"
            value={filters.artist}
            onChange={(e) =>
              onChangeFilters({ ...filters, artist: e.target.value })
            }
            className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
          >
            <option value="">All Artists ({facets.artists.length})</option>
            {facets.artists.map((artist) => (
              <option key={artist} value={artist}>
                {artist}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="filter-album-select"
            className="block text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
          >
            Album
          </label>
          <select
            id="filter-album-select"
            aria-label="Filter by album"
            value={filters.album}
            onChange={(e) =>
              onChangeFilters({ ...filters, album: e.target.value })
            }
            className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
          >
            <option value="">All Albums ({facets.albums.length})</option>
            {facets.albums.map((album) => (
              <option key={album} value={album}>
                {album}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="filter-folder-select"
            className="block text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
          >
            Folder (Pinned First)
          </label>
          <select
            id="filter-folder-select"
            aria-label="Filter by folder"
            value={filters.folderPath}
            onChange={(e) =>
              onChangeFilters({ ...filters, folderPath: e.target.value })
            }
            className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#0D0D12] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
          >
            <option value="">All Folders ({facets.folders.length})</option>
            {facets.folders.map((folder) => (
              <option key={folder.path} value={folder.path}>
                {folder.pinned ? `★ ${folder.name}` : folder.name} ({folder.path})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Genres */}
      {facets.genres.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
            Genres
          </p>
          <div className="flex flex-wrap gap-1.5">
            {facets.genres.map((genre) => {
              const selected = filters.genres.includes(genre);
              return (
                <button
                  key={genre}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleGenre(genre)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border hairline-border transition-colors ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'bg-white dark:bg-[#0D0D12] border-black/[0.08] dark:border-white/[0.1] text-[#5C5C66] dark:text-[#C4C4CC] hover:text-[#111114] dark:hover:text-white'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Pinned Folder Quick Chips */}
      {facets.folders.some((f) => f.pinned) && (
        <div className="pt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6] inline-flex items-center gap-1 mr-1">
            <Star className="w-3 h-3 text-[var(--accent-ink)] fill-[var(--accent-ink)]" />
            <span>Pinned:</span>
          </span>
          {facets.folders
            .filter((f) => f.pinned)
            .map((folder) => {
              const selected = filters.folderPath === folder.path;
              return (
                <button
                  key={folder.path}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    onChangeFilters({
                      ...filters,
                      folderPath: selected ? '' : folder.path,
                    })
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border hairline-border inline-flex items-center gap-1 transition-colors ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                      : 'bg-white dark:bg-[#0D0D12] border-black/[0.08] dark:border-white/[0.1] text-[#111114] dark:text-[#F4F4F7]'
                  }`}
                >
                  <span>{folder.name}</span>
                  {selected && <X className="w-3 h-3" />}
                </button>
              );
            })}
        </div>
      )}
    </section>
  );
}
