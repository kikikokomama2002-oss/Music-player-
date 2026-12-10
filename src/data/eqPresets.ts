import type { EqPreset } from '../types/music';

// Standard 5-Band EQ Center Frequencies: [60, 230, 910, 3600, 14000] Hz
export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat Reference',
    description: 'Neutral studio response with zero coloration.',
    bandGainsDb: [0, 0, 0, 0, 0],
  },
  {
    id: 'warm-analog',
    name: 'Warm Analog',
    description: 'Low-mid bloom with smooth, rolled-off treble.',
    bandGainsDb: [2.5, 3.5, 0.5, -1.0, -2.5],
  },
  {
    id: 'late-night',
    name: 'Late Night',
    description: 'Full low-end presence at quiet listening levels.',
    bandGainsDb: [4.5, 2.0, -1.0, 1.0, -0.5],
  },
  {
    id: 'acoustic-presence',
    name: 'Acoustic Presence',
    description: 'Articulate midrange and airy harmonic detail.',
    bandGainsDb: [-1.5, 0, 2.0, 3.5, 2.5],
  },
  {
    id: 'sub-punch',
    name: 'Sub & Punch',
    description: 'Extended sub-bass weight and crisp transients.',
    bandGainsDb: [5.0, 2.5, -1.5, 1.5, 3.0],
  },
  {
    id: 'vocal-clarity',
    name: 'Vocal Focus',
    description: 'Clean vocal intelligibility with controlled lows.',
    bandGainsDb: [-2.0, 0, 3.0, 3.0, 1.0],
  },
];
