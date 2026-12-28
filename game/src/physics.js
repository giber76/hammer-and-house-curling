// Stone physics: ice friction, the curl from the turn, sweeping, and
// granite-on-granite collisions. Pure functions over plain stone objects
// so the aim preview and the AI can simulate the very same ice.

import { PHYSICS, SHEET, STONE_RADIUS } from './config.js';

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0, spin: 0, angle: 0,
    moving: false, out: false, fade: 1, id: Math.random().toString(36).slice(2, 8),
  };
}

export function stoneSpeed(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x, stone.y - SHEET.teeY);
}

export function inHouse(stone) {
  return !stone.out && distanceToButton(stone) <= SHEET.houseRadius + STONE_RADIUS;
}

export function inGuardZone(stone) {
  return !stone.out && !inHouse(stone)
    && stone.y <= SHEET.guardZoneTop && stone.y >= SHEET.guardZoneBottom
    && Math.abs(stone.x) <= SHEET.halfWidth;
}

// One physics step. `sweep` is -1, 0 or 1: 0 no sweeping, otherwise the
// side the brushes favour, which also nudges the line a touch that way.
// Returns collision events [{a, b, impact}] for sound and sparks.
export function stepStones(stones, dt, sweep, activeStone) {
  const events = [];
  for (const stone of stones) {
    if (stone.out) { stone.fade = Math.max(0, stone.fade - dt * 1.6); continue; }
    const speed = stoneSpeed(stone);
    if (speed <= 0) continue;

    const swept = sweep !== 0 && stone === activeStone;
    const friction = PHYSICS.friction * (swept ? PHYSICS.sweepFrictionFactor : 1);

    // Curl grows as the stone slows: the turn bites late, which is why a
    // draw bends most in the last metres before the house.
    const curlFactor = swept ? PHYSICS.sweepCurlFactor : 1;
    const lateBite = 0.55 + 0.9 * Math.max(0, 1 - speed / 3.2);
    const curlAccel = stone.spin * PHYSICS.curlStrength * lateBite * curlFactor;
    // Lateral direction is perpendicular to travel; positive spin is an
    // in-turn that curls the stone to the right of its line.
    const px = stone.vy / speed, py = -stone.vx / speed;
    stone.vx += px * curlAccel * dt;
    stone.vy += py * curlAccel * dt;
    if (swept) stone.vx += sweep * 0.012 * dt; // directional sweeping

    const newSpeed = Math.max(0, stoneSpeed(stone) - friction * dt);
    if (newSpeed <= PHYSICS.stopSpeed && speed < 0.12) {
      stone.vx = 0; stone.vy = 0; stone.moving = false;
    } else {
      const scale = newSpeed / stoneSpeed(stone);
      stone.vx *= scale; stone.vy *= scale;
      stone.moving = newSpeed > 0;
    }
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
    stone.angle += stone.spin * dt * (0.6 + speed * 0.35);

    if (Math.abs(stone.x) > SHEET.halfWidth + STONE_RADIUS * 0.4
        || stone.y > SHEET.outBackY) {
      stone.out = true; stone.moving = false;
    }
  }

  // Equal-mass elastic collisions with a little energy loss and spin
  // transfer, resolved pairwise with positional separation.
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      if (a.out || b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = STONE_RADIUS * 2;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist, ny = dy / dist;
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const relVx = b.vx - a.vx, relVy = b.vy - a.vy;
      const alongNormal = relVx * nx + relVy * ny;
      if (alongNormal >= 0) continue;
      const impulse = -(1 + PHYSICS.restitution) * alongNormal / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      const spinKick = (relVx * -ny + relVy * nx) * 0.12;
      a.spin = clampSpin(a.spin - spinKick);
      b.spin = clampSpin(b.spin + spinKick + a.spin * 0.25);
      a.moving = stoneSpeed(a) > 0; b.moving = stoneSpeed(b) > 0;
      events.push({ a, b, impact: Math.abs(alongNormal) });
    }
  }
  return events;
}

function clampSpin(spin) {
  return Math.max(-1.4, Math.min(1.4, spin));
}

export function anyStoneMoving(stones) {
  return stones.some((s) => !s.out && stoneSpeed(s) > PHYSICS.stopSpeed);
}

// Simulate a delivery on a clone of the sheet: the dotted aim preview and
// the AI's shot search both run this, so what you preview is what physics
// does (until you sweep). Returns the path and where every stone rests.
export function simulateShot(stones, team, aimAngle, speed, spin, sweepPlan = null) {
  const clones = stones.filter((s) => !s.out).map((s) => ({ ...s, vx: 0, vy: 0, moving: false }));
  const thrown = makeStone(team, 0, SHEET.releaseY);
  thrown.vx = Math.sin(aimAngle) * speed;
  thrown.vy = Math.cos(aimAngle) * speed;
  thrown.spin = spin;
  thrown.moving = true;
  clones.push(thrown);
  const path = [{ x: thrown.x, y: thrown.y }];
  const dt = 1 / 120;
  for (let step = 0; step < 120 * 16; step++) {
    const sweep = sweepPlan ? sweepPlan(thrown, step * dt) : 0;
    stepStones(clones, dt, sweep, thrown);
    if (step % 6 === 0) path.push({ x: thrown.x, y: thrown.y });
    if (!anyStoneMoving(clones)) break;
  }
  path.push({ x: thrown.x, y: thrown.y });
  return { path, stones: clones, thrown };
}

// Who is counting right now, and by how much. Only the team with the
// closest stone scores, one point per stone nearer than the rival's best.
export function scoreHouse(stones) {
  const counting = stones.filter(inHouse)
    .map((s) => ({ stone: s, dist: distanceToButton(s) }))
    .sort((a, b) => a.dist - b.dist);
  if (counting.length === 0) return { team: -1, points: 0, counting: [] };
  const bestTeam = counting[0].stone.team;
  let points = 0;
  for (const entry of counting) {
    if (entry.stone.team !== bestTeam) break;
    points++;
  }
  return { team: bestTeam, points, counting };
}
