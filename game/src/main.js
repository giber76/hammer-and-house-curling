// Hammer & House — match flow: ends, hammer, alternating deliveries,
// sweeping, free-guard rule, scoring, extra end, and the staged
// screenshot scenes (?shot=cover|aim|takeout|menu) that render real
// game states for the entry's screenshots.

import { DIFFICULTIES, PHYSICS, SHEET, SHOT_PRESETS, STONES_PER_END, TEAMS, powerToSpeed } from './config.js';
import { anyStoneMoving, inGuardZone, inHouse, makeStone, scoreHouse, simulateShot, stepStones, stoneSpeed } from './physics.js';
import { aiShouldSweep, planAiShot } from './ai.js';
import { CurlingAudio } from './audio.js';
import { LAYOUT, VIEW, drawGame, screenToWorldX } from './render.js';
import { makeRandom } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const random = makeRandom(Number(params.get('seed') || 7));
const audio = new CurlingAudio();

const state = {
  phase: 'menu', stones: [], active: null, trail: [], lastTrail: [], particles: [],
  cameraY: -0.35, end: 1, endsTotal: 4, score: [0, 0], endScores: [],
  hammer: 0, turnTeam: 0, stonesThrown: [0, 0],
  aim: { angle: 0, power: SHOT_PRESETS.draw.power, spin: 0.55, preset: 'draw' },
  aiPlan: null, shotKind: 'draw', shotNote: '',
  message: 'Welcome to the club', subMessage: 'Set up a match to begin',
  banner: '', bannerTimer: 0, sweeping: false, sweepSide: 1,
  difficulty: 'pro', help: false, paused: false, muted: false, fast: false,
  timer: 0, snapshotBeforeShot: [], deliveredThisEnd: 0, frozenShot: false,
};
const ui = { mouse: { x: -99, y: -99 }, buttons: [], time: 0 };
const keys = new Set();
let pointerHeld = false;
let brushSoundTimer = 0;

function announce(message, subMessage = '') {
  state.message = message;
  state.subMessage = subMessage;
  statusLine.textContent = `${message}. ${subMessage}`;
}

function showBanner(text, seconds = 2.4) {
  state.banner = text;
  state.bannerTimer = seconds;
}

function updatePreview() {
  if (state.phase === 'aim') {
    const result = simulateShot(state.stones, 0, state.aim.angle,
      powerToSpeed(state.aim.power), state.aim.spin);
    state.preview = result.path;
  } else if (state.phase === 'aiAim' && state.aiPlan) {
    const result = simulateShot(state.stones, 1, state.aiPlan.aim,
      powerToSpeed(state.aiPlan.power), state.aiPlan.spin);
    state.preview = result.path;
  } else {
    state.preview = null;
  }
}

export function startMatch() {
  state.score = [0, 0];
  state.endScores = Array.from({ length: state.endsTotal }, () => [null, null]);
  state.end = 1;
  state.hammer = 0;
  startEnd();
  announce('End 1 — you hold the hammer', 'Rival throws first, you throw last');
}

function startEnd() {
  state.stones = [];
  state.active = null;
  state.trail = []; state.lastTrail = []; state.particles = [];
  state.stonesThrown = [0, 0];
  state.deliveredThisEnd = 0;
  state.turnTeam = 1 - state.hammer; // hammer team throws last
  state.cameraY = -0.35;
  beginTurn();
}

function beginTurn() {
  state.sweeping = false;
  state.active = null;
  if (state.stonesThrown[0] >= STONES_PER_END && state.stonesThrown[1] >= STONES_PER_END) {
    finishEnd();
    return;
  }
  if (state.turnTeam === 0) {
    state.phase = 'aim';
    applyPreset(state.aim.preset, false);
    const left = STONES_PER_END - state.stonesThrown[0];
    announce(`Your stone ${state.stonesThrown[0] + 1} of 8`,
      left === 1 && state.hammer === 0 ? 'Hammer stone — make it count' : 'Aim with the mouse, SPACE to deliver');
  } else {
    state.phase = 'aiAim';
    state.timer = 1.5;
    state.aiPlan = planAiShot({
      stones: state.stones, team: 1,
      stonesLeft: STONES_PER_END - state.stonesThrown[1],
      end: state.end, endsTotal: state.endsTotal,
      score: state.score, hammer: state.hammer, difficulty: state.difficulty,
    }, random);
    announce(`Rival calls ${state.aiPlan.kind}`, state.aiPlan.why);
  }
  updatePreview();
}

function applyPreset(kind, announceIt = true) {
  state.aim.preset = kind;
  state.aim.power = SHOT_PRESETS[kind].power;
  const house = scoreHouse(state.stones);
  const rivalShot = house.team === 1 && house.counting.length ? house.counting[0].stone : null;
  if ((kind === 'takeout' || kind === 'freeze') && rivalShot) {
    const targetY = kind === 'freeze' ? rivalShot.y - 0.31 : rivalShot.y;
    state.aim.angle = Math.atan2(rivalShot.x - state.aim.spin * (kind === 'takeout' ? 0.12 : 0.5), targetY - SHEET.releaseY);
    if (kind === 'freeze') state.aim.power = 42;
  } else if (kind === 'guard') {
    state.aim.angle = Math.atan2(-state.aim.spin * 0.35, -2.9 - SHEET.releaseY);
  } else {
    state.aim.angle = Math.atan2(-state.aim.spin * 0.62, 0 - SHEET.releaseY);
  }
  if (announceIt) announce(`${SHOT_PRESETS[kind].label} called`, SHOT_PRESETS[kind].blurb);
  updatePreview();
}

function deliver(team, angle, power, spin, kind) {
  state.snapshotBeforeShot = state.stones
    .filter((s) => !s.out)
    .map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y, guard: inGuardZone(s) }));
  const stone = makeStone(team, 0, SHEET.releaseY);
  const speed = powerToSpeed(power);
  stone.vx = Math.sin(angle) * speed;
  stone.vy = Math.cos(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.angle = angle;
  state.stones.push(stone);
  state.active = stone;
  state.shotKind = kind;
  state.stonesThrown[team]++;
  state.deliveredThisEnd++;
  state.lastTrail = state.trail;
  state.trail = [{ x: stone.x, y: stone.y }];
  state.phase = 'sliding';
  state.preview = null;
  audio.ensureStarted();
  audio.deliveryWhoosh();
  announce(team === 0 ? 'Stone away!' : 'Rival stone running',
    team === 0 ? 'Hold SPACE to sweep it home' : 'Watch the line…');
}

function settleShot() {
  const stone = state.active;
  state.sweeping = false;
  audio.setRumble(0, false);

  // Hog-line violation: a stone that never reaches the hog line is out.
  if (stone && !stone.out && stone.y < SHEET.hogLineY) {
    stone.out = true;
    showBanner('HOGGED — TOO LIGHT');
    announce('Hogged stone removed', 'It never crossed the hog line');
  }

  // Free-guard rule: in the first four stones, removing a rival guard
  // restores the guard and removes the shooter instead.
  if (state.deliveredThisEnd <= 4 && stone) {
    for (const before of state.snapshotBeforeShot) {
      if (!before.guard || before.team === stone.team) continue;
      const now = state.stones.find((s) => s.id === before.id);
      if (now && (now.out || !inGuardZone(now))) {
        now.x = before.x; now.y = before.y; now.vx = 0; now.vy = 0; now.out = false; now.fade = 1;
        stone.out = true;
        showBanner('FREE GUARD — RESTORED');
        announce('Guard restored, shooter removed', 'Free-guard zone protects early guards');
        break;
      }
    }
  }

  state.stones = state.stones.filter((s) => !s.out || s.fade > 0.05);
  const house = scoreHouse(state.stones);
  if (house.team >= 0) {
    state.shotNote = `${TEAMS[house.team].name} counting ${house.points} after that stone`;
  } else {
    state.shotNote = 'House still open';
  }
  state.active = null;
  state.turnTeam = 1 - state.turnTeam;
  state.phase = 'settle';
  state.timer = 0.9;
}

function finishEnd() {
  const house = scoreHouse(state.stones);
  const points = [0, 0];
  if (house.team >= 0) points[house.team] = house.points;
  if (state.endScores[state.end - 1]) state.endScores[state.end - 1] = points;
  else state.endScores.push(points);
  state.score[0] += points[0];
  state.score[1] += points[1];

  // Hammer: loser of the end takes it; a blank end leaves it put.
  if (house.team >= 0) state.hammer = 1 - house.team;

  const tied = state.score[0] === state.score[1];
  const lastEnd = state.end >= state.endsTotal;
  audio.endChime(points[0]);
  if (lastEnd && !tied) {
    state.phase = 'matchEnd';
    showBanner('', 0);
    announce(state.score[0] > state.score[1] ? 'You win the match!' : 'Rival wins the match',
      `Final score ${state.score[0]} — ${state.score[1]}`);
    return;
  }
  if (lastEnd && tied) {
    state.endsTotal++;
    state.endScores.push([null, null]);
    showBanner(`TIED — EXTRA END ${state.endsTotal}`, 3);
  } else if (house.team === -1) {
    showBanner(`END ${state.end} BLANKED`, 3);
  } else {
    showBanner(`${TEAMS[house.team].name} SCORE ${house.points} — END ${state.end}`, 3);
  }
  announce(`End ${state.end} complete`,
    `${TEAMS[state.hammer].name} hold the hammer next`);
  state.phase = 'endScore';
  state.timer = 3.2;
}

function updateSliding(dt) {
  const stone = state.active;
  if (!stone) { settleShot(); return; }
  let sweep = 0;
  if (stone.team === 0) {
    const wantSweep = keys.has(' ') || keys.has('s') || pointerHeld;
    if (wantSweep && stoneSpeed(stone) > 0.25) {
      sweep = keys.has('a') ? -1 : keys.has('d') ? 1 : state.sweepSide;
      state.sweeping = true;
      brushSoundTimer -= dt;
      if (brushSoundTimer <= 0) { audio.brushSwish(); brushSoundTimer = 0.22; }
    } else state.sweeping = false;
  } else {
    sweep = aiShouldSweep(stone, state.shotKind);
    state.sweeping = sweep !== 0 && stoneSpeed(stone) > 0.25;
    if (!state.sweeping) sweep = 0;
  }

  const steps = state.fast ? 4 : 1;
  for (let i = 0; i < steps; i++) {
    const subDt = (dt * PHYSICS.timeScale) / 3;
    for (let j = 0; j < 3; j++) {
      const events = stepStones(state.stones, subDt, sweep, stone);
      for (const event of events) {
        audio.stoneClack(event.impact);
        spawnSparks(event.b, event.impact);
        if (event.impact > 1.6) showBanner('TAKEOUT!', 1.4);
        else if (event.impact > 0.5) showBanner('CONTACT', 1.0);
      }
    }
  }
  if (state.sweeping) {
    state.trail.push({ x: stone.x, y: stone.y });
    if (state.trail.length > 220) state.trail.shift();
    spawnSpray(stone);
  } else if (state.trail.length && stone.y > SHEET.hogLineY) {
    // A faint running line even unswept, so the path reads on screen.
    const last = state.trail[state.trail.length - 1];
    if (Math.hypot(stone.x - last.x, stone.y - last.y) > 0.35) {
      state.trail.push({ x: stone.x, y: stone.y });
    }
  }
  audio.setRumble(stoneSpeed(stone), state.sweeping);
  if (!anyStoneMoving(state.stones)) settleShot();
}

function spawnSpray(stone) {
  for (let i = 0; i < 3; i++) {
    state.particles.push({
      x: stone.x + (random() - 0.5) * 0.5,
      y: stone.y + 0.25 + random() * 0.2,
      vx: (random() - 0.5) * 0.8, vy: 0.4 + random() * 0.6,
      life: 0.7, size: 1.5 + random() * 2.2,
    });
  }
}
function spawnSparks(stone, impact) {
  const count = Math.min(16, 4 + Math.floor(impact * 4));
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    state.particles.push({
      x: stone.x, y: stone.y,
      vx: Math.cos(angle) * (0.5 + random()), vy: Math.sin(angle) * (0.5 + random()),
      life: 0.55, size: 1.4 + random() * 2,
    });
  }
}

function update(dt) {
  ui.time += dt;
  if (state.bannerTimer > 0) {
    state.bannerTimer -= dt;
    if (state.bannerTimer <= 0 && state.phase !== 'endScore') state.banner = '';
  }
  state.particles = state.particles.filter((p) => (p.life -= dt) > 0);
  for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; }
  if (state.paused || state.frozenShot) return;

  // Camera: house for aiming, follows the stone, settles back on house.
  let cameraTarget = -0.35;
  if (state.phase === 'sliding' && state.active) {
    cameraTarget = Math.max(-6.4, Math.min(-0.35, state.active.y + 0.9));
  }
  state.cameraY += (cameraTarget - state.cameraY) * Math.min(1, dt * 2.6);

  if (state.phase === 'aiAim') {
    state.timer -= dt;
    if (state.timer <= 0 && state.aiPlan) {
      deliver(1, state.aiPlan.aim, state.aiPlan.power, state.aiPlan.spin, state.aiPlan.kind);
    }
  } else if (state.phase === 'sliding') {
    updateSliding(dt);
  } else if (state.phase === 'settle') {
    state.timer -= dt;
    if (state.timer <= 0) beginTurn();
  } else if (state.phase === 'endScore') {
    state.timer -= dt;
    if (state.timer <= 0) {
      state.end++;
      state.banner = '';
      startEnd();
    }
  }
}

// ---------- input ----------
function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW.width,
    y: (event.clientY - rect.top) / rect.height * VIEW.height,
  };
}

function handleButton(id) {
  audio.ensureStarted(); audio.uiClick();
  if (id === 'start') startMatch();
  else if (id === 'menu') { state.phase = 'menu'; }
  else if (id === 'deliver' && state.phase === 'aim') {
    deliver(0, state.aim.angle, state.aim.power, state.aim.spin, state.aim.preset);
  } else if (id.startsWith('preset:') && state.phase === 'aim') {
    applyPreset(id.slice(7));
  } else if (id.startsWith('ends:')) {
    state.endsTotal = Number(id.slice(5));
  } else if (id.startsWith('difficulty:')) {
    state.difficulty = id.slice(11);
  } else if (id === 'closeHelp' || id === 'help') state.help = !state.help;
  else if (id === 'sound') state.muted = audio.toggleMute();
  else if (id === 'pause') state.paused = !state.paused;
}

canvas.addEventListener('pointermove', (event) => {
  ui.mouse = canvasPoint(event);
  if (state.phase === 'aim'
      && ui.mouse.x >= LAYOUT.sheet.x && ui.mouse.x <= LAYOUT.sheet.x + LAYOUT.sheet.w) {
    const targetX = screenToWorldX(state, ui.mouse.x);
    state.aim.angle = Math.atan2(targetX, 0 - SHEET.releaseY);
    updatePreview();
  }
});
canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  ui.mouse = canvasPoint(event);
  const button = [...ui.buttons].reverse().find((b) =>
    ui.mouse.x >= b.x && ui.mouse.x <= b.x + b.w && ui.mouse.y >= b.y && ui.mouse.y <= b.y + b.h);
  if (button) {
    if (button.id === 'sweep') pointerHeld = true;
    else handleButton(button.id);
  } else if (state.phase === 'sliding') {
    pointerHeld = true;
  }
});
window.addEventListener('pointerup', () => { pointerHeld = false; });
canvas.addEventListener('wheel', (event) => {
  if (state.phase !== 'aim') return;
  event.preventDefault();
  state.aim.power = clamp(state.aim.power - Math.sign(event.deltaY) * 1.5, 5, 100);
  updatePreview();
}, { passive: false });

function clamp(value, lo, hi) { return Math.max(lo, Math.min(hi, value)); }

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys.add(key === ' ' ? ' ' : key);
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  audio.ensureStarted();
  if (key === 'h') state.help = !state.help;
  else if (key === 'm') { state.muted = audio.toggleMute(); }
  else if (key === 'p') state.paused = !state.paused;
  else if (key === 'f') state.fast = !state.fast;
  else if (key === 'r' && state.phase !== 'menu') startMatch();
  else if (key === 'enter' && state.phase === 'menu') startMatch();
  else if (state.phase === 'aim') {
    if (key === ' ' || key === 'enter') {
      deliver(0, state.aim.angle, state.aim.power, state.aim.spin, state.aim.preset);
    } else if (key === 'arrowup' || key === 'w') {
      state.aim.power = clamp(state.aim.power + 1, 5, 100); updatePreview();
    } else if (key === 'arrowdown') {
      state.aim.power = clamp(state.aim.power - 1, 5, 100); updatePreview();
    } else if (key === 'arrowleft') {
      state.aim.angle -= 0.004; updatePreview();
    } else if (key === 'arrowright') {
      state.aim.angle += 0.004; updatePreview();
    } else if (key === 'q') {
      state.aim.spin = clamp(state.aim.spin - 0.15, -1, 1); updatePreview();
    } else if (key === 'e') {
      state.aim.spin = clamp(state.aim.spin + 0.15, -1, 1); updatePreview();
    } else if (['1', '2', '3', '4'].includes(key)) {
      applyPreset(['draw', 'guard', 'freeze', 'takeout'][Number(key) - 1]);
    }
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

// ---------- staged screenshot scenes (real game states) ----------
function stageStone(team, x, y, angle = 0.4) {
  const stone = makeStone(team, x, y);
  stone.angle = angle;
  state.stones.push(stone);
  return stone;
}
function stageTrail(fromX, fromY, toX, toY, bend = 0.35) {
  const points = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    points.push({
      x: fromX + (toX - fromX) * t + Math.sin(t * Math.PI) * bend,
      y: fromY + (toY - fromY) * t,
    });
  }
  return points;
}
function stageMatchBase() {
  state.endsTotal = 4;
  state.end = 3;
  state.score = [4, 3];
  state.endScores = [[2, 0], [0, 2], [2, 1], [null, null]];
  state.hammer = 0;
  state.difficulty = 'pro';
  state.cameraY = -0.35;
  state.frozenShot = true;
}

function stageShotScene(name) {
  stageMatchBase();
  if (name === 'cover') {
    // Mid-draw, brushes down, house already contested by both teams.
    stageStone(1, -0.42, 0.28, 0.9);            // violet counting
    stageStone(0, 0.55, -0.62, -0.4);           // amber second
    stageStone(1, -0.95, -1.15, 1.8);
    stageStone(0, 0.18, -2.85, 0.2);            // amber centre guard
    stageStone(1, -1.25, 0.95, 2.4);
    const active = stageStone(0, 0.62, -3.02, 0.55);
    active.vx = -0.16; active.vy = 1.55; active.spin = 0.55; active.moving = true;
    state.active = active;
    state.phase = 'sliding';
    state.turnTeam = 0;
    state.stonesThrown = [6, 6];
    state.sweeping = true;
    state.shotKind = 'draw';
    state.trail = stageTrail(0.05, -7.4, 0.62, -3.02, 0.3);
    state.lastTrail = stageTrail(-0.1, -7.2, -0.42, 0.28, -0.45);
    spawnSpray(active); spawnSpray(active);
    showBanner('SWEEP IT HOME!', 99);
    announce('Draw curling to the button', 'Brushes down — line holding');
  } else if (name === 'aim') {
    stageStone(1, 0.3, 0.18, 1.1);
    stageStone(0, -0.68, -0.5, -0.7);
    stageStone(1, 1.05, -0.85, 2.0);
    stageStone(0, -0.95, -2.85, 0.3);
    stageStone(1, -1.35, 0.7, 0.6);
    state.phase = 'aim';
    state.turnTeam = 0;
    state.stonesThrown = [5, 6];
    state.aim = { angle: Math.atan2(-0.34, 11), power: 41, spin: 0.55, preset: 'draw' };
    state.lastTrail = stageTrail(0.05, -7.4, 0.3, 0.18, 0.4);
    state.trail = [];
    updatePreview();
    showBanner('YOUR CALL — DRAW TO BUTTON', 99);
    announce('Your stone 6 of 8', 'Aim with the mouse, SPACE to deliver');
  } else if (name === 'takeout') {
    stageStone(1, -0.18, 0.12, 0.8);            // violet shot stone
    stageStone(1, 0.62, 0.72, 2.2);
    stageStone(0, -0.85, -0.72, -0.5);
    stageStone(0, 0.22, -2.8, 0.15);
    stageStone(1, -1.15, -1.5, 1.4);
    const active = stageStone(0, 0.28, -2.05, 0.35);
    active.vx = -0.22; active.vy = 3.1; active.spin = 0.5; active.moving = true;
    state.active = active;
    state.phase = 'sliding';
    state.turnTeam = 0;
    state.stonesThrown = [7, 7];
    state.sweeping = true;
    state.shotKind = 'takeout';
    state.trail = stageTrail(-0.05, -7.4, 0.28, -2.05, 0.28);
    state.lastTrail = stageTrail(0.1, -7.2, -0.18, 0.12, -0.3);
    spawnSpray(active);
    showBanner('TAKEOUT WEIGHT!', 99);
    announce('Hammer stone — clear it!', 'Hit it and roll to the button');
  } else if (name === 'menu') {
    stageStone(0, 1.35, -0.35, 0.5);
    stageStone(1, -1.4, 0.55, 1.6);
    stageStone(0, 0.95, 1.15, -0.9);
    stageStone(1, -1.55, -2.6, 0.25);
    stageStone(0, 1.5, -2.9, 0.9);
    state.phase = 'menu';
    state.turnTeam = 0;
    state.stonesThrown = [4, 4];
    state.lastTrail = stageTrail(0.05, -7.4, 1.35, -0.35, 0.35);
    announce('Welcome to the club', 'Set up a match to begin');
  }
}

const shot = params.get('shot');
if (shot) stageShotScene(shot);

// ---------- sizing + main loop ----------
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW.width * dpr;
  canvas.height = VIEW.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  drawGame(ctx, state, ui);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for headless play-tests: drive real deliveries and read state.
window.__hammerHouse = { state, startMatch, deliver, applyPreset, scoreHouse, update };
