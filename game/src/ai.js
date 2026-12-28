// The rival skip: reads the house, picks a call (draw, guard, freeze,
// takeout, hit-and-roll), then searches aim/power/spin by simulating the
// real physics and keeping the shot that leaves the best house. Skill
// levels add honest execution error on top of a sound plan.

import { DIFFICULTIES, SHEET, STONE_RADIUS, drawSpeedTo, speedToPower } from './config.js';
import { distanceToButton, inGuardZone, inHouse, scoreHouse, simulateShot } from './physics.js';
import { gaussian } from './random.js';

// Value of a resting sheet for `team`: counting stones are gold, shot
// stone matters most, guards in front of your own counters are worth a
// little, and rival counters are a debt.
export function evaluateHouse(stones, team) {
  const score = scoreHouse(stones);
  let value = 0;
  if (score.team === team) value += score.points * 3.2;
  if (score.team === 1 - team) value -= score.points * 3.2;
  for (const stone of stones) {
    if (stone.out) continue;
    const dist = distanceToButton(stone);
    if (inHouse(stone)) {
      const closeness = Math.max(0, 1 - dist / SHEET.houseRadius);
      value += (stone.team === team ? 1 : -1) * (0.5 + closeness * 1.6);
    } else if (inGuardZone(stone) && Math.abs(stone.x) < 0.9) {
      value += stone.team === team ? 0.35 : -0.35;
    }
  }
  return value;
}

function aimAtPoint(x, y) {
  return Math.atan2(x, y - SHEET.releaseY);
}

// Candidate calls for this situation, best first. The search below still
// verifies each one against the actual stones on the sheet.
export function chooseCall(state) {
  const { stones, team, stonesLeft, end, endsTotal, score, hammer } = state;
  const house = scoreHouse(stones);
  const rivalShot = house.team === 1 - team && house.counting.length > 0
    ? house.counting[0].stone : null;
  const myShot = house.team === team && house.counting.length > 0
    ? house.counting[0].stone : null;
  const lastStone = stonesLeft === 1;
  const lateMatch = end >= endsTotal;
  const behind = score[team] < score[1 - team];

  if (rivalShot && house.points >= 2) return { kind: 'takeout', target: rivalShot, why: 'Two counting against us — clear the house' };
  if (rivalShot && lastStone && hammer === team) return { kind: 'takeout', target: rivalShot, why: 'Hammer stone: take the point away' };
  if (rivalShot && distanceToButton(rivalShot) < 0.45 && !lastStone) {
    return { kind: 'freeze', target: rivalShot, why: 'Freeze onto their shot stone' };
  }
  if (rivalShot && stonesLeft <= 2) return { kind: 'takeout', target: rivalShot, why: 'Remove their counter' };
  if (myShot && !lastStone && Math.abs(myShot.x) < 0.7) {
    return { kind: 'guard', target: myShot, why: 'Guard our shot stone' };
  }
  if (lateMatch && behind && myShot) return { kind: 'draw', target: null, why: 'Chase the extra point' };
  if (!myShot && !rivalShot && stonesLeft === 8) return { kind: 'guard', target: null, why: 'Open with a centre guard' };
  return { kind: 'draw', target: null, why: hammer === team ? 'Draw for the deuce' : 'Draw to the button' };
}

function candidatesFor(call, team) {
  const list = [];
  const spins = [-0.85, -0.5, 0.5, 0.85];
  if (call.kind === 'takeout' && call.target) {
    for (const spin of spins) {
      for (const weight of [3.9, 4.25, 4.6]) {
        // At takeout weight there is little time to curl, so aim almost
        // straight at the target; search a few contact points (full hit,
        // hit-and-roll each way) and let the house evaluation choose.
        for (const contact of [-0.14, 0, 0.14]) {
          const aimX = call.target.x + contact - spin * 0.12;
          list.push({ aim: aimAtPoint(aimX, call.target.y), speed: weight, spin });
        }
      }
    }
  } else if (call.kind === 'freeze' && call.target) {
    for (const spin of spins) {
      const restY = call.target.y - STONE_RADIUS * 2 - 0.02;
      list.push({
        aim: aimAtPoint(call.target.x - spin * 0.5, restY),
        speed: drawSpeedTo(restY) * 1.02, spin,
      });
    }
  } else if (call.kind === 'guard') {
    const guardX = call.target ? call.target.x * 0.8 : 0;
    for (const spin of [-0.45, 0.45]) {
      for (const guardY of [-2.75, -3.15]) {
        list.push({
          aim: aimAtPoint(guardX - spin * 0.35, guardY),
          speed: drawSpeedTo(guardY), spin,
        });
      }
    }
  } else {
    for (const spin of spins) {
      for (const targetY of [-0.35, 0.05, 0.4]) {
        for (const targetX of [-0.35, 0, 0.35]) {
          list.push({
            aim: aimAtPoint(targetX - spin * 0.62, targetY),
            speed: drawSpeedTo(targetY), spin,
          });
        }
      }
    }
  }
  return list;
}

// Plan one AI delivery: simulate every candidate, keep the best house,
// then blur it by the difficulty's execution error.
export function planAiShot(state, random) {
  const call = chooseCall(state);
  let best = null;
  for (const candidate of candidatesFor(call, state.team)) {
    const result = simulateShot(state.stones, state.team, candidate.aim, candidate.speed, candidate.spin);
    let value = evaluateHouse(result.stones, state.team);
    if (call.kind === 'takeout' && call.target) {
      const targetAfter = result.stones.find((s) => s.id === call.target.id);
      if (!targetAfter || targetAfter.out || !inHouse(targetAfter)) value += 1.4;
    }
    if (call.kind === 'guard' && inGuardZone(result.thrown)) value += 0.8;
    if (!best || value > best.value) best = { ...candidate, value };
  }
  const skill = DIFFICULTIES[state.difficulty] || DIFFICULTIES.pro;
  const aim = best.aim + gaussian(random) * skill.aimError;
  const power = Math.max(5, Math.min(100,
    speedToPower(best.speed) + gaussian(random) * skill.powerError));
  return {
    kind: call.kind, why: call.why, aim, power,
    spin: best.spin, target: call.target || null,
  };
}

// Should the AI sweep its own stone? Sweep a draw that is dying short of
// the house, or one curling away from the button; never sweep a takeout.
export function aiShouldSweep(stone, kind) {
  if (!stone || kind === 'takeout') return 0;
  const speed = Math.hypot(stone.vx, stone.vy);
  const dyingShort = stone.y < -1.6 && speed < 1.15;
  const curlingAway = Math.abs(stone.x) > 0.85 && stone.y < 0 && speed > 0.5;
  if (dyingShort) return stone.x > 0 ? -1 : 1;
  if (curlingAway) return stone.x > 0 ? -1 : 1;
  return 0;
}
