// All drawing: the top-down sheet and house, granite stones, brush
// trails and sweepers, the scoreboard with end + hammer, the full-sheet
// minimap, shot-plan meters and menu overlays. Canvas 2D, no assets.

import { DIFFICULTIES, SHEET, SHOT_PRESETS, STONE_RADIUS, TEAMS } from './config.js';
import { inHouse, scoreHouse } from './physics.js';
import { hashNoise } from './random.js';

export const VIEW = { width: 1280, height: 720 };
export const LAYOUT = {
  leftPanel: { x: 18, y: 18, w: 278, h: 684 },
  sheet: { x: 310, y: 18, w: 488, h: 684 },
  rightPanel: { x: 812, y: 18, w: 450, h: 684 },
  scale: 96,
  centreX: 554,
  centreY: 360,
};

const INK = '#eef4ff';
const DIM = '#9db4d4';
const PANEL = 'rgba(10,22,44,0.92)';
const GOLD = '#ffc94d';

export function worldToScreen(state, x, y) {
  return {
    x: LAYOUT.centreX + x * LAYOUT.scale,
    y: LAYOUT.centreY - (y - state.cameraY) * LAYOUT.scale,
  };
}
export function screenToWorldX(state, screenX) {
  return (screenX - LAYOUT.centreX) / LAYOUT.scale;
}

function panel(ctx, r, fill = PANEL) {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, 18);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function text(ctx, value, x, y, size, colour = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function drawButton(ctx, ui, id, x, y, w, h, label, options = {}) {
  const hover = ui.mouse.x >= x && ui.mouse.x <= x + w && ui.mouse.y >= y && ui.mouse.y <= y + h;
  ui.buttons.push({ id, x, y, w, h });
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 11);
  ctx.fillStyle = options.active ? '#ffb020' : hover ? '#2a4d86' : '#1a3464';
  ctx.fill();
  ctx.strokeStyle = options.active ? '#ffe1a0' : 'rgba(150,200,255,0.5)';
  ctx.lineWidth = options.active ? 2.5 : 1.5; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, options.size || 17,
    options.active ? '#231600' : INK, 'center', 800);
  if (options.sub) text(ctx, options.sub, x + w / 2, y + h + 12, 12.5, DIM, 'center', 600);
}

function drawBackdrop(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#071633'); grad.addColorStop(0.55, '#0a2148'); grad.addColorStop(1, '#061126');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Aurora ribbons over the clubhouse roofline.
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= VIEW.width; x += 32) {
      const y = 26 + band * 22 + Math.sin(x / 210 + time * 0.35 + band * 1.7) * 13;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = ['rgba(64,255,196,0.20)', 'rgba(90,170,255,0.16)', 'rgba(190,110,255,0.13)'][band];
    ctx.lineWidth = 15 - band * 3; ctx.stroke();
  }
  // Bunting across the top of the rink.
  for (let i = 0; i < 26; i++) {
    const x = 24 + i * 49;
    const y = 8 + Math.sin(i / 25 * Math.PI) * 10;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + 22, y); ctx.lineTo(x + 11, y + 17); ctx.closePath();
    ctx.fillStyle = ['#ffb020', '#a06bff', '#2fd4c4', '#ff5d7a'][i % 4];
    ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
  }
}

export function drawSheetIce(ctx, state) {
  const r = LAYOUT.sheet;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 18); ctx.clip();
  const ice = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
  ice.addColorStop(0, '#cfe6f7'); ice.addColorStop(0.5, '#f4fbff'); ice.addColorStop(1, '#c9e2f4');
  ctx.fillStyle = ice; ctx.fillRect(r.x, r.y, r.w, r.h);

  // Pebbled ice: deterministic sparkle that stays put as camera moves.
  const topWorldY = state.cameraY + (LAYOUT.centreY - r.y) / LAYOUT.scale;
  const bottomWorldY = state.cameraY - (r.y + r.h - LAYOUT.centreY) / LAYOUT.scale;
  for (let gy = Math.floor(bottomWorldY * 4); gy < topWorldY * 4; gy++) {
    for (let gx = -11; gx <= 11; gx++) {
      const n = hashNoise(gx, gy);
      if (n < 0.45) continue;
      const p = worldToScreen(state, gx / 4 + (n - 0.5) * 0.1, gy / 4);
      ctx.fillStyle = n > 0.85 ? 'rgba(255,255,255,0.9)' : 'rgba(150,190,225,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, n > 0.85 ? 1.8 : 1.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  const left = worldToScreen(state, -SHEET.halfWidth, 0).x;
  const right = worldToScreen(state, SHEET.halfWidth, 0).x;
  // Free-guard zone tint between hog line and house.
  const gzTop = worldToScreen(state, 0, SHEET.guardZoneTop).y;
  const gzBottom = worldToScreen(state, 0, SHEET.guardZoneBottom).y;
  ctx.fillStyle = 'rgba(47,212,196,0.13)';
  ctx.fillRect(left, gzTop, right - left, gzBottom - gzTop);
  text(ctx, 'FREE-GUARD ZONE', LAYOUT.sheet.x + 92, LAYOUT.sheet.y + LAYOUT.sheet.h - 20, 12.5, 'rgba(10,90,95,0.8)', 'center', 800);

  // Centre line and side lines.
  ctx.strokeStyle = 'rgba(40,90,160,0.5)'; ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.moveTo(LAYOUT.centreX, r.y); ctx.lineTo(LAYOUT.centreX, r.y + r.h); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#2a6db3'; ctx.lineWidth = 4;
  for (const x of [left, right]) {
    ctx.beginPath(); ctx.moveTo(x, r.y); ctx.lineTo(x, r.y + r.h); ctx.stroke();
  }

  drawHouse(ctx, state);
  drawSheetLines(ctx, state);
  ctx.restore();

  // Boards with original club sponsors.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 18);
  ctx.strokeStyle = '#123a6e'; ctx.lineWidth = 5; ctx.stroke();
  ctx.restore();
  const boards = ['AURORA ICE', 'GRANITE & GLIDE', 'HAMMER & HOUSE', 'PEBBLE CLUB'];
  boards.forEach((label, i) => {
    const y = 120 + i * 165;
    for (const x of [r.x + 13, r.x + r.w - 13]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 2);
      text(ctx, label, 0, 0, 13, 'rgba(18,58,110,0.55)', 'center', 800);
      ctx.restore();
    }
  });
}

function drawHouse(ctx, state) {
  const centre = worldToScreen(state, 0, SHEET.teeY);
  const rings = [
    [SHEET.ringRadii[0], '#1668b4'], [SHEET.ringRadii[1], '#ffffff'],
    [SHEET.ringRadii[2], '#e8435f'], [SHEET.ringRadii[3], '#ffffff'],
  ];
  ctx.save();
  ctx.shadowColor = 'rgba(20,60,110,0.35)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
  for (const [radius, colour] of rings) {
    ctx.beginPath(); ctx.arc(centre.x, centre.y, radius * LAYOUT.scale, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(10,40,80,0.35)'; ctx.lineWidth = 1.5;
  for (const [radius] of rings) {
    ctx.beginPath(); ctx.arc(centre.x, centre.y, radius * LAYOUT.scale, 0, Math.PI * 2); ctx.stroke();
  }
  // Tee cross.
  ctx.strokeStyle = 'rgba(10,40,80,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centre.x - 16, centre.y); ctx.lineTo(centre.x + 16, centre.y);
  ctx.moveTo(centre.x, centre.y - 16); ctx.lineTo(centre.x, centre.y + 16);
  ctx.stroke();
}

function drawSheetLines(ctx, state) {
  const r = LAYOUT.sheet;
  const lines = [
    [SHEET.backLineY, 'BACK LINE', '#e8435f'],
    [SHEET.hogLineY, 'HOG LINE', '#e8435f'],
  ];
  for (const [worldY, label, colour] of lines) {
    const y = worldToScreen(state, 0, worldY).y;
    if (y < r.y + 8 || y > r.y + r.h - 8) continue;
    ctx.strokeStyle = colour; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(r.x + 26, y); ctx.lineTo(r.x + r.w - 26, y); ctx.stroke();
    text(ctx, label, r.x + r.w - 34, y - 13, 12.5, colour, 'right', 800);
  }
  // Tee line through the button.
  const teeY = worldToScreen(state, 0, 0).y;
  ctx.strokeStyle = 'rgba(20,70,130,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(r.x + 26, teeY); ctx.lineTo(r.x + r.w - 26, teeY); ctx.stroke();
}

export function drawBrushTrail(ctx, state, trail, strength = 1) {
  if (!trail || trail.length < 2) return;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(LAYOUT.sheet.x, LAYOUT.sheet.y, LAYOUT.sheet.w, LAYOUT.sheet.h, 18); ctx.clip();
  // The polished band the brushes leave: brighter, glossier ice.
  for (const [width, colour] of [[40, 'rgba(70,150,205,0.38)'], [34, 'rgba(255,255,255,0.55)'], [22, 'rgba(175,230,255,0.65)']]) {
    ctx.beginPath();
    trail.forEach((point, i) => {
      const p = worldToScreen(state, point.x, point.y);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = colour; ctx.globalAlpha = strength;
    ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  }
  // Brush-stroke chevrons across the band.
  ctx.globalAlpha = 0.9 * strength;
  ctx.strokeStyle = '#eaf7ff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 2; i < trail.length; i += 3) {
    const p = worldToScreen(state, trail[i].x, trail[i].y);
    const q = worldToScreen(state, trail[i - 2].x, trail[i - 2].y);
    const dx = p.x - q.x, dy = p.y - q.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    ctx.beginPath();
    ctx.moveTo(p.x - nx * 17 + dx / len * 7, p.y - ny * 17 + dy / len * 7);
    ctx.lineTo(p.x, p.y);
    ctx.lineTo(p.x + nx * 17 + dx / len * 7, p.y + ny * 17 + dy / len * 7);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

export function drawStone(ctx, state, stone, options = {}) {
  const p = worldToScreen(state, stone.x, stone.y);
  const radius = STONE_RADIUS * LAYOUT.scale;
  const team = TEAMS[stone.team];
  ctx.save();
  ctx.globalAlpha = stone.fade;
  if (options.counting) {
    ctx.beginPath(); ctx.arc(p.x, p.y, radius + 7 + Math.sin(options.time * 4) * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
  }
  if (options.shot) {
    ctx.beginPath(); ctx.arc(p.x, p.y, radius + 12, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,201,77,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.shadowColor = 'rgba(15,45,85,0.45)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 4;
  const granite = ctx.createRadialGradient(p.x - radius * 0.35, p.y - radius * 0.4, radius * 0.2, p.x, p.y, radius);
  granite.addColorStop(0, '#9fb2c4'); granite.addColorStop(0.65, '#5d7085'); granite.addColorStop(1, '#33465c');
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = granite; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(10,25,45,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  // Running band highlight.
  ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.78, Math.PI * 1.05, Math.PI * 1.75);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Coloured handle, rotated by the stone's turn.
  ctx.translate(p.x, p.y); ctx.rotate(stone.angle);
  ctx.beginPath(); ctx.roundRect(-radius * 0.8, -radius * 0.3, radius * 1.6, radius * 0.6, radius * 0.3);
  ctx.fillStyle = team.handle; ctx.fill();
  ctx.strokeStyle = team.handleDark; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = team.handleDark; ctx.fill();
  ctx.beginPath(); ctx.arc(-radius * 0.1, -radius * 0.1, radius * 0.07, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
  ctx.restore();
}

export function drawSweepers(ctx, state, time) {
  const stone = state.active;
  if (!stone || !state.sweeping) return;
  const p = worldToScreen(state, stone.x, stone.y);
  const speed = Math.hypot(stone.vx, stone.vy);
  const dirX = speed > 0 ? stone.vx / speed : 0;
  const dirY = speed > 0 ? -stone.vy / speed : -1; // screen y flips
  const sideX = -dirY, sideY = dirX;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(LAYOUT.sheet.x, LAYOUT.sheet.y, LAYOUT.sheet.w, LAYOUT.sheet.h, 18); ctx.clip();
  for (const side of [-1, 1]) {
    const wiggle = Math.sin(time * 26 + side * 2.2) * 9;
    const bx = p.x + dirX * 30 + sideX * (side * 24 + wiggle);
    const by = p.y + dirY * 30 + sideY * (side * 24 + wiggle);
    // Brush handle angling back to a gloved hand.
    const hx = bx - dirX * 52 + sideX * side * 20;
    const hy = by - dirY * 52 + sideY * side * 20;
    ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(bx, by); ctx.stroke();
    // Brush head with bristles.
    ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(dirY, dirX));
    ctx.beginPath(); ctx.roundRect(-6, -19, 12, 38, 5);
    ctx.fillStyle = TEAMS[stone.team].handle; ctx.fill();
    ctx.strokeStyle = 'rgba(20,30,50,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
    for (let i = -15; i <= 15; i += 5) {
      ctx.beginPath(); ctx.moveTo(6, i); ctx.lineTo(13, i + 2); ctx.stroke();
    }
    ctx.restore();
    // Gloved hand.
    ctx.beginPath(); ctx.arc(hx, hy, 9, 0, Math.PI * 2);
    ctx.fillStyle = TEAMS[stone.team].handleDark; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // Ice spray.
  for (const particle of state.particles) {
    const pp = worldToScreen(state, particle.x, particle.y);
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(pp.x, pp.y, particle.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawTrajectory(ctx, state) {
  if (!state.preview || state.preview.length < 2) return;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(LAYOUT.sheet.x, LAYOUT.sheet.y, LAYOUT.sheet.w, LAYOUT.sheet.h, 18); ctx.clip();
  state.preview.forEach((point, i) => {
    if (i % 2 !== 0) return;
    const p = worldToScreen(state, point.x, point.y);
    if (p.y < LAYOUT.sheet.y - 10 || p.y > LAYOUT.sheet.y + LAYOUT.sheet.h + 10) return;
    ctx.beginPath(); ctx.arc(p.x, p.y, i % 6 === 0 ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,62,130,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1.5; ctx.stroke();
  });
  const rest = state.preview[state.preview.length - 1];
  const rp = worldToScreen(state, rest.x, rest.y);
  ctx.strokeStyle = '#0f5aa8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(rp.x, rp.y, STONE_RADIUS * LAYOUT.scale, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rp.x - 8, rp.y); ctx.lineTo(rp.x + 8, rp.y);
  ctx.moveTo(rp.x, rp.y - 8); ctx.lineTo(rp.x, rp.y + 8);
  ctx.stroke();
  ctx.restore();
}

function drawHammerIcon(ctx, x, y, colour) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6);
  ctx.fillStyle = '#a9743a'; ctx.fillRect(-2.5, -2, 5, 20);
  ctx.beginPath(); ctx.roundRect(-11, -12, 22, 11, 3);
  ctx.fillStyle = colour; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}

function STONES_PER_END_LABEL(state, team) {
  return `stone ${Math.min(8, state.stonesThrown[team] + 1)} of 8`;
}

export function drawScoreboard(ctx, state) {
  const r = LAYOUT.leftPanel;
  panel(ctx, r);
  text(ctx, 'HAMMER', r.x + r.w / 2, r.y + 34, 30, GOLD, 'center', 900);
  text(ctx, '& HOUSE', r.x + r.w / 2, r.y + 64, 30, INK, 'center', 900);
  text(ctx, 'AURORA CURLING CLUB', r.x + r.w / 2, r.y + 90, 13, DIM, 'center', 800);

  // End + hammer strip: always on screen, as the brief demands.
  ctx.beginPath(); ctx.roundRect(r.x + 16, r.y + 108, r.w - 32, 54, 12);
  ctx.fillStyle = '#123a6e'; ctx.fill();
  text(ctx, `END ${Math.min(state.end, state.endsTotal)} / ${state.endsTotal}`,
    r.x + 30, r.y + 135, 24, INK, 'left', 900);
  drawHammerIcon(ctx, r.x + r.w - 88, r.y + 135, TEAMS[state.hammer].handle);
  text(ctx, TEAMS[state.hammer].name, r.x + r.w - 70, r.y + 135, 19,
    TEAMS[state.hammer].handle, 'left', 900);
  text(ctx, 'HAMMER', r.x + r.w - 70, r.y + 154, 10.5, DIM, 'left', 800);

  // Team score rows.
  TEAMS.forEach((team, i) => {
    const y = r.y + 196 + i * 86;
    ctx.beginPath(); ctx.roundRect(r.x + 16, y, r.w - 32, 74, 12);
    ctx.fillStyle = state.turnTeam === i && state.phase !== 'menu' ? '#1d447c' : '#0e2a52';
    ctx.fill();
    ctx.strokeStyle = team.handle; ctx.lineWidth = state.turnTeam === i ? 3 : 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(r.x + 42, y + 30, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#5d7085'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(r.x + 33, y + 26, 18, 8, 4);
    ctx.fillStyle = team.handle; ctx.fill();
    text(ctx, team.name, r.x + 64, y + 24, 22, INK, 'left', 900);
    text(ctx, team.club, r.x + 64, y + 48, 13, DIM, 'left', 700);
    text(ctx, String(state.score[i]), r.x + r.w - 34, y + 37, 46, team.handle, 'right', 900);
    // Stones remaining this end.
    const thrown = state.stonesThrown[i];
    for (let s = 0; s < 8; s++) {
      ctx.beginPath();
      ctx.arc(r.x + 34 + s * 17, y + 64, 6, 0, Math.PI * 2);
      ctx.fillStyle = s < thrown ? 'rgba(120,145,180,0.35)' : team.handle;
      ctx.fill();
    }
  });

  // End-by-end card.
  const cardY = r.y + 382;
  text(ctx, 'SCORE BY END', r.x + 20, cardY, 14, DIM, 'left', 800);
  const cols = state.endsTotal;
  const cellW = (r.w - 70) / Math.max(cols, 1);
  for (let e = 0; e < cols; e++) {
    const x = r.x + 52 + e * cellW + cellW / 2;
    text(ctx, String(e + 1), x, cardY + 24, 13, e + 1 === state.end ? GOLD : DIM, 'center', 800);
    TEAMS.forEach((team, i) => {
      const value = state.endScores[e] ? state.endScores[e][i] : null;
      text(ctx, value === null || value === undefined ? '·' : String(value),
        x, cardY + 48 + i * 24, 16, team.handle, 'center', 800);
    });
  }
  TEAMS.forEach((team, i) => {
    text(ctx, team.short, r.x + 20, cardY + 48 + i * 24, 13, team.handle, 'left', 900);
  });

  // Who is counting right now.
  const house = scoreHouse(state.stones);
  const countY = cardY + 118;
  ctx.beginPath(); ctx.roundRect(r.x + 16, countY, r.w - 32, 58, 12);
  ctx.fillStyle = '#0e2a52'; ctx.fill();
  if (house.team >= 0) {
    text(ctx, `${TEAMS[house.team].name} COUNTING ${house.points}`,
      r.x + r.w / 2, countY + 20, 19, TEAMS[house.team].handle, 'center', 900);
    const best = house.counting[0];
    text(ctx, `shot stone ${(best.dist * 100).toFixed(0)} cm from button`,
      r.x + r.w / 2, countY + 42, 13.5, DIM, 'center', 700);
  } else {
    text(ctx, 'HOUSE IS OPEN', r.x + r.w / 2, countY + 20, 19, INK, 'center', 900);
    text(ctx, 'no stone counting yet', r.x + r.w / 2, countY + 42, 13.5, DIM, 'center', 700);
  }

  const nextY = countY + 74;
  ctx.beginPath(); ctx.roundRect(r.x + 16, nextY, r.w - 32, 52, 12);
  ctx.fillStyle = '#0e2a52'; ctx.fill();
  const nextTeam = state.phase === 'menu' ? null : state.turnTeam;
  text(ctx, nextTeam === null ? 'MATCH SETUP' : `NEXT STONE: ${TEAMS[nextTeam].name}`,
    r.x + r.w / 2, nextY + 17, 15.5, nextTeam === null ? DIM : TEAMS[nextTeam].handle, 'center', 900);
  text(ctx, nextTeam === null ? '2, 4 or 8 ends · three rival skips'
    : `${STONES_PER_END_LABEL(state, nextTeam)} · hammer throws last`,
    r.x + r.w / 2, nextY + 38, 12.5, DIM, 'center', 600);
  const message = state.message || '';
  text(ctx, message, r.x + r.w / 2, r.y + r.h - 40, message.length > 27 ? 14 : 16.5, GOLD, 'center', 800);
  text(ctx, state.subMessage || '', r.x + r.w / 2, r.y + r.h - 17, 13, DIM, 'center', 600);
}

function drawMinimap(ctx, state, x, y, w, h) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = '#dceefb'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  // The whole sheet, hack to house, drawn to true proportions in the
  // middle; annotations either side name what the judge is looking at.
  const sheetW = 118, sheetX = x + w / 2 - sheetW / 2;
  const mapX = (worldX) => sheetX + sheetW / 2 + (worldX / (SHEET.halfWidth * 2)) * sheetW;
  const mapY = (worldY) => y + h - 14 - ((worldY - SHEET.hackY) / (3.4 - SHEET.hackY)) * (h - 28);
  ctx.fillStyle = '#f2faff';
  ctx.fillRect(sheetX, y + 8, sheetW, h - 16);
  ctx.strokeStyle = '#2a6db3'; ctx.lineWidth = 2;
  ctx.strokeRect(sheetX, y + 8, sheetW, h - 16);
  const rings = [[1.83, '#1668b4'], [1.22, '#fff'], [0.61, '#e8435f'], [0.2, '#fff']];
  for (const [radius, colour] of rings) {
    ctx.beginPath();
    ctx.ellipse(mapX(0), mapY(0), radius / (SHEET.halfWidth * 2) * sheetW,
      radius / (3.4 - SHEET.hackY) * (h - 28), 0, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,90,160,0.55)'; ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(mapX(0), y + 10); ctx.lineTo(mapX(0), y + h - 10); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#e8435f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(sheetX, mapY(SHEET.hogLineY)); ctx.lineTo(sheetX + sheetW, mapY(SHEET.hogLineY)); ctx.stroke();
  for (const stone of state.stones) {
    if (stone.out) continue;
    ctx.beginPath(); ctx.arc(mapX(stone.x), mapY(stone.y), 5.5, 0, Math.PI * 2);
    ctx.fillStyle = TEAMS[stone.team].handle; ctx.fill();
    ctx.strokeStyle = '#22364f'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // Camera window marker.
  const camTop = Math.max(y + 8, mapY(state.cameraY + 3.4)), camBottom = mapY(state.cameraY - 3.4);
  ctx.strokeStyle = 'rgba(15,90,168,0.85)'; ctx.lineWidth = 2;
  ctx.strokeRect(sheetX - 4, camTop, sheetW + 8, camBottom - camTop);
  // Annotations.
  const labelX = sheetX + sheetW + 16;
  text(ctx, 'HOUSE', labelX, mapY(0), 13, '#1668b4', 'left', 900);
  text(ctx, 'button + rings', labelX, mapY(0) + 17, 11.5, '#41618c', 'left', 600);
  text(ctx, 'HOG LINE', labelX, mapY(SHEET.hogLineY), 13, '#e8435f', 'left', 900);
  text(ctx, 'cross it or out', labelX, mapY(SHEET.hogLineY) + 17, 11.5, '#41618c', 'left', 600);
  text(ctx, 'HACK', labelX, y + h - 32, 13, '#41618c', 'left', 900);
  text(ctx, 'delivery end', labelX, y + h - 15, 11.5, '#41618c', 'left', 600);
  const leftX = sheetX - 16;
  text(ctx, 'GUARDS', leftX, mapY(-3.1), 13, '#0a7a72', 'right', 900);
  text(ctx, 'teal zone', leftX, mapY(-3.1) + 17, 11.5, '#41618c', 'right', 600);
  text(ctx, 'CAMERA', leftX, camTop + 12, 13, '#0f5aa8', 'right', 900);
  text(ctx, 'main view', leftX, camTop + 29, 11.5, '#41618c', 'right', 600);
}

function drawMeter(ctx, x, y, w, label, value01, colour, valueText) {
  text(ctx, label, x, y, 14, DIM, 'left', 800);
  text(ctx, valueText, x + w, y, 15, INK, 'right', 900);
  ctx.beginPath(); ctx.roundRect(x, y + 12, w, 16, 8);
  ctx.fillStyle = '#0e2a52'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 2, y + 14, Math.max(8, (w - 4) * value01), 12, 6);
  ctx.fillStyle = colour; ctx.fill();
}

export function drawControlPanel(ctx, state, ui) {
  const r = LAYOUT.rightPanel;
  panel(ctx, r);
  const x = r.x + 22, w = r.w - 44;
  text(ctx, 'FULL SHEET', x, r.y + 28, 14, DIM, 'left', 800);
  text(ctx, `${DIFFICULTIES[state.difficulty].label} RIVAL`, r.x + r.w - 22, r.y + 28, 14, GOLD, 'right', 800);
  drawMinimap(ctx, state, x, r.y + 44, w, 196);

  const planY = r.y + 256;
  const myTurn = state.phase === 'aim';
  const aiTurn = state.phase === 'aiAim';
  text(ctx, myTurn ? 'YOUR CALL — AIM, SET WEIGHT, DELIVER'
    : aiTurn ? `RIVAL CALLS ${(state.aiPlan?.kind || 'draw').toUpperCase()}`
    : state.phase === 'sliding' ? (state.sweeping ? 'SWEEPING — LINE HOLDING!' : 'STONE RUNNING…')
    : 'SHOT PLAN', x, planY, 19, myTurn ? GOLD : INK, 'left', 900);
  const blurb = myTurn ? SHOT_PRESETS[state.aim.preset].blurb
    : aiTurn ? (state.aiPlan?.why || '') : state.shotNote || '';
  text(ctx, blurb, x, planY + 24, 14.5, DIM, 'left', 600);

  // Shot-call preset buttons.
  const kinds = Object.keys(SHOT_PRESETS);
  kinds.forEach((kind, i) => {
    drawButton(ctx, ui, `preset:${kind}`, x + i * ((w + 8) / 4), planY + 40,
      (w - 24) / 4, 42, SHOT_PRESETS[kind].label,
      { active: state.aim.preset === kind && myTurn, size: 15 });
  });

  const shownPower = aiTurn && state.aiPlan ? state.aiPlan.power : state.aim.power;
  const shownSpin = aiTurn && state.aiPlan ? state.aiPlan.spin : state.aim.spin;
  drawMeter(ctx, x, planY + 108, w, 'WEIGHT (POWER)', shownPower / 100,
    shownPower > 65 ? '#ff5d7a' : '#2fd4c4', `${Math.round(shownPower)}`);
  // Curl meter: centre is straight, ends are full turn.
  text(ctx, 'TURN (CURL)', x, planY + 156, 14, DIM, 'left', 800);
  text(ctx, shownSpin === 0 ? 'STRAIGHT' : shownSpin > 0 ? `IN-TURN ${Math.round(shownSpin * 100)}` : `OUT-TURN ${Math.round(-shownSpin * 100)}`,
    x + w, planY + 156, 15, INK, 'right', 900);
  ctx.beginPath(); ctx.roundRect(x, planY + 168, w, 16, 8);
  ctx.fillStyle = '#0e2a52'; ctx.fill();
  ctx.fillStyle = '#41618c'; ctx.fillRect(x + w / 2 - 1, planY + 168, 2, 16);
  const curlX = x + w / 2 + shownSpin * (w / 2 - 12);
  ctx.beginPath(); ctx.arc(curlX, planY + 176, 10, 0, Math.PI * 2);
  ctx.fillStyle = GOLD; ctx.fill();
  ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, '◀ curls left', x, planY + 198, 12.5, DIM, 'left', 600);
  text(ctx, 'curls right ▶', x + w, planY + 198, 12.5, DIM, 'right', 600);

  if (state.phase === 'sliding' && state.active && state.active.team === 0) {
    drawButton(ctx, ui, 'sweep', x, planY + 218, w, 54,
      state.sweeping ? 'SWEEP! SWEEP! SWEEP!' : 'HOLD TO SWEEP  (or hold SPACE)',
      { active: state.sweeping, size: 19 });
  } else {
    drawButton(ctx, ui, 'deliver', x, planY + 218, w, 54,
      myTurn ? 'DELIVER STONE  (SPACE)' : aiTurn ? 'RIVAL IS DELIVERING…' : state.phase === 'menu' ? 'SET UP YOUR MATCH' : 'STONE SETTLING…',
      { active: myTurn, size: 19 });
  }

  const readY = planY + 284;
  ctx.beginPath(); ctx.roundRect(x, readY, w, 62, 12);
  ctx.fillStyle = '#0e2a52'; ctx.fill();
  const houseNow = scoreHouse(state.stones);
  const inHouseCount = state.stones.filter((stone) => inHouse(stone)).length;
  text(ctx, 'HOUSE READ', x + 16, readY + 18, 13, DIM, 'left', 800);
  text(ctx, houseNow.team >= 0
    ? `${TEAMS[houseNow.team].name} lie ${houseNow.points} · ${inHouseCount} stones in house`
    : `${inHouseCount} stones in house · nobody counting`,
    x + 16, readY + 42, 16, INK, 'left', 800);
  const utilY = readY + 72;
  drawButton(ctx, ui, 'help', x, utilY, (w - 16) / 3, 40, 'HELP (H)', { size: 14.5 });
  drawButton(ctx, ui, 'sound', x + (w + 8) / 3, utilY, (w - 16) / 3, 40,
    state.muted ? 'SOUND OFF' : 'SOUND ON', { size: 14.5 });
  drawButton(ctx, ui, 'pause', x + 2 * (w + 8) / 3, utilY, (w - 16) / 3, 40,
    state.paused ? 'RESUME' : 'PAUSE (P)', { size: 14.5 });

  text(ctx, 'Mouse aim · ↑↓ weight · Q/E turn · 1–4 call · hold SPACE to sweep',
    x + w / 2, r.y + r.h - 13, 12.5, DIM, 'center', 700);
  
}

function drawBanner(ctx, state) {
  if (!state.banner) return;
  const r = LAYOUT.sheet;
  const w = Math.min(430, 90 + state.banner.length * 17);
  const x = LAYOUT.centreX - w / 2, y = r.y + 26;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  ctx.beginPath(); ctx.roundRect(x, y, w, 52, 14);
  ctx.fillStyle = 'rgba(8,24,52,0.93)'; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
  text(ctx, state.banner, LAYOUT.centreX, y + 27, 24, GOLD, 'center', 900);
}

function drawMenuOverlay(ctx, state, ui) {
  const r = LAYOUT.sheet;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 18); ctx.clip();
  ctx.fillStyle = 'rgba(6,18,40,0.58)'; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
  const cx = LAYOUT.centreX;
  text(ctx, 'HAMMER', cx, 128, 54, GOLD, 'center', 900);
  text(ctx, '& HOUSE', cx, 182, 54, INK, 'center', 900);
  text(ctx, 'Eight stones an end. Last stone wins ends.', cx, 226, 17, DIM, 'center', 700);
  text(ctx, 'Draw, guard, freeze, take out — and sweep!', cx, 250, 17, DIM, 'center', 700);

  text(ctx, 'MATCH LENGTH', cx, 296, 14, DIM, 'center', 800);
  [2, 4, 8].forEach((ends, i) => {
    drawButton(ctx, ui, `ends:${ends}`, cx - 168 + i * 116, 312, 104, 44, `${ends} ENDS`,
      { active: state.endsTotal === ends, size: 16 });
  });
  text(ctx, 'RIVAL SKIP', cx, 388, 14, DIM, 'center', 800);
  Object.keys(DIFFICULTIES).forEach((key, i) => {
    drawButton(ctx, ui, `difficulty:${key}`, cx - 198 + i * 136, 404, 124, 44,
      DIFFICULTIES[key].label, { active: state.difficulty === key, size: 15 });
  });
  text(ctx, DIFFICULTIES[state.difficulty].blurb, cx, 466, 14.5, DIM, 'center', 600);
  drawButton(ctx, ui, 'start', cx - 150, 492, 300, 60, '▶  START MATCH', { active: true, size: 23 });
  text(ctx, 'You hold the hammer in end 1. Loser of an end', cx, 582, 14.5, DIM, 'center', 600);
  text(ctx, 'takes it next; a blank end keeps it where it is.', cx, 604, 14.5, DIM, 'center', 600);
}

function drawHelpOverlay(ctx, state, ui) {
  const x = 330, y = 70, w = 620, h = 580;
  panel(ctx, { x, y, w, h }, 'rgba(8,22,48,0.97)');
  text(ctx, 'HOW TO PLAY', x + w / 2, y + 42, 30, GOLD, 'center', 900);
  const rows = [
    ['AIM', 'Move the mouse over the sheet, or ← →. The dotted line is the true path.'],
    ['WEIGHT', '↑ ↓ or mouse wheel. Draw ≈ 41, guard ≈ 29, takeout ≈ 78.'],
    ['TURN', 'Q / E sets in-turn or out-turn. The stone curls late, near the house.'],
    ['CALLS', '1 Draw · 2 Guard · 3 Freeze · 4 Takeout set a starting plan.'],
    ['DELIVER', 'SPACE or the DELIVER button. You throw, then the rival answers.'],
    ['SWEEP', 'Hold SPACE / mouse while your stone runs: it travels farther and'],
    ['', 'holds its line. A / D favour a side to steer it a touch.'],
    ['HAMMER', 'Last stone of the end. Lose an end, gain the hammer. Blank: it stays.'],
    ['SCORING', 'Closest stone counts; every stone nearer than their best is a point.'],
    ['GUARDS', 'First four stones: a guard in the teal zone cannot be removed.'],
    ['KEYS', 'F fast-forward · P pause · M sound · R new match · H close help'],
  ];
  rows.forEach(([key, value], i) => {
    text(ctx, key, x + 34, y + 96 + i * 38, 15.5, GOLD, 'left', 900);
    text(ctx, value, x + 140, y + 96 + i * 38, 15.5, INK, 'left', 600);
  });
  drawButton(ctx, ui, 'closeHelp', x + w / 2 - 90, y + h - 66, 180, 46, 'BACK TO ICE', { active: true });
}

function drawEndOverlay(ctx, state, ui) {
  const cx = LAYOUT.centreX;
  const r = LAYOUT.sheet;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 18); ctx.clip();
  ctx.fillStyle = 'rgba(6,18,40,0.66)'; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
  if (state.phase === 'matchEnd') {
    const won = state.score[0] > state.score[1];
    text(ctx, won ? '🏆 YOU WIN THE MATCH' : 'RIVAL TAKES THE MATCH', cx, 250, 34, GOLD, 'center', 900);
    text(ctx, `${state.score[0]} — ${state.score[1]}`, cx, 312, 64, INK, 'center', 900);
    text(ctx, won ? 'The hammer was yours when it mattered.' : 'Shake hands. Run it back?',
      cx, 362, 17, DIM, 'center', 700);
    drawButton(ctx, ui, 'start', cx - 150, 404, 300, 58, 'PLAY AGAIN', { active: true, size: 21 });
    drawButton(ctx, ui, 'menu', cx - 150, 476, 300, 48, 'MATCH SETUP', { size: 17 });
  } else if (state.phase === 'endScore') {
    text(ctx, state.banner || '', cx, 300, 32, GOLD, 'center', 900);
    text(ctx, `Score  YOU ${state.score[0]} — ${state.score[1]} RIVAL`, cx, 352, 24, INK, 'center', 800);
    text(ctx, `${TEAMS[state.hammer].name} take the hammer next end`, cx, 392, 17, DIM, 'center', 700);
  }
}

export function drawGame(ctx, state, ui) {
  ui.buttons = [];
  drawBackdrop(ctx, ui.time);
  drawSheetIce(ctx, state);
  drawBrushTrail(ctx, state, state.lastTrail, 0.55);
  drawBrushTrail(ctx, state, state.trail, 1);
  if (state.phase === 'aim' || state.phase === 'aiAim') drawTrajectory(ctx, state);

  const house = scoreHouse(state.stones);
  const countingIds = new Set(house.counting.slice(0, house.points).map((e) => e.stone.id));
  const shotId = house.counting.length ? house.counting[0].stone.id : null;
  const sorted = [...state.stones].sort((a, b) => b.y - a.y);
  for (const stone of sorted) {
    drawStone(ctx, state, stone, {
      counting: countingIds.has(stone.id), shot: stone.id === shotId, time: ui.time,
    });
  }
  drawSweepers(ctx, state, ui.time);

  // Aim target marker at the tee line.
  if (state.phase === 'aim') {
    const targetX = Math.tan(state.aim.angle) * (0 - SHEET.releaseY);
    const p = worldToScreen(state, targetX, 0);
    ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 13, p.y); ctx.lineTo(p.x + 13, p.y);
    ctx.moveTo(p.x, p.y - 13); ctx.lineTo(p.x, p.y + 13);
    ctx.stroke();
  }

  drawScoreboard(ctx, state);
  drawControlPanel(ctx, state, ui);
  if (state.phase !== 'endScore') drawBanner(ctx, state);
  if (state.phase === 'menu') drawMenuOverlay(ctx, state, ui);
  if (state.phase === 'endScore' || state.phase === 'matchEnd') drawEndOverlay(ctx, state, ui);
  if (state.help) drawHelpOverlay(ctx, state, ui);
  if (state.paused && state.phase !== 'menu') {
    text(ctx, 'PAUSED — P to resume', LAYOUT.centreX, 360, 30, GOLD, 'center', 900);
  }
}
