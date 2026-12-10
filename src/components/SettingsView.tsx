import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  DatabaseBackup,
  Disc3,
  Download,
  Eye,
  FileText,
  FolderMinus,
  HardDrive,
  Headphones,
  LayoutGrid,
  Monitor,
  Moon,
  Palette,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_PRESET_ID,
  DEFAULT_CUSTOM_ACCENT_HEX,
  isValidHexInput,
  sanitizeHexColor,
} from '../utils/accentTheme';
import type {
  AppSettings,
  AudioEffectsState,
  AudioFocusMode,
  BackupRestoreMode,
  BackupRestorePreview,
  CrossfadeCurve,
  FolderGroup,
  HeadsetButtonAction,
  LyricsTextSize,
  ReplayGainMode,
  SortDirection,
  SortField,
  ThemePreference,
} from '../types/music';
import {
  clampCrossfadeDurationSec,
  MAX_CROSSFADE_SEC,
  MIN_CROSSFADE_SEC,
  sanitizeCrossfadeSettings,
} from '../utils/crossfadeEngine';
import {
  HEADSET_ACTION_LABELS,
  sanitizeHeadsetConfig,
  VALID_HEADSET_ACTIONS,
} from '../utils/headsetControls';
import { formatFileSize } from '../utils/musicLogic';
import { sanitizeReplayGainSettings } from '../utils/replayGain';
import { DisplayPerformancePanel } from './DisplayPerformancePanel';
import { ScrollRise } from './ScrollRise';

interface SettingsViewProps {
  settings: AppSettings;
  sortField: SortField;
  sortDirection: SortDirection;
  effects: AudioEffectsState;
  detectedFolders: FolderGroup[];
  pinnedFoldersCount: number;
  hiddenTrackCount: number;
  isNativeAndroid: boolean;
  isScanning: boolean;
  storageStats: {
    trackCount: number;
    audioBytes: number;
    artworkCount: number;
    artworkBytes: number;
    customLyricsCount: number;
  };
  backupError: string | null;
  pendingBackupPreview: {
    filename: string;
    preview: BackupRestorePreview;
  } | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onChangeDefaultSort: (field: SortField, direction: SortDirection) => void;
  onRescanLibrary: () => void;
  onRefreshMetadata: () => void;
  onOpenDuplicateFinder: () => void;
  onRestoreHiddenTracks: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackupFile: (file: File) => Promise<void>;
  onConfirmRestoreBackup: (mode: BackupRestoreMode) => void;
  onCancelRestoreBackup: () => void;
  onClearArtworkCache: () => void;
  onClearCustomLyrics: () => void;
  onClearWebLibrary: () => void;
  onOpenEffects: () => void;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7] block cursor-pointer"
        >
          {label}
        </label>
        <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
          checked ? 'bg-[var(--accent)]' : 'bg-black/15 dark:bg-white/15'
        }`}
      >
        <span
          className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  settings,
  sortField,
  sortDirection,
  effects,
  detectedFolders,
  pinnedFoldersCount,
  hiddenTrackCount,
  isNativeAndroid,
  isScanning,
  storageStats,
  backupError,
  pendingBackupPreview,
  onUpdateSettings,
  onChangeDefaultSort,
  onRescanLibrary,
  onRefreshMetadata,
  onOpenDuplicateFinder,
  onRestoreHiddenTracks,
  onExportBackup,
  onImportBackupFile,
  onConfirmRestoreBackup,
  onCancelRestoreBackup,
  onClearArtworkCache,
  onClearCustomLyrics,
  onClearWebLibrary,
  onOpenEffects,
}: SettingsViewProps) {
  const [newFolderInput, setNewFolderInput] = useState('');
  const [confirmClearLyrics, setConfirmClearLyrics] = useState(false);
  const [confirmClearWeb, setConfirmClearWeb] = useState(false);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const activeAccentId = settings.accentPresetId ?? DEFAULT_ACCENT_PRESET_ID;
  const activeCustomHex = sanitizeHexColor(
    settings.customAccentHex,
    DEFAULT_CUSTOM_ACCENT_HEX
  );
  const [hexDraft, setHexDraft] = useState(activeCustomHex);

  useEffect(() => {
    setHexDraft(activeCustomHex);
  }, [activeCustomHex]);

  const crossfade = sanitizeCrossfadeSettings(settings);
  const replayGain = sanitizeReplayGainSettings(settings.replayGain);
  const headsetConfig = sanitizeHeadsetConfig(
    settings.headsetControls,
    settings.pauseOnHeadphoneDisconnect
  );

  const handleBackupFilePicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportBackupFile(file);
  };

  const handleAddExcludedFolder = () => {
    const trimmed = newFolderInput.trim();
    if (!trimmed) return;
    if (!settings.excludedFolders.includes(trimmed)) {
      onUpdateSettings({
        excludedFolders: [...settings.excludedFolders, trimmed],
      });
    }
    setNewFolderInput('');
  };

  const handleToggleExcludedFolder = (folderPath: string) => {
    const exists = settings.excludedFolders.includes(folderPath);
    onUpdateSettings({
      excludedFolders: exists
        ? settings.excludedFolders.filter((f) => f !== folderPath)
        : [...settings.excludedFolders, folderPath],
    });
  };

  return (
    <div className="px-4 sm:px-8 py-6 space-y-6 max-w-4xl">
      <header className="pb-4 border-b hairline-border-b border-black/[0.06] dark:border-white/[0.06]">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#111114] dark:text-[#F4F4F7]">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-[#5C5C66] dark:text-[#9A9AA6] mt-1">
          Configure appearance, offline playback, library scanning, lyrics, and
          local storage.
        </p>
      </header>

      {/* Appearance & Theme Colors */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-[var(--accent-ink)]" />
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Appearance & Theme Colors
            </h2>
          </div>
          {activeAccentId !== DEFAULT_ACCENT_PRESET_ID && (
            <button
              type="button"
              onClick={() => {
                setHexDraft(DEFAULT_CUSTOM_ACCENT_HEX);
                onUpdateSettings({
                  accentPresetId: DEFAULT_ACCENT_PRESET_ID,
                });
              }}
              className="text-xs font-medium text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Accent</span>
            </button>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
            Theme Mode
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'System', icon: Monitor },
              ] as { id: ThemePreference; label: string; icon: typeof Moon }[]
            ).map((opt) => {
              const Icon = opt.icon;
              const active = settings.themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ themePreference: opt.id })}
                  aria-pressed={active}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border hairline-border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.11)] text-[var(--accent-ink)]'
                      : 'border-black/[0.08] dark:border-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6] hover:text-[#111114] dark:hover:text-[#F4F4F7]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t hairline-border-t border-black/[0.05] dark:border-white/[0.05] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Accent Color
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Applied across playback controls, sliders, active tabs, and EQ spectrum.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] text-[11px] font-semibold shrink-0">
              Preview
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Accent color presets"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {ACCENT_PRESETS.map((preset) => {
              const isSelected = activeAccentId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-accent-preset={preset.id}
                  onClick={() => onUpdateSettings({ accentPresetId: preset.id })}
                  className={`min-h-[46px] px-3 py-2 rounded-xl border hairline-border text-left flex items-center gap-2.5 transition-[background-color,border-color] ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[rgba(var(--accent-rgb),0.11)] shadow-xs'
                      : 'border-black/[0.08] dark:border-white/[0.08] bg-[#F7F7FA] dark:bg-[#0D0D11] hover:border-black/20 dark:hover:border-white/20'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center ring-1 ring-black/15 dark:ring-white/20"
                    style={{ backgroundColor: preset.swatchHex }}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow-xs" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`text-xs font-semibold block truncate ${
                        isSelected
                          ? 'text-[var(--accent-ink)]'
                          : 'text-[#111114] dark:text-[#F4F4F7]'
                      }`}
                    >
                      {preset.name}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Accent Color Picker */}
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <label
                htmlFor="custom-accent-color-picker"
                className="text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
              >
                Custom Color
              </label>
              <input
                id="custom-accent-color-picker"
                type="color"
                aria-label="Pick custom accent color"
                value={activeCustomHex}
                onChange={(e) => {
                  const clean = sanitizeHexColor(e.target.value, activeCustomHex);
                  setHexDraft(clean);
                  onUpdateSettings({
                    accentPresetId: 'custom',
                    customAccentHex: clean,
                  });
                }}
                className="w-8 h-8 rounded-lg border hairline-border border-black/15 dark:border-white/20 bg-transparent cursor-pointer p-0.5"
              />
              {activeAccentId === 'custom' && (
                <span className="text-[11px] font-semibold text-[var(--accent-ink)]">
                  Active
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Custom hex color code"
                value={hexDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setHexDraft(val);
                  if (isValidHexInput(val)) {
                    const clean = sanitizeHexColor(val);
                    onUpdateSettings({
                      accentPresetId: 'custom',
                      customAccentHex: clean,
                    });
                  }
                }}
                onBlur={() => {
                  setHexDraft(activeCustomHex);
                }}
                placeholder="#0D9488"
                maxLength={7}
                className="w-28 h-8 px-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] font-mono text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = sanitizeHexColor(hexDraft, activeCustomHex);
                  setHexDraft(clean);
                  onUpdateSettings({
                    accentPresetId: 'custom',
                    customAccentHex: clean,
                  });
                }}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  activeAccentId === 'custom'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-[#111114] dark:text-[#F4F4F7]'
                }`}
              >
                Use Custom
              </button>
            </div>
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* Playback */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-2">
        <div className="flex items-center gap-2.5 pb-2">
          <Volume2 className="w-4 h-4 text-[var(--accent-ink)]" />
          <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
            Playback
          </h2>
        </div>

        <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          <ToggleRow
            id="setting-gapless"
            label="Gapless Playback"
            description="Transition seamlessly between consecutive album tracks without injected silence."
            checked={settings.gaplessPlayback}
            onChange={(val) => onUpdateSettings({ gaplessPlayback: val })}
          />

          <ToggleRow
            id="setting-resume-startup"
            label="Resume Last Track & Position"
            description="Restore your previous queue, active track, and playback timestamp on restart."
            checked={settings.resumeOnStartup}
            onChange={(val) => onUpdateSettings({ resumeOnStartup: val })}
          />

          <ToggleRow
            id="setting-headphone-pause"
            label="Pause When Headphones Disconnect"
            description="Automatically pause playback if wired or Bluetooth audio output disconnects."
            checked={settings.pauseOnHeadphoneDisconnect}
            onChange={(val) =>
              onUpdateSettings({ pauseOnHeadphoneDisconnect: val })
            }
          />

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Audio Focus Behavior
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                How Android handles interruptions from navigation prompts or
                calls.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] shrink-0 self-start sm:self-auto">
              {(
                [
                  { id: 'pause', label: 'Pause' },
                  { id: 'duck', label: 'Duck Volume' },
                ] as { id: AudioFocusMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={settings.audioFocusMode === opt.id}
                  onClick={() => onUpdateSettings({ audioFocusMode: opt.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.audioFocusMode === opt.id
                      ? 'bg-white dark:bg-[#1E1E24] text-[#111114] dark:text-[#F4F4F7] shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Default Playback Speed
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Applied across sessions and adjustable anytime from Now Playing.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] shrink-0 self-start sm:self-auto">
              {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={settings.defaultPlaybackSpeed === sp}
                  onClick={() =>
                    onUpdateSettings({ defaultPlaybackSpeed: sp })
                  }
                  className={`px-2.5 py-1.5 rounded-lg font-mono text-xs transition-colors ${
                    settings.defaultPlaybackSpeed === sp
                      ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] font-semibold shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="py-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <label
                  htmlFor="setting-crossfade-enabled"
                  className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7] block cursor-pointer"
                >
                  Track Crossfade
                </label>
                <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5 leading-relaxed">
                  Smoothly blends outgoing and incoming tracks across a 1–12s
                  overlap using dual-deck equal-power curves. Disabling crossfade
                  restores pure gapless playback.
                </p>
              </div>
              <button
                id="setting-crossfade-enabled"
                type="button"
                role="switch"
                aria-checked={crossfade.enabled}
                onClick={() =>
                  onUpdateSettings({
                    crossfadeEnabled: !crossfade.enabled,
                    crossfadeSec: crossfade.enabled ? 0 : crossfade.durationSec,
                  })
                }
                className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
                  crossfade.enabled
                    ? 'bg-[var(--accent)]'
                    : 'bg-black/15 dark:bg-white/15'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                    crossfade.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {crossfade.enabled && (
              <div className="p-3.5 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#111114] dark:text-[#F4F4F7]">
                    Crossfade Duration
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-ink)]">
                    {crossfade.durationSec}s
                  </span>
                </div>

                <input
                  type="range"
                  min={MIN_CROSSFADE_SEC}
                  max={MAX_CROSSFADE_SEC}
                  step={1}
                  value={crossfade.durationSec}
                  aria-label="Crossfade duration seconds"
                  onChange={(e) => {
                    const sec = clampCrossfadeDurationSec(Number(e.target.value));
                    onUpdateSettings({
                      crossfadeEnabled: true,
                      crossfadeSec: sec,
                    });
                  }}
                  style={{
                    background: `linear-gradient(to right, var(--accent) ${
                      ((crossfade.durationSec - MIN_CROSSFADE_SEC) /
                        (MAX_CROSSFADE_SEC - MIN_CROSSFADE_SEC)) *
                      100
                    }%, rgba(160,160,170,0.28) ${
                      ((crossfade.durationSec - MIN_CROSSFADE_SEC) /
                        (MAX_CROSSFADE_SEC - MIN_CROSSFADE_SEC)) *
                      100
                    }%)`,
                  }}
                  className="studio-range w-full h-1.5 rounded-full"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1">
                    {[2, 4, 6, 8, 12].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            crossfadeEnabled: true,
                            crossfadeSec: sec,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg font-mono text-[11px] transition-colors ${
                          crossfade.durationSec === sec
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                            : 'bg-white dark:bg-[#16161B] text-[#5C5C66] dark:text-[#9A9AA6]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                    {(
                      [
                        { id: 'equal-power', label: 'Equal-Power' },
                        { id: 'linear', label: 'Linear' },
                      ] as { id: CrossfadeCurve; label: string }[]
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onUpdateSettings({ crossfadeCurve: c.id })}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          crossfade.curve === c.id
                            ? 'bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent-ink)] font-semibold'
                            : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* ReplayGain / Volume Normalization */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <div className="flex items-center gap-2.5">
          <Radio className="w-4 h-4 text-[var(--accent-ink)]" />
          <div>
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              ReplayGain & Volume Normalization
            </h2>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
              Balance track and album loudness offline using ID3 RVA2/TXXX, FLAC
              Vorbis, Opus R128, or MP4 SoundCheck metadata.
            </p>
          </div>
        </div>

        <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Normalization Mode
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Track equalizes song-by-song; Album preserves mastering dynamics
                across an album.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] shrink-0 self-start sm:self-auto">
              {(
                [
                  { id: 'off', label: 'Off' },
                  { id: 'track', label: 'Track' },
                  { id: 'album', label: 'Album' },
                ] as { id: ReplayGainMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={replayGain.mode === m.id}
                  onClick={() =>
                    onUpdateSettings({
                      replayGain: { ...replayGain, mode: m.id },
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    replayGain.mode === m.id
                      ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] font-semibold shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                  Pre-Amp Adjustment
                </p>
                <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                  Target reference boost or headroom trim applied with active
                  ReplayGain tags.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-ink)]">
                {replayGain.preampDb >= 0 ? '+' : ''}
                {replayGain.preampDb.toFixed(1)} dB
              </span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={replayGain.preampDb}
              aria-label="ReplayGain preamp decibels"
              onChange={(e) =>
                onUpdateSettings({
                  replayGain: {
                    ...replayGain,
                    preampDb: Number(e.target.value),
                  },
                })
              }
              style={{
                background: `linear-gradient(to right, var(--accent) ${
                  ((replayGain.preampDb + 12) / 24) * 100
                }%, rgba(160,160,170,0.28) ${
                  ((replayGain.preampDb + 12) / 24) * 100
                }%)`,
              }}
              className="studio-range w-full h-1.5 rounded-full"
            />
          </div>

          <ToggleRow
            id="setting-rg-clipping"
            label="Prevent Peak Clipping"
            description="Clamp positive gain if a track's embedded peak tag would exceed digital 0 dBFS."
            checked={replayGain.preventClipping}
            onChange={(val) =>
              onUpdateSettings({
                replayGain: { ...replayGain, preventClipping: val },
              })
            }
          />

          <div className="py-3.5 space-y-3">
            <ToggleRow
              id="setting-rg-fallback"
              label="Fallback Attenuation for Untagged Files"
              description="Apply a conservative estimated loudness trim when tracks have no embedded ReplayGain tags (marked as Estimated in Now Playing)."
              checked={replayGain.fallbackEstimationEnabled}
              onChange={(val) =>
                onUpdateSettings({
                  replayGain: { ...replayGain, fallbackEstimationEnabled: val },
                })
              }
            />
            {replayGain.fallbackEstimationEnabled && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <span className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
                  Fallback Reference Target
                </span>
                <div className="flex items-center gap-1">
                  {[-18, -14, -12].map((lufs) => (
                    <button
                      key={lufs}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          replayGain: {
                            ...replayGain,
                            fallbackTargetLufs: lufs,
                          },
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg font-mono text-xs transition-colors ${
                        replayGain.fallbackTargetLufs === lufs
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold'
                          : 'bg-white dark:bg-[#16161B] text-[#5C5C66] dark:text-[#9A9AA6]'
                      }`}
                    >
                      {lufs} LUFS
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* Headphone & Bluetooth Controls */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <div className="flex items-center gap-2.5">
          <Headphones className="w-4 h-4 text-[var(--accent-ink)]" />
          <div>
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Headphone & Bluetooth Controls
            </h2>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
              Customize multi-tap headset actions handled via Android
              MediaSession and wired/AVRCP disconnects.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { key: 'singlePress', label: 'Single Press' },
              { key: 'doublePress', label: 'Double Press' },
              { key: 'triplePress', label: 'Triple Press' },
              { key: 'longPress', label: 'Long Press' },
            ] as {
              key: 'singlePress' | 'doublePress' | 'triplePress' | 'longPress';
              label: string;
            }[]
          ).map((slot) => (
            <div
              key={slot.key}
              className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-1.5"
            >
              <label
                htmlFor={`headset-${slot.key}`}
                className="text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] block"
              >
                {slot.label}
              </label>
              <select
                id={`headset-${slot.key}`}
                value={headsetConfig[slot.key]}
                onChange={(e) =>
                  onUpdateSettings({
                    headsetControls: {
                      ...headsetConfig,
                      [slot.key]: e.target.value as HeadsetButtonAction,
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
              >
                {VALID_HEADSET_ACTIONS.map((act) => (
                  <option key={act} value={act}>
                    {HEADSET_ACTION_LABELS[act]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#111114] dark:text-[#F4F4F7]">
              Multi-Tap Detection Window
            </span>
            <span className="font-mono font-semibold text-[var(--accent-ink)]">
              {headsetConfig.multiTapWindowMs} ms
            </span>
          </div>
          <input
            type="range"
            min={250}
            max={650}
            step={10}
            value={headsetConfig.multiTapWindowMs}
            aria-label="Headset multi-tap detection window milliseconds"
            onChange={(e) =>
              onUpdateSettings({
                headsetControls: {
                  ...headsetConfig,
                  multiTapWindowMs: Number(e.target.value),
                },
              })
            }
            style={{
              background: `linear-gradient(to right, var(--accent) ${
                ((headsetConfig.multiTapWindowMs - 250) / 400) * 100
              }%, rgba(160,160,170,0.28) ${
                ((headsetConfig.multiTapWindowMs - 250) / 400) * 100
              }%)`,
            }}
            className="studio-range w-full h-1.5 rounded-full"
          />
        </div>

        <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          <ToggleRow
            id="setting-headset-disconnect"
            label="Pause on Audio Output Disconnect"
            description="Halt playback automatically if headphones unplug or a Bluetooth headset disconnects."
            checked={headsetConfig.pauseOnDisconnect}
            onChange={(val) =>
              onUpdateSettings({
                pauseOnHeadphoneDisconnect: val,
                headsetControls: {
                  ...headsetConfig,
                  pauseOnDisconnect: val,
                },
              })
            }
          />
          <ToggleRow
            id="setting-headset-reconnect"
            label="Resume When Audio Reconnects"
            description="Attempt to resume paused playback automatically when your audio device reconnects."
            checked={headsetConfig.resumeOnReconnect}
            onChange={(val) =>
              onUpdateSettings({
                headsetControls: {
                  ...headsetConfig,
                  resumeOnReconnect: val,
                },
              })
            }
          />
        </div>

        <p className="text-[11px] text-[#5C5C66] dark:text-[#9A9AA6] leading-relaxed p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
          Hardware note: Wired inline buttons and headsets that forward standard
          MEDIA_PLAY_PAUSE key events trigger single/double/triple tap and long
          press actions. Some Bluetooth earbuds intercept multi-taps in firmware
          before sending Android AVRCP events.
        </p>
        </section>
      </ScrollRise>

      {/* Android Home Screen Widgets */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-3">
        <div className="flex items-center gap-2.5">
          <LayoutGrid className="w-4 h-4 text-[var(--accent-ink)]" />
          <div>
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Android Home Screen Widgets
            </h2>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
              Two native Android widgets stay synced with track title, artist,
              album artwork, progress, and favorites.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-1">
            <p className="font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Cadence Compact Widget (3×1)
            </p>
            <p className="text-[#5C5C66] dark:text-[#9A9AA6]">
              Album artwork thumbnail, track metadata, Play/Pause, Previous, and
              Next buttons with 1-tap launch into the player.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] space-y-1">
            <p className="font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Cadence Studio Expanded (4×2)
            </p>
            <p className="text-[#5C5C66] dark:text-[#9A9AA6]">
              Large artwork cover, album title, live playback progress bar,
              Favorite heart toggle, and full transport strip.
            </p>
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* Display & Frame Performance (Phase D) */}
      <ScrollRise>
        <DisplayPerformancePanel isNativeAndroid={isNativeAndroid} />
      </ScrollRise>

      {/* Library & Folders */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Disc3 className="w-4 h-4 text-[var(--accent-ink)]" />
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Library & Artwork
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRescanLibrary}
              disabled={isScanning}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
              />
              <span>Rescan Library</span>
            </button>
            <button
              type="button"
              onClick={onRefreshMetadata}
              disabled={isScanning}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
              />
              <span>Refresh Metadata & Artwork</span>
            </button>
          </div>
        </div>

        <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          <ToggleRow
            id="setting-load-artwork"
            label="Load Embedded Album Artwork"
            description="Extract cover art from ID3 APIC, FLAC PICTURE, and M4A covr tags during library scan."
            checked={settings.loadEmbeddedArtwork}
            onChange={(val) => onUpdateSettings({ loadEmbeddedArtwork: val })}
          />

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Default Track Sort
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Used across Tracks and Favorites lists.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Default sort field"
                value={sortField}
                onChange={(e) =>
                  onChangeDefaultSort(
                    e.target.value as SortField,
                    sortDirection
                  )
                }
                className="h-9 px-3 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7]"
              >
                <option value="title">Title</option>
                <option value="artist">Artist</option>
                <option value="album">Album</option>
                <option value="duration">Duration</option>
                <option value="dateAdded">Date Added</option>
              </select>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                {(['asc', 'desc'] as SortDirection[]).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    aria-pressed={sortDirection === dir}
                    onClick={() => onChangeDefaultSort(sortField, dir)}
                    className={`px-2.5 py-1 rounded-lg font-mono text-xs uppercase transition-colors ${
                      sortDirection === dir
                        ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] font-semibold shadow-xs'
                        : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                    }`}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Excluded Folders */}
        <div className="pt-2 space-y-3">
          <div className="flex items-center gap-2">
            <FolderMinus className="w-4 h-4 text-[#5C5C66] dark:text-[#9A9AA6]" />
            <h3 className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
              Excluded Folders
            </h3>
          </div>
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
            Hide ringtones, voice recordings, or specific directories from your
            Cadence library without deleting any files.
          </p>

          <div className="flex gap-2">
            <input
              type="text"
              value={newFolderInput}
              onChange={(e) => setNewFolderInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddExcludedFolder();
              }}
              placeholder="Folder name or path (e.g. Ringtones)"
              aria-label="Folder path to exclude"
              className="flex-1 h-9 px-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs text-[#111114] dark:text-[#F4F4F7] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={handleAddExcludedFolder}
              className="h-9 px-3.5 rounded-xl bg-[#111114] dark:bg-[#23232A] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Exclude</span>
            </button>
          </div>

          {settings.excludedFolders.length > 0 && (
            <ul className="space-y-1.5">
              {settings.excludedFolders.map((folder) => (
                <li
                  key={folder}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.06] dark:border-white/[0.06] text-xs font-mono"
                >
                  <span className="truncate">{folder}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleExcludedFolder(folder)}
                    aria-label={`Include folder ${folder}`}
                    className="text-[#5C5C66] hover:text-[var(--accent-ink)] p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {detectedFolders.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-[#5C5C66] dark:text-[#9A9AA6]">
                Detected Library Folders
              </p>
              <div className="flex flex-wrap gap-2">
                {detectedFolders.slice(0, 8).map((df) => {
                  const excluded = settings.excludedFolders.includes(df.path);
                  return (
                    <button
                      key={df.path}
                      type="button"
                      onClick={() => handleToggleExcludedFolder(df.path)}
                      className={`px-2.5 py-1.5 rounded-lg border hairline-border text-xs font-mono transition-colors ${
                        excluded
                          ? 'border-[var(--accent)] text-[var(--accent-ink)] bg-[rgba(var(--accent-rgb),0.1)]'
                          : 'border-black/[0.08] dark:border-white/[0.08] text-[#5C5C66] dark:text-[#9A9AA6]'
                      }`}
                    >
                      {excluded ? `Excluded: ${df.name}` : df.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        </section>
      </ScrollRise>

      {/* Lyrics */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-2">
        <div className="flex items-center gap-2.5 pb-2">
          <FileText className="w-4 h-4 text-[var(--accent-ink)]" />
          <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
            Lyrics
          </h2>
        </div>

        <div className="divide-y hairline-divide-y divide-black/[0.05] dark:divide-white/[0.05]">
          <ToggleRow
            id="setting-synced-lyrics"
            label="Synchronized LRC Lyrics"
            description="Parse timestamps from .lrc files and ID3 SYLT frames for live active-line tracking."
            checked={settings.syncedLyricsEnabled}
            onChange={(val) => onUpdateSettings({ syncedLyricsEnabled: val })}
          />

          <ToggleRow
            id="setting-lyrics-autoscroll"
            label="Auto-Scroll Following Playback"
            description="Automatically center the active lyric line while respecting manual browsing."
            checked={settings.lyricsAutoScroll}
            onChange={(val) => onUpdateSettings({ lyricsAutoScroll: val })}
          />

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Lyrics Font Size
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Adjust readability inside the Now Playing lyrics sheet.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECECF0] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.06] self-start sm:self-auto">
              {(
                [
                  { id: 'sm', label: 'Small' },
                  { id: 'md', label: 'Medium' },
                  { id: 'lg', label: 'Large' },
                ] as { id: LyricsTextSize; label: string }[]
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => onUpdateSettings({ lyricsTextSize: sz.id })}
                  aria-pressed={settings.lyricsTextSize === sz.id}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    settings.lyricsTextSize === sz.id
                      ? 'bg-white dark:bg-[#1E1E24] text-[var(--accent-ink)] shadow-xs'
                      : 'text-[#5C5C66] dark:text-[#9A9AA6]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#111114] dark:text-[#F4F4F7]">
                Custom Lyrics Associations ({storageStats.customLyricsCount})
              </p>
              <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                Manually linked .lrc and .txt lyrics stored offline per track.
              </p>
            </div>
            {confirmClearLyrics ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearCustomLyrics();
                    setConfirmClearLyrics(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearLyrics(false)}
                  className="px-3 py-1.5 rounded-lg border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={storageStats.customLyricsCount === 0}
                onClick={() => setConfirmClearLyrics(true)}
                className="px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6] disabled:opacity-40"
              >
                Clear Custom Lyrics
              </button>
            )}
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* Audio DSP */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent-ink)]" />
            <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
              Audio Processing & Equalizer
            </h2>
          </div>
          <p className="text-xs font-mono text-[#5C5C66] dark:text-[#9A9AA6]">
            EQ: {effects.equalizerSupported ? `${effects.bands.length}-Band Active` : 'Unsupported'} ·{' '}
            Bass Boost: {effects.bassBoostSupported ? 'Available' : 'Unsupported'} ·{' '}
            Virtualizer: {effects.virtualizerSupported ? 'Available' : 'Device Dependent'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenEffects}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-2 self-start sm:self-auto"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Open Equalizer</span>
        </button>
        </section>
      </ScrollRise>

      {/* Library Maintenance & Duplicate Finder */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ScanSearch className="w-4 h-4 text-[var(--accent-ink)]" />
              <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                Duplicate Songs & Library Cleanup
              </h2>
            </div>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
              On-demand byte-chunk fingerprint scan to review exact and possible duplicate tracks. Pinned folders: {pinnedFoldersCount}. Hidden tracks: {hiddenTrackCount}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hiddenTrackCount > 0 && (
              <button
                type="button"
                onClick={onRestoreHiddenTracks}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Restore Hidden ({hiddenTrackCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDuplicateFinder}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#111114] dark:bg-[#23232C] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ScanSearch className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Find Duplicate Songs</span>
            </button>
          </div>
        </div>
        </section>
      </ScrollRise>

      {/* Full Backup & Restore */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <input
          ref={backupInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleBackupFilePicked(e)}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-[var(--accent-ink)]" />
              <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
                Full Backup & Restore
              </h2>
            </div>
            <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
              Export or restore your offline playlists, favorites, bookmarks, listening statistics, play counts, named queues, pinned folders, and settings as a portable JSON file (no audio binaries included).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isExportingBackup}
              onClick={() => {
                setIsExportingBackup(true);
                void onExportBackup().finally(() => setIsExportingBackup(false));
              }}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingBackup ? 'Exporting…' : 'Export Backup'}</span>
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] bg-[#F5F5F7] dark:bg-[#09090B] text-xs font-medium text-[#111114] dark:text-[#F4F4F7] inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restore Backup</span>
            </button>
          </div>
        </div>

        {backupError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/10 border hairline-border border-red-500/30 text-xs text-red-600 dark:text-red-400 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{backupError}</span>
          </div>
        )}

        {pendingBackupPreview && (
          <div className="p-4 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-[rgba(var(--accent-rgb),0.35)] space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#111114] dark:text-[#F4F4F7]">
                  Restore Preview: {pendingBackupPreview.filename}
                </p>
                <p className="text-[11px] font-mono text-[#5C5C66] dark:text-[#9A9AA6] mt-0.5">
                  Exported {new Date(pendingBackupPreview.preview.exportedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={onCancelRestoreBackup}
                aria-label="Cancel backup restore"
                className="p-1 rounded-lg text-[#5C5C66] hover:text-[#111114] dark:hover:text-[#F4F4F7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <dt className="text-[10px] text-[#8A8A94]">Playlists / Favorites</dt>
                <dd className="font-mono font-semibold mt-0.5">
                  {pendingBackupPreview.preview.playlistCount} / {pendingBackupPreview.preview.favoriteCount}
                </dd>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <dt className="text-[10px] text-[#8A8A94]">Queues / Folders</dt>
                <dd className="font-mono font-semibold mt-0.5">
                  {pendingBackupPreview.preview.queueCount} / {pendingBackupPreview.preview.pinnedFolderCount}
                </dd>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <dt className="text-[10px] text-[#8A8A94]">Bookmarks</dt>
                <dd className="font-mono font-semibold mt-0.5">
                  {pendingBackupPreview.preview.bookmarkCount}
                </dd>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <dt className="text-[10px] text-[#8A8A94]">Matched Tracks</dt>
                <dd className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {pendingBackupPreview.preview.matchedTrackCount}
                </dd>
              </div>
              <div className="p-2.5 rounded-lg bg-white dark:bg-[#16161B] border hairline-border border-black/[0.05] dark:border-white/[0.06]">
                <dt className="text-[10px] text-[#8A8A94]">Missing Tracks</dt>
                <dd className="font-mono font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                  {pendingBackupPreview.preview.missingTrackCount}
                </dd>
              </div>
            </dl>

            {pendingBackupPreview.preview.warnings.length > 0 && (
              <ul className="space-y-1 text-[11px] text-amber-700 dark:text-amber-400">
                {pendingBackupPreview.preview.warnings.map((w, idx) => (
                  <li key={idx}>• {w}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onConfirmRestoreBackup('merge')}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-contrast)] text-xs font-semibold"
              >
                Merge with Current Data
              </button>
              <button
                type="button"
                onClick={() => onConfirmRestoreBackup('replace')}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                Replace Current Data
              </button>
              <button
                type="button"
                onClick={onCancelRestoreBackup}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium text-[#5C5C66] dark:text-[#9A9AA6]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        </section>
      </ScrollRise>

      {/* Storage & Privacy */}
      <ScrollRise>
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#16161B] border hairline-border border-black/[0.06] dark:border-white/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none space-y-4">
        <div className="flex items-center gap-2.5">
          <HardDrive className="w-4 h-4 text-[var(--accent-ink)]" />
          <h2 className="text-base font-semibold text-[#111114] dark:text-[#F4F4F7]">
            Storage & Privacy
          </h2>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.05]">
            <dt className="text-[#5C5C66] dark:text-[#9A9AA6]">Library Audio</dt>
            <dd className="font-mono font-semibold text-sm mt-1">
              {formatFileSize(storageStats.audioBytes)}
            </dd>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.05]">
            <dt className="text-[#5C5C66] dark:text-[#9A9AA6]">Artwork Cache</dt>
            <dd className="font-mono font-semibold text-sm mt-1">
              {formatFileSize(storageStats.artworkBytes)}
            </dd>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.05]">
            <dt className="text-[#5C5C66] dark:text-[#9A9AA6]">Indexed Tracks</dt>
            <dd className="font-mono font-semibold text-sm mt-1">
              {storageStats.trackCount}
            </dd>
          </div>
          <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#09090B] border hairline-border border-black/[0.05] dark:border-white/[0.05]">
            <dt className="text-[#5C5C66] dark:text-[#9A9AA6]">App Version</dt>
            <dd className="font-mono font-semibold text-sm mt-1">v1.0.0</dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#5C5C66] dark:text-[#9A9AA6]">
            All audio files, metadata, artwork, lyrics, and playlists stay
            strictly on your device with zero network requests or accounts.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClearArtworkCache}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Artwork Cache</span>
            </button>

            {!isNativeAndroid &&
              (confirmClearWeb ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearWebLibrary();
                      setConfirmClearWeb(false);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold"
                  >
                    Confirm Wipe Browser Library
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearWeb(false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border hairline-border border-black/[0.08] dark:border-white/[0.1] text-xs"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearWeb(true)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border hairline-border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 text-xs font-medium"
                >
                  Clear Imported Browser Files
                </button>
              ))}
          </div>
        </div>
        </section>
      </ScrollRise>
    </div>
  );
}
