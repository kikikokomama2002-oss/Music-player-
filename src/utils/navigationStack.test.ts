import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_NAV_STATE,
  getFallbackBackEntry,
  getNavEntryLabel,
  getPreviousNavEntry,
  popNavEntry,
  pushNavEntry,
  replaceCurrentNavEntry,
} from './navigationStack';
import {
  canStartVerticalSwipe,
  evaluateVerticalSwipeMove,
  shouldCommitSwipe,
} from './swipeNavigation';

test('Home is the root screen with no back destination', () => {
  assert.equal(getPreviousNavEntry(INITIAL_NAV_STATE), null);
  const popped = popNavEntry(INITIAL_NAV_STATE);
  assert.equal(popped.dismissed, false);
  assert.equal(popped.state.current.view, 'home');
});

test('multi-step library sub-screen stack preserves album, artist, and folder details accurately', () => {
  let state = INITIAL_NAV_STATE;
  state = pushNavEntry(state, { view: 'albums' });
  state = pushNavEntry(state, { view: 'album-detail', albumId: 'alb-1' });
  state = pushNavEntry(state, { view: 'artist-detail', artistName: 'Nova' });

  assert.deepEqual(getPreviousNavEntry(state), {
    view: 'album-detail',
    albumId: 'alb-1',
  });
  assert.equal(getNavEntryLabel(getPreviousNavEntry(state)!), 'Album');

  const back1 = popNavEntry(state);
  assert.equal(back1.dismissed, true);
  assert.deepEqual(back1.state.current, { view: 'album-detail', albumId: 'alb-1' });

  const back2 = popNavEntry(back1.state);
  assert.equal(back2.dismissed, true);
  assert.deepEqual(back2.state.current, { view: 'albums' });

  const back3 = popNavEntry(back2.state);
  assert.equal(back3.dismissed, true);
  assert.deepEqual(back3.state.current, { view: 'home' });

  const back4 = popNavEntry(back3.state);
  assert.equal(back4.dismissed, false);
});

test('nested folder detail pushes All Folders and returns cleanly via pull-down/Back', () => {
  let state = INITIAL_NAV_STATE;
  state = pushNavEntry(state, { view: 'folders', folderPath: null });
  state = pushNavEntry(state, { view: 'folders', folderPath: '/Music/Synth' });

  assert.deepEqual(getPreviousNavEntry(state), {
    view: 'folders',
    folderPath: null,
  });
  assert.equal(getNavEntryLabel(getPreviousNavEntry(state)!), 'All Folders');

  const backToFolders = popNavEntry(state);
  assert.equal(backToFolders.dismissed, true);
  assert.deepEqual(backToFolders.state.current, {
    view: 'folders',
    folderPath: null,
  });

  const backToHome = popNavEntry(backToFolders.state);
  assert.equal(backToHome.dismissed, true);
  assert.deepEqual(backToHome.state.current, { view: 'home' });
});

test('switching playlists updates selection in-place when replaceIfSameView is set and preserves Home back destination', () => {
  let state = INITIAL_NAV_STATE;
  state = pushNavEntry(state, { view: 'playlists', playlistId: 'sp-recent' }, { replaceIfSameView: true });
  state = replaceCurrentNavEntry(state, { playlistId: 'pl-custom-1' });

  assert.deepEqual(state.current, { view: 'playlists', playlistId: 'pl-custom-1' });
  assert.deepEqual(getPreviousNavEntry(state), { view: 'home' });

  const back = popNavEntry(state);
  assert.equal(back.dismissed, true);
  assert.deepEqual(back.state.current, { view: 'home' });
});

test('navigating back to Home resets navigation stack', () => {
  let state = INITIAL_NAV_STATE;
  state = pushNavEntry(state, { view: 'tracks' });
  state = pushNavEntry(state, { view: 'settings' });
  state = pushNavEntry(state, { view: 'home' });

  assert.equal(state.stack.length, 0);
  assert.equal(getPreviousNavEntry(state), null);
});

test('fallback back entries map orphaned detail states to safe parent routes', () => {
  assert.deepEqual(getFallbackBackEntry({ view: 'album-detail', albumId: 'x' }), {
    view: 'albums',
  });
  assert.deepEqual(
    getFallbackBackEntry({ view: 'artist-detail', artistName: 'A' }),
    { view: 'artists' }
  );
  assert.deepEqual(
    getFallbackBackEntry({ view: 'folders', folderPath: '/Music/Dub' }),
    { view: 'folders', folderPath: null }
  );
  assert.deepEqual(getFallbackBackEntry({ view: 'eq' }), { view: 'home' });
  assert.equal(getFallbackBackEntry({ view: 'home' }), null);
});

test('swipe guards block interactive elements, scrolled lists, upward scrolls, and horizontal carousels', () => {
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: true,
      hasTextSelection: false,
      fromHandle: false,
      ancestorScrollTop: 0,
    }),
    false
  );
  assert.equal(
    canStartVerticalSwipe({
      blockedTarget: false,
      hasTextSelection: false,
      fromHandle: false,
      ancestorScrollTop: 18,
    }),
    false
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

  // Horizontal swipe (e.g. horizontal album carousel or library tabs) cancels vertical back
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 28, deltaY: 8 }), 'cancel');
  // Normal downward scroll (finger moving up) cancels vertical back
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 0, deltaY: -16 }), 'cancel');
  // Deliberate downward drag activates vertical back
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 2, deltaY: 20 }), 'vertical');

  // Threshold & velocity commit check
  assert.equal(shouldCommitSwipe({ deltaY: 35, velocityPxPerMs: 0.2, distanceThresholdPx: 88 }), false);
  assert.equal(shouldCommitSwipe({ deltaY: 96, velocityPxPerMs: 0.2, distanceThresholdPx: 88 }), true);
  assert.equal(shouldCommitSwipe({ deltaY: 50, velocityPxPerMs: 0.65, distanceThresholdPx: 88, velocityThreshold: 0.48 }), true);

  // Touch 6px activation threshold engages before compositor touch-slop while still rejecting horizontal/upward moves
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 1, deltaY: 6, activationPx: 6 }), 'vertical');
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 8, deltaY: 3, activationPx: 6 }), 'cancel');
  assert.equal(evaluateVerticalSwipeMove({ deltaX: 0, deltaY: -7, activationPx: 6 }), 'cancel');
});
