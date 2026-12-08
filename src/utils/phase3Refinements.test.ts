import test from 'node:test';
import assert from 'node:assert/strict';
import type { AppSettings, Track } from '../types/music';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_PRESET_ID,
  DEFAULT_CUSTOM_ACCENT_HEX,
  contrastRatio,
  isValidHexInput,
  resolveAccentPalette,
  sanitizeAccentSettings,
  sanitizeHexColor,
} from './accentTheme';
import {
  canStartVerticalSwipe,
  computeDampedPullOffset,
  evaluateVerticalSwipeMove,
  isInteractiveElementTag,
  shouldCommitSwipe,
} from './swipeNavigation';
import {
  computeAutoScrollDurationMs,
  computeLyricsTargetScrollTop,
  isSignificantSeekJump,
  shouldTreatScrollAsManual,
} from './lyricsSync';
import {
  applyBackupRestore,
  buildBackupPayload,
  validateAndParseBackup,
} from './backupRestore';
import { DEFAULT_SMART_PLAYLIST_SETTINGS } from './smartPlaylists';

const BASE_SETTINGS: AppSettings = {
  themePreference: 'dark',
  accentPresetId: 'electric-teal',
  customAccentHex: '#1D4ED8',
  gaplessPlayback: true,
  resumeOnStartup: true,
  audioFocusMode: 'pause',
  pauseOnHeadphoneDisconnect: true,
  defaultPlaybackSpeed: 1,
  crossfadeSec: 0,
  crossfadeEnabled: false,
  crossfadeCurve: 'equal-power',
  loadEmbeddedArtwork: true,
  excludedFolders: [],
  syncedLyricsEnabled: true,
  lyricsAutoScroll: true,
  lyricsTextSize: 'md',
};

const TEST_TRACKS: Track[] = [
  {
    id: 'trk-1',
    uri: 'file:///music/01.flac',
    filePath: '/Music/01.flac',
    title: 'Night Studio',
    artist: 'Hana Mori',
    album: 'Quiet Signals',
    albumId: 'alb-1',
    durationSec: 210,
    durationMs: 210000,
    trackNumber: 1,
    mimeType: 'audio/flac',
    formatLabel: 'FLAC',
    sizeBytes: 24000000,
    dateAdded: 1700000000,
    folderPath: '/Music',
    folderName: 'Music',
    artworkPath: '',
    artworkUrl: '',
    source: 'web-file',
  },
];

test('accentTheme: all 8 presets resolve with WCAG AA >= 4.5 contrast in light and dark modes', () => {
  assert.equal(ACCENT_PRESETS.length, 8);

  for (const themeMode of ['light', 'dark'] as const) {
    const surfaceHex = themeMode === 'dark' ? '#16161B' : '#FFFFFF';
    for (const preset of ACCENT_PRESETS) {
      const palette = resolveAccentPalette(preset.id, '#0D9488', themeMode);
      assert.equal(palette.presetId, preset.id);

      const buttonContrast = contrastRatio(palette.accentHex, palette.contrastHex);
      assert.ok(
        buttonContrast >= 4.5,
        `${preset.id} (${themeMode}) button fill ${palette.accentHex} vs ${palette.contrastHex} contrast ${buttonContrast.toFixed(2)} < 4.5`
      );

      const inkContrast = contrastRatio(palette.inkHex, surfaceHex);
      assert.ok(
        inkContrast >= 4.5,
        `${preset.id} (${themeMode}) ink ${palette.inkHex} vs ${surfaceHex} contrast ${inkContrast.toFixed(2)} < 4.5`
      );
    }
  }
});

test('accentTheme: monochrome inverts clearly between light and dark themes', () => {
  const lightPalette = resolveAccentPalette('monochrome', '#000000', 'light');
  const darkPalette = resolveAccentPalette('monochrome', '#000000', 'dark');

  assert.equal(lightPalette.accentHex, '#18181B');
  assert.equal(lightPalette.contrastHex, '#FFFFFF');
  assert.equal(darkPalette.accentHex, '#F4F4F7');
  assert.equal(darkPalette.contrastHex, '#111114');
});

test('accentTheme: custom hex inputs sanitize and meet >= 4.5 contrast even on extremes', () => {
  assert.equal(sanitizeHexColor('0f8'), '#00FF88');
  assert.equal(sanitizeHexColor('#abc123'), '#ABC123');
  assert.equal(sanitizeHexColor('not-a-color', '#123456'), '#123456');
  assert.equal(isValidHexInput('#0D9488'), true);
  assert.equal(isValidHexInput('0d9'), true);
  assert.equal(isValidHexInput('12345'), false);

  const extremes = ['#000000', '#FFFFFF', '#FFFF00', '#808080', '#123456', '#FF00AA'];
  for (const themeMode of ['light', 'dark'] as const) {
    const surfaceHex = themeMode === 'dark' ? '#16161B' : '#FFFFFF';
    for (const hex of extremes) {
      const palette = resolveAccentPalette('custom', hex, themeMode);
      assert.ok(
        contrastRatio(palette.accentHex, palette.contrastHex) >= 4.5,
        `custom ${hex} (${themeMode}) button fill contrast failed`
      );
      assert.ok(
        contrastRatio(palette.inkHex, surfaceHex) >= 4.5,
        `custom ${hex} (${themeMode}) ink contrast failed`
      );
    }
  }
});

test('accentTheme: invalid preset IDs fall back to default preset and default custom hex', () => {
  const safe = sanitizeAccentSettings('unknown-preset', 'bad-hex');
  assert.equal(safe.accentPresetId, DEFAULT_ACCENT_PRESET_ID);
  assert.equal(safe.customAccentHex, DEFAULT_CUSTOM_ACCENT_HEX);
});

test('swipeNavigation: blocks interactive controls, text selections, and scrolled ancestors unless dragged from handle', () => {
  assert.equal(isInteractiveElementTag('input', null), true);
  assert.equal(isInteractiveElementTag('button', null), true);
  assert.equal(isInteractiveElementTag('div', 'slider'), true);
  assert.equal(isInteractiveElementTag('div', 'region'), false);

  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: true,
      hasTextSelection: false,
      fromHandle: true,
      ancestorScrollTop: 0,
    }),
    false
  );
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: false,
      hasTextSelection: true,
      fromHandle: true,
      ancestorScrollTop: 0,
    }),
    false
  );
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: false,
      hasTextSelection: false,
      fromHandle: false,
      ancestorScrollTop: 24,
    }),
    false
  );
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: false,
      hasTextSelection: false,
      fromHandle: true,
      ancestorScrollTop: 120,
    }),
    true
  );
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: false,
      hasTextSelection: false,
      fromHandle: false,
      ancestorScrollTop: 0,
    }),
    true
  );
});

test('swipeNavigation: evaluates axis lock, commit thresholds, and damped pull distance', () => {
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 2, deltaY: 4 }), 'pending');
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 30, deltaY: 5 }), 'cancel');
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 0, deltaY: -18 }), 'cancel');
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 4, deltaY: 22 }), 'vertical');

  assert.equal(shouldCommitSwipe({ deltaY: 96, velocityPxPerMs: 0.1 }), true);
  assert.equal(shouldCommitSwipe({ deltaY: 48, velocityPxPerMs: 0.65 }), true);
  assert.equal(shouldCommitSwipe({ deltaY: 32, velocityPxPerMs: 0.9 }), false);
  assert.equal(shouldCommitSwipe({ deltaY: 60, velocityPxPerMs: 0.25 }), false);

  assert.equal(computeDampedPullOffset(-12), 0);
  const pulled = computeDampedPullOffset(120, 136);
  assert.ok(pulled > 40 && pulled <= 136);
});

test('lyricsSync: aligns intro to top (0), centers active lines, detects seek jumps, and distinguishes manual scroll', () => {
  assert.equal(
    computeLyricsTargetScrollTop({
      containerHeight: 400,
      elementOffsetTop: 180,
      elementHeight: 40,
      scrollHeight: 1600,
      activeIndex: -1,
    }),
    0
  );

  const midTarget = computeLyricsTargetScrollTop({
    containerHeight: 400,
    elementOffsetTop: 520,
    elementHeight: 44,
    scrollHeight: 1600,
    activeIndex: 8,
  });
  assert.equal(midTarget, 398);

  const clampedBottom = computeLyricsTargetScrollTop({
    containerHeight: 400,
    elementOffsetTop: 1560,
    elementHeight: 40,
    scrollHeight: 1600,
    activeIndex: 25,
  });
  assert.equal(clampedBottom, 1200);

  assert.equal(isSignificantSeekJump(12.0, 12.4), false);
  assert.equal(isSignificantSeekJump(12.0, 18.5), true);
  assert.equal(isSignificantSeekJump(40.0, 10.0), true);

  assert.equal(
    shouldTreatScrollAsManual({
      nowMs: 1000,
      programmaticUntilMs: 1200,
      currentScrollTop: 120,
      expectedTargetTop: 300,
    }),
    false
  );
  assert.equal(
    shouldTreatScrollAsManual({
      nowMs: 1500,
      programmaticUntilMs: 1200,
      currentScrollTop: 308,
      expectedTargetTop: 300,
    }),
    false
  );
  assert.equal(
    shouldTreatScrollAsManual({
      nowMs: 1500,
      programmaticUntilMs: 1200,
      currentScrollTop: 520,
      expectedTargetTop: 300,
    }),
    true
  );

  assert.equal(computeAutoScrollDurationMs(true), 220);
  assert.equal(computeAutoScrollDurationMs(false), 520);
});

test('backupRestore: preserves and sanitizes accent theme customization across export/import', () => {
  const payload = buildBackupPayload({
    playlists: [],
    favoriteIds: [],
    recentIds: [],
    playCounts: {},
    lastPlayedAt: {},
    savedQueues: [],
    activeQueueId: 'queue-default',
    pinnedFolders: [],
    hiddenTrackIds: [],
    smartPlaylistSettings: DEFAULT_SMART_PLAYLIST_SETTINGS,
    settings: BASE_SETTINGS,
    sortField: 'title',
    sortDirection: 'asc',
    tracks: TEST_TRACKS,
  });

  const parsed = validateAndParseBackup(JSON.stringify(payload));
  assert.equal(parsed.valid, true);
  assert.ok(parsed.backup);
  assert.equal(parsed.backup.settings.accentPresetId, 'electric-teal');
  assert.equal(parsed.backup.settings.customAccentHex, '#1D4ED8');

  const tampered = JSON.parse(JSON.stringify(payload));
  tampered.settings.accentPresetId = 'bogus-accent';
  tampered.settings.customAccentHex = 'not-hex';
  const parsedTampered = validateAndParseBackup(JSON.stringify(tampered));
  assert.equal(parsedTampered.valid, true);
  assert.ok(parsedTampered.backup);
  assert.equal(parsedTampered.backup.settings.accentPresetId, DEFAULT_ACCENT_PRESET_ID);
  assert.equal(parsedTampered.backup.settings.customAccentHex, DEFAULT_CUSTOM_ACCENT_HEX);

  const restored = applyBackupRestore(
    parsed.backup,
    {
      playlists: [],
      favoriteIds: [],
      recentIds: [],
      playCounts: {},
      lastPlayedAt: {},
      savedQueues: [],
      activeQueueId: 'queue-default',
      pinnedFolders: [],
      hiddenTrackIds: [],
      smartPlaylistSettings: DEFAULT_SMART_PLAYLIST_SETTINGS,
      settings: {
        ...BASE_SETTINGS,
        accentPresetId: 'amber-orange',
        customAccentHex: '#000000',
      },
      sortField: 'title',
      sortDirection: 'asc',
    },
    TEST_TRACKS,
    'replace'
  );
  assert.equal(restored.nextState.settings.accentPresetId, 'electric-teal');
  assert.equal(restored.nextState.settings.customAccentHex, '#1D4ED8');
});
