// Hammer & House — sheet geometry, teams and shot weights.
// World units are metres. The tee (button) is the origin, the delivering
// end is at negative y, and stones travel toward positive y (up-screen).

export const SHEET = {
  halfWidth: 2.375,          // side lines at x = ±2.375
  houseRadius: 1.83,         // 12-foot ring
  ringRadii: [1.83, 1.22, 0.61, 0.152],
  teeY: 0,
  backLineY: 1.83,
  hogLineY: -7.5,
  releaseY: -11,             // where a delivered stone enters play
  hackY: -17,                // shown on the full-sheet minimap
  guardZoneTop: -1.9,        // free-guard zone: hog line to house edge
  guardZoneBottom: -4.4,
  outBackY: 2.8,
};

export const STONE_RADIUS = 0.145;
export const STONES_PER_END = 8;

export const TEAMS = [
  {
    id: 'you', name: 'YOU', club: 'Amber Works', short: 'AMB',
    handle: '#ffb020', handleDark: '#c47b00', glow: 'rgba(255,176,32,0.55)',
  },
  {
    id: 'cpu', name: 'RIVAL', club: 'Violet Union', short: 'VIO',
    handle: '#a06bff', handleDark: '#6d3fd1', glow: 'rgba(160,107,255,0.55)',
  },
];

export const PHYSICS = {
  friction: 0.42,            // m/s^2 of ice drag on a running stone
  sweepFrictionFactor: 0.82, // sweeping cuts drag: the stone runs farther
  sweepCurlFactor: 0.45,     // ...and holds its line instead of curling
  curlStrength: 0.062,       // lateral acceleration from the turn
  restitution: 0.93,         // granite on granite is lively
  stopSpeed: 0.035,
  timeScale: 1.35,           // a draw takes about five real seconds
};

export const SHOT_PRESETS = {
  draw:    { label: 'DRAW',    power: 41, blurb: 'Weight to the button' },
  guard:   { label: 'GUARD',   power: 29, blurb: 'Stop in front of the house' },
  freeze:  { label: 'FREEZE',  power: 43, blurb: 'Rest against their stone' },
  takeout: { label: 'TAKEOUT', power: 72, blurb: 'Hit it and roll out' },
};

export const DIFFICULTIES = {
  club:     { label: 'CLUB',     aimError: 0.016, powerError: 3.4, blurb: 'A friendly club rival' },
  pro:      { label: 'PRO',      aimError: 0.008, powerError: 1.8, blurb: 'Reads the house well' },
  champion: { label: 'CHAMPION', aimError: 0.004, powerError: 0.9, blurb: 'Nearly never misses' },
};

// Power 0..100 maps to release speed. A draw to the button needs about
// sqrt(2 * friction * 11 m) ≈ 3.04 m/s, which lands near power 41.
export function powerToSpeed(power) {
  return 1.55 + (power / 100) * 3.75;
}
export function speedToPower(speed) {
  return ((speed - 1.55) / 3.75) * 100;
}
export function drawSpeedTo(targetY) {
  const distance = Math.max(0.5, targetY - SHEET.releaseY);
  return Math.sqrt(2 * PHYSICS.friction * distance);
}
