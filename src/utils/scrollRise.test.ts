import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCROLL_RISE_DISTANCE_DIVISOR,
  SCROLL_RISE_MAX_OFFSET_PX,
  SCROLL_RISE_MIN_OPACITY,
  computeScrollRiseState,
} from './scrollRise';

const BASE_CONTAINER = {
  containerTop: 64,
  containerBottom: 864,
  containerHeight: 800,
  scrollTop: 0,
  scrollHeight: 2400,
  clientHeight: 800,
};

test('SCROLL_RISE_DISTANCE_DIVISOR matches planned 0.78 setting', () => {
  assert.equal(SCROLL_RISE_DISTANCE_DIVISOR, 0.78);
});

test('cards already inside or above the viewport at initial mount or navigation start fully visible', () => {
  const topCard = computeScrollRiseState({
    ...BASE_CONTAINER,
    elementTop: 80,
    elementBottom: 260,
    elementWidth: 320,
    elementHeight: 180,
    wasSettled: false,
    isInitialMount: true,
  });
  assert.deepEqual(topCard, {
    progress: 1,
    opacity: 1,
    offsetY: 0,
    settled: true,
  });

  const lowerOnScreenCard = computeScrollRiseState({
    ...BASE_CONTAINER,
    elementTop: 720,
    elementBottom: 900,
    elementWidth: 320,
    elementHeight: 180,
    wasSettled: false,
    isInitialMount: true,
  });
  assert.deepEqual(lowerOnScreenCard, {
    progress: 1,
    opacity: 1,
    offsetY: 0,
    settled: true,
  });

  const belowFoldCard = computeScrollRiseState({
    ...BASE_CONTAINER,
    elementTop: 920,
    elementBottom: 1120,
    elementWidth: 320,
    elementHeight: 200,
    wasSettled: false,
    isInitialMount: true,
  });
  assert.equal(belowFoldCard.settled, false);
  assert.equal(belowFoldCard.opacity, SCROLL_RISE_MIN_OPACITY);
  assert.equal(belowFoldCard.offsetY, SCROLL_RISE_MAX_OFFSET_PX);
});

test('below-fold cards rise smoothly during scroll with slower 0.78 distance divisor', () => {
  // Entered 200px above containerBottom inside an 800px container
  const slowerState = computeScrollRiseState({
    ...BASE_CONTAINER,
    scrollTop: 280,
    elementTop: 664,
    elementBottom: 864,
    elementWidth: 320,
    elementHeight: 200,
    wasSettled: false,
    isInitialMount: false,
    distanceDivisor: SCROLL_RISE_DISTANCE_DIVISOR,
  });

  const fasterDefaultState = computeScrollRiseState({
    ...BASE_CONTAINER,
    scrollTop: 280,
    elementTop: 664,
    elementBottom: 864,
    elementWidth: 320,
    elementHeight: 200,
    wasSettled: false,
    isInitialMount: false,
    distanceDivisor: 0.55,
  });

  assert.equal(slowerState.settled, false);
  assert.ok(slowerState.progress > 0 && slowerState.progress < 1);
  assert.ok(
    slowerState.progress < fasterDefaultState.progress,
    '0.78 divisor should progress slower than 0.55'
  );
  assert.ok(slowerState.offsetY > fasterDefaultState.offsetY);
  assert.ok(slowerState.opacity > SCROLL_RISE_MIN_OPACITY && slowerState.opacity < 1);

  // Past containerHeight * 0.78 (= 624px from bottom -> elementTop <= 240)
  const finishedState = computeScrollRiseState({
    ...BASE_CONTAINER,
    scrollTop: 720,
    elementTop: 230,
    elementBottom: 430,
    elementWidth: 320,
    elementHeight: 200,
    wasSettled: false,
    isInitialMount: false,
  });
  assert.deepEqual(finishedState, {
    progress: 1,
    opacity: 1,
    offsetY: 0,
    settled: true,
  });
});

test('cards already settled stay settled regardless of subsequent scroll offset', () => {
  const state = computeScrollRiseState({
    ...BASE_CONTAINER,
    elementTop: 840,
    elementBottom: 1040,
    elementWidth: 320,
    elementHeight: 200,
    wasSettled: true,
    isInitialMount: false,
  });

  assert.deepEqual(state, {
    progress: 1,
    opacity: 1,
    offsetY: 0,
    settled: true,
  });
});

test('cards near the bottom of the scroll container settle cleanly so footer content is never stuck dimmed', () => {
  const atBottom = computeScrollRiseState({
    ...BASE_CONTAINER,
    scrollTop: 1600,
    scrollHeight: 2400,
    clientHeight: 800,
    elementTop: 740,
    elementBottom: 840,
    elementWidth: 320,
    elementHeight: 100,
    wasSettled: false,
    isInitialMount: false,
  });

  assert.deepEqual(atBottom, {
    progress: 1,
    opacity: 1,
    offsetY: 0,
    settled: true,
  });
});

test('fail-safes always keep content visible on reduced motion, intermediate scrollers, swipe previews, or unmeasurable geometry', () => {
  const cases = [
    computeScrollRiseState({
      ...BASE_CONTAINER,
      elementTop: 950,
      elementBottom: 1100,
      elementWidth: 300,
      elementHeight: 150,
      wasSettled: false,
      isInitialMount: false,
      reducedMotion: true,
    }),
    computeScrollRiseState({
      ...BASE_CONTAINER,
      elementTop: 950,
      elementBottom: 1100,
      elementWidth: 300,
      elementHeight: 150,
      wasSettled: false,
      isInitialMount: false,
      disabled: true,
    }),
    computeScrollRiseState({
      ...BASE_CONTAINER,
      elementTop: 950,
      elementBottom: 1100,
      elementWidth: 300,
      elementHeight: 150,
      wasSettled: false,
      isInitialMount: false,
      hasIntermediateScroller: true,
    }),
    computeScrollRiseState({
      ...BASE_CONTAINER,
      containerHeight: 0,
      elementTop: 950,
      elementBottom: 1100,
      elementWidth: 300,
      elementHeight: 150,
      wasSettled: false,
      isInitialMount: false,
    }),
    computeScrollRiseState({
      ...BASE_CONTAINER,
      elementTop: Number.NaN,
      elementBottom: 1100,
      elementWidth: 0,
      elementHeight: 0,
      wasSettled: false,
      isInitialMount: false,
    }),
  ];

  for (const state of cases) {
    assert.deepEqual(state, {
      progress: 1,
      opacity: 1,
      offsetY: 0,
      settled: true,
    });
  }
});
