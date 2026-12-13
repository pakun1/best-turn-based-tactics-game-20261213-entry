// render.js — all canvas drawing: terrain tiles with readable detail,
// translucent move/attack overlays that never hide the board, chunky
// unit figures whose silhouettes differ by class, HP bars, floating
// damage numbers, projectiles, and screen shake on heavy hits.

"use strict";

// Deterministic per-tile hash so grass and trees never swim between frames.
function tileHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 974634211) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function tileCenterX(tileX) { return tileX * TILE_SIZE + TILE_SIZE / 2; }
function tileCenterY(tileY) { return tileY * TILE_SIZE + TILE_SIZE / 2; }

function drawBoard(ctx, state, now) {
  renderFrozenClock = !!state.frozenEffects;
  const width = BOARD_WIDTH * TILE_SIZE;
  const height = BOARD_HEIGHT * TILE_SIZE;
  ctx.save();
  if (now < state.shakeUntil && !state.frozenEffects) {
    const mag = state.shakeMagnitude || 5;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }
  ctx.fillStyle = "#3d7a3a";
  ctx.fillRect(-10, -10, width + 20, height + 20);
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) drawTerrainTile(ctx, state, x, y, now);
  }
  drawRangeOverlays(ctx, state, now);
  drawGridLines(ctx);
  // Corpses first, then living units sorted by row so overlaps read well.
  for (const unit of state.units) if (!unit.alive) drawCorpseMarker(ctx, unit);
  const sorted = livingUnits(state).slice().sort((a, b) => a.drawY - b.drawY);
  for (const unit of sorted) drawUnit(ctx, state, unit, now);
  drawTargetRings(ctx, state, now);
  drawCursor(ctx, state, now);
  drawProjectiles(ctx, state, now);
  drawEffectRings(ctx, state, now);
  drawFloatingTexts(ctx, state, now);
  ctx.restore();
  drawOverlayLegend(ctx, state);
}

function drawTerrainTile(ctx, state, x, y, now) {
  const px = x * TILE_SIZE;
  const py = y * TILE_SIZE;
  const key = state.grid[y][x];
  const checker = (x + y) % 2 === 0;
  if (key === "river" || key === "bridge") {
    ctx.fillStyle = checker ? "#2b7fc4" : "#2573b4";
    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
    drawRiverWaves(ctx, px, py, x, y, now);
    if (key === "bridge") drawBridgePlanks(ctx, px, py);
    return;
  }
  const baseColors = {
    plain: checker ? "#69a84f" : "#5f9c46",
    forest: checker ? "#3e7d3a" : "#377035",
    hill: checker ? "#c2a05e" : "#b89454",
    village: checker ? "#8fae56" : "#84a34e",
    rock: checker ? "#8a9199" : "#7d8590",
  };
  ctx.fillStyle = baseColors[key];
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
  if (key === "plain" || key === "village") drawGrassTufts(ctx, px, py, x, y);
  if (key === "forest") drawForestTrees(ctx, px, py, x, y);
  if (key === "hill") drawHillContours(ctx, px, py);
  if (key === "village") drawVillageHouse(ctx, px, py);
  if (key === "rock") drawRockCluster(ctx, px, py, x, y);
}

function drawGrassTufts(ctx, px, py, x, y) {
  ctx.strokeStyle = "rgba(30,80,30,.55)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const gx = px + 10 + tileHash(x, y, i) * 50;
    const gy = py + 14 + tileHash(x, y, i + 9) * 44;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 3, gy - 7);
    ctx.moveTo(gx + 4, gy);
    ctx.lineTo(gx + 6, gy - 8);
    ctx.stroke();
  }
}

function drawForestTrees(ctx, px, py, x, y) {
  const spots = [[20, 24], [48, 18], [34, 46]];
  for (let i = 0; i < spots.length; i++) {
    const tx = px + spots[i][0] + (tileHash(x, y, i + 20) - 0.5) * 8;
    const ty = py + spots[i][1];
    ctx.fillStyle = "#5d4037";
    ctx.fillRect(tx - 3, ty + 8, 6, 10);
    ctx.fillStyle = i === 1 ? "#1e5631" : "#256b3a";
    ctx.beginPath();
    ctx.moveTo(tx, ty - 18);
    ctx.lineTo(tx - 14, ty + 10);
    ctx.lineTo(tx + 14, ty + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(120,220,140,.5)";
    ctx.beginPath();
    ctx.moveTo(tx, ty - 18);
    ctx.lineTo(tx - 7, ty - 2);
    ctx.lineTo(tx + 2, ty - 2);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHillContours(ctx, px, py) {
  ctx.strokeStyle = "rgba(120,85,30,.65)";
  ctx.lineWidth = 2.5;
  for (const r of [26, 17, 9]) {
    ctx.beginPath();
    ctx.ellipse(px + 35, py + 42, r, r * 0.55, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#8a6420";
  ctx.beginPath();
  ctx.moveTo(px + 35, py + 12);
  ctx.lineTo(px + 27, py + 26);
  ctx.lineTo(px + 43, py + 26);
  ctx.closePath();
  ctx.fill();
}

function drawVillageHouse(ctx, px, py) {
  ctx.fillStyle = "#f0dcab";
  ctx.fillRect(px + 16, py + 30, 38, 26);
  ctx.strokeStyle = "#8a6420";
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 16, py + 30, 38, 26);
  ctx.fillStyle = "#a8432a";
  ctx.beginPath();
  ctx.moveTo(px + 10, py + 32);
  ctx.lineTo(px + 35, py + 12);
  ctx.lineTo(px + 60, py + 32);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#5d4037";
  ctx.fillRect(px + 30, py + 40, 10, 16);
  ctx.fillStyle = "#ffd970";
  ctx.fillRect(px + 20, py + 36, 7, 7);
  ctx.fillRect(px + 44, py + 36, 7, 7);
}

function drawRiverWaves(ctx, px, py, x, y, now) {
  const drift = state0Frozen(now) ? 0 : (now / 90) % 18;
  ctx.strokeStyle = "rgba(200,235,255,.75)";
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const wy = py + 14 + i * 20 + tileHash(x, y, i + 40) * 6;
    const wx = px + ((tileHash(x, y, i + 50) * 30 + drift) % 44);
    ctx.beginPath();
    ctx.arc(wx + 6, wy, 6, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx + 18, wy, 6, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
}

let renderFrozenClock = false;
function state0Frozen() { return renderFrozenClock; }

function drawBridgePlanks(ctx, px, py) {
  ctx.fillStyle = "#9c6b30";
  ctx.fillRect(px + 2, py + 8, TILE_SIZE - 4, TILE_SIZE - 16);
  ctx.strokeStyle = "#6d4c22";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(px + 4 + i * 15.5, py + 8);
    ctx.lineTo(px + 4 + i * 15.5, py + TILE_SIZE - 8);
    ctx.stroke();
  }
  ctx.fillStyle = "#6d4c22";
  ctx.fillRect(px, py + 4, TILE_SIZE, 6);
  ctx.fillRect(px, py + TILE_SIZE - 10, TILE_SIZE, 6);
}

function drawRockCluster(ctx, px, py, x, y) {
  ctx.fillStyle = "#6e767f";
  ctx.strokeStyle = "#4c535b";
  ctx.lineWidth = 2;
  const peaks = [[22, 50, 30], [46, 54, 40], [34, 58, 22]];
  for (let i = 0; i < peaks.length; i++) {
    const [cx, base, h] = peaks[i];
    const jitter = (tileHash(x, y, i + 60) - 0.5) * 6;
    ctx.beginPath();
    ctx.moveTo(px + cx - 16, py + base);
    ctx.lineTo(px + cx + jitter, py + base - h);
    ctx.lineTo(px + cx + 16, py + base);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawGridLines(ctx) {
  ctx.strokeStyle = "rgba(20,40,20,.28)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= BOARD_WIDTH; x++) {
    ctx.beginPath();
    ctx.moveTo(x * TILE_SIZE + 0.5, 0);
    ctx.lineTo(x * TILE_SIZE + 0.5, BOARD_HEIGHT * TILE_SIZE);
    ctx.stroke();
  }
  for (let y = 0; y <= BOARD_HEIGHT; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * TILE_SIZE + 0.5);
    ctx.lineTo(BOARD_WIDTH * TILE_SIZE, y * TILE_SIZE + 0.5);
    ctx.stroke();
  }
}

// Blue movement tiles and red attack tiles, both translucent with a
// bright rim so the terrain and units underneath stay readable.
function drawRangeOverlays(ctx, state, now) {
  if (state.movement) {
    for (const entry of state.movement.values()) {
      if (state.selected && entry.x === state.selected.x && entry.y === state.selected.y) continue;
      ctx.fillStyle = state.mode === "action" ? "rgba(60,150,255,.37)" : "rgba(60,150,255,.44)";
      ctx.fillRect(entry.x * TILE_SIZE + 1, entry.y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.strokeStyle = "rgba(160,210,255,.9)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(entry.x * TILE_SIZE + 1.5, entry.y * TILE_SIZE + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
    }
  }
  if (state.attackTiles) {
    const healMode = state.selected && state.selected.def.heals;
    for (const tile of state.attackTiles) {
      ctx.fillStyle = healMode ? "rgba(60,220,120,.30)" : "rgba(255,64,40,.34)";
      ctx.fillRect(tile.x * TILE_SIZE + 3, tile.y * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
      ctx.strokeStyle = healMode ? "rgba(140,255,180,.95)" : "rgba(255,150,130,.95)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tile.x * TILE_SIZE + 3.5, tile.y * TILE_SIZE + 3.5, TILE_SIZE - 7, TILE_SIZE - 7);
    }
  }
  if (state.hoverTile && state.phase === "player") {
    ctx.strokeStyle = "rgba(255,255,255,.95)";
    ctx.lineWidth = 3;
    ctx.strokeRect(state.hoverTile.x * TILE_SIZE + 2, state.hoverTile.y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  }
}

function drawOverlayLegend(ctx, state) {
  if (!state.movement && !state.attackTiles) return;
  const healMode = state.selected && state.selected.def.heals;
  const legendWidth = healMode ? 252 : 268;
  const legendX = BOARD_WIDTH * TILE_SIZE - legendWidth - 8;
  ctx.save();
  ctx.fillStyle = "rgba(8,30,33,.82)";
  ctx.beginPath();
  ctx.roundRect(legendX, BOARD_HEIGHT * TILE_SIZE - 36, legendWidth, 28, 8);
  ctx.fill();
  ctx.fillStyle = "rgba(60,150,255,.85)";
  ctx.fillRect(legendX + 8, BOARD_HEIGHT * TILE_SIZE - 29, 16, 14);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px 'Trebuchet MS', sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("= move", legendX + 28, BOARD_HEIGHT * TILE_SIZE - 21);
  ctx.fillStyle = healMode ? "rgba(60,220,120,.85)" : "rgba(255,64,40,.85)";
  ctx.fillRect(legendX + 88, BOARD_HEIGHT * TILE_SIZE - 29, 16, 14);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(healMode ? "= heal range" : "= attack range", legendX + 108, BOARD_HEIGHT * TILE_SIZE - 21);
  ctx.restore();
}

function drawCorpseMarker(ctx, unit) {
  const cx = tileCenterX(unit.x);
  const cy = tileCenterY(unit.y);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = "#333333";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 16, 20, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#dddddd";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 2);
  ctx.lineTo(cx + 9, cy + 14);
  ctx.moveTo(cx + 9, cy - 2);
  ctx.lineTo(cx - 9, cy + 14);
  ctx.stroke();
  ctx.restore();
}

// One chunky figure per class. Team ring at the feet (blue heroes, red
// enemies), robe colour by class, and a weapon silhouette you can tell
// apart at thumbnail size.
function drawUnit(ctx, state, unit, now) {
  const cx = tileCenterX(unit.drawX);
  const bob = state.frozenEffects ? 0 : Math.sin(now / 380 + unit.id * 1.7) * 1.6;
  const cy = tileCenterY(unit.drawY) + bob;
  const s = unit.def.scale;
  const dir = unit.team === "player" ? 1 : -1;
  const done = unit.acted && state.phase !== "enemy" || (unit.acted && unit.team === "enemy" && state.phase === "enemy");

  ctx.save();
  if (done) ctx.filter = "grayscale(75%) brightness(.72)";
  if (now < unit.flashUntil && !state.frozenEffects) ctx.filter = "brightness(2.1) saturate(.4)";

  // Team ring and shadow.
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 24 * s, 23 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = unit.team === "player" ? "#3d9bff" : "#ff5147";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 23 * s, 24 * s, 9 * s, 0, 0, Math.PI * 2);
  ctx.stroke();

  drawUnitBody(ctx, unit, cx, cy, s, dir);
  drawUnitGear(ctx, unit, cx, cy, s, dir, now);
  ctx.restore();

  drawUnitHpBar(ctx, unit, cx, cy, s);
  if (state.selected === unit) drawSelectionBrackets(ctx, unit, now);
}

function drawUnitBody(ctx, unit, cx, cy, s, dir) {
  const robe = unit.def.robe;
  const trim = unit.def.trim;
  // Robe / tunic: a wide trapezoid so the figure fills its tile.
  ctx.fillStyle = robe;
  ctx.strokeStyle = "rgba(0,0,0,.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 17 * s, cy + 24 * s);
  ctx.lineTo(cx - 11 * s, cy - 8 * s);
  ctx.lineTo(cx + 11 * s, cy - 8 * s);
  ctx.lineTo(cx + 17 * s, cy + 24 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Belt and chest trim.
  ctx.fillStyle = trim;
  ctx.fillRect(cx - 13 * s, cy + 8 * s, 26 * s, 5 * s);
  ctx.beginPath();
  ctx.moveTo(cx - 11 * s, cy - 8 * s);
  ctx.lineTo(cx, cy + 4 * s);
  ctx.lineTo(cx + 11 * s, cy - 8 * s);
  ctx.lineTo(cx + 6 * s, cy - 8 * s);
  ctx.lineTo(cx, cy - 1 * s);
  ctx.lineTo(cx - 6 * s, cy - 8 * s);
  ctx.closePath();
  ctx.fill();
  // Arms.
  ctx.strokeStyle = robe;
  ctx.lineWidth = 8 * s;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 10 * s, cy - 4 * s);
  ctx.lineTo(cx - 18 * s, cy + 10 * s);
  ctx.moveTo(cx + 10 * s, cy - 4 * s);
  ctx.lineTo(cx + 18 * s, cy + 8 * s);
  ctx.stroke();
  // Head.
  ctx.fillStyle = "#e8b58a";
  ctx.strokeStyle = "rgba(0,0,0,.4)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy - 17 * s, 10.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Eyes looking toward the enemy side.
  ctx.fillStyle = "#26221e";
  ctx.beginPath();
  ctx.arc(cx + dir * 3.5 * s, cy - 17 * s, 1.6 * s, 0, Math.PI * 2);
  ctx.arc(cx + dir * 8 * s, cy - 17 * s, 1.6 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawUnitGear(ctx, unit, cx, cy, s, dir, now) {
  const trim = unit.def.trim;
  ctx.lineCap = "round";
  switch (unit.classId) {
    case "spearman": {
      // Tall spear and a round shield.
      ctx.strokeStyle = "#8a6420";
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 19 * s, cy + 22 * s);
      ctx.lineTo(cx + dir * 19 * s, cy - 34 * s);
      ctx.stroke();
      ctx.fillStyle = "#cfd8dc";
      ctx.beginPath();
      ctx.moveTo(cx + dir * 19 * s, cy - 46 * s);
      ctx.lineTo(cx + dir * 13 * s, cy - 32 * s);
      ctx.lineTo(cx + dir * 25 * s, cy - 32 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#2f6fd0";
      ctx.strokeStyle = "#ffd970";
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.arc(cx - dir * 17 * s, cy + 6 * s, 12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffd970";
      ctx.beginPath();
      ctx.arc(cx - dir * 17 * s, cy + 6 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      drawHeadBand(ctx, cx, cy, s, "#2f6fd0");
      break;
    }
    case "archer": {
      // Big bow arc and a quiver.
      ctx.strokeStyle = "#6d4c22";
      ctx.lineWidth = 4.5 * s;
      ctx.beginPath();
      ctx.arc(cx + dir * 8 * s, cy - 6 * s, 24 * s, dir > 0 ? -1.15 : Math.PI - 1.15 + 2.3, dir > 0 ? 1.15 : Math.PI + 1.15, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 1.5;
      const bowTopX = cx + dir * (8 + 24 * Math.cos(1.15)) * s;
      const bowTopY = cy - 6 * s - 24 * Math.sin(1.15) * s;
      const bowBotY = cy - 6 * s + 24 * Math.sin(1.15) * s;
      ctx.beginPath();
      ctx.moveTo(bowTopX, bowTopY);
      ctx.lineTo(bowTopX, bowBotY);
      ctx.stroke();
      ctx.fillStyle = "#5d4037";
      ctx.save();
      ctx.translate(cx - dir * 14 * s, cy - 2 * s);
      ctx.rotate(dir * 0.5);
      ctx.fillRect(-4 * s, -14 * s, 8 * s, 22 * s);
      ctx.restore();
      drawHeadBand(ctx, cx, cy, s, "#2e9e57");
      break;
    }
    case "mage":
    case "hexer": {
      // Pointed hat and a staff with a glowing orb.
      ctx.fillStyle = unit.classId === "mage" ? "#6c3483" : "#2e1a3a";
      ctx.beginPath();
      ctx.moveTo(cx - 14 * s, cy - 24 * s);
      ctx.lineTo(cx + 3 * s, cy - 52 * s);
      ctx.lineTo(cx + 14 * s, cy - 24 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - 16 * s, cy - 26 * s, 32 * s, 5 * s);
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 19 * s, cy + 22 * s);
      ctx.lineTo(cx + dir * 19 * s, cy - 30 * s);
      ctx.stroke();
      const orbColor = unit.classId === "mage" ? "#ff8c2e" : "#58d977";
      const glow = ctx.createRadialGradient(cx + dir * 19 * s, cy - 36 * s, 1, cx + dir * 19 * s, cy - 36 * s, 15 * s);
      glow.addColorStop(0, orbColor);
      glow.addColorStop(1, "rgba(255,140,46,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx + dir * 19 * s, cy - 36 * s, 15 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = orbColor;
      ctx.beginPath();
      ctx.arc(cx + dir * 19 * s, cy - 36 * s, 6.5 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "healer":
    case "shaman": {
      // Staff topped with a cross / leaf charm, white or green hood.
      ctx.strokeStyle = "#6d4c22";
      ctx.lineWidth = 4 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 18 * s, cy + 22 * s);
      ctx.lineTo(cx + dir * 18 * s, cy - 34 * s);
      ctx.stroke();
      ctx.strokeStyle = unit.classId === "healer" ? "#2e9e57" : "#a9dfbf";
      ctx.lineWidth = 5 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 18 * s, cy - 46 * s);
      ctx.lineTo(cx + dir * 18 * s, cy - 28 * s);
      ctx.moveTo(cx + dir * 18 * s - 7 * s, cy - 40 * s);
      ctx.lineTo(cx + dir * 18 * s + 7 * s, cy - 40 * s);
      ctx.stroke();
      ctx.fillStyle = unit.classId === "healer" ? "#ffffff" : "#145a32";
      ctx.beginPath();
      ctx.arc(cx, cy - 20 * s, 12 * s, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(cx + 12 * s, cy - 12 * s);
      ctx.lineTo(cx - 12 * s, cy - 12 * s);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "raider": {
      // Axe held high, red bandana.
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 4.5 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 16 * s, cy + 14 * s);
      ctx.lineTo(cx + dir * 24 * s, cy - 26 * s);
      ctx.stroke();
      ctx.fillStyle = "#cfd8dc";
      ctx.beginPath();
      ctx.moveTo(cx + dir * 24 * s, cy - 30 * s);
      ctx.quadraticCurveTo(cx + dir * 40 * s, cy - 22 * s, cx + dir * 34 * s, cy - 6 * s);
      ctx.quadraticCurveTo(cx + dir * 26 * s, cy - 14 * s, cx + dir * 22 * s, cy - 14 * s);
      ctx.closePath();
      ctx.fill();
      drawHeadBand(ctx, cx, cy, s, "#c0392b");
      break;
    }
    case "slinger": {
      // Sling whirling overhead with a stone.
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 14 * s, cy - 8 * s);
      ctx.quadraticCurveTo(cx + dir * 30 * s, cy - 34 * s, cx + dir * 12 * s, cy - 40 * s);
      ctx.stroke();
      ctx.fillStyle = "#616a6b";
      ctx.beginPath();
      ctx.arc(cx + dir * 12 * s, cy - 41 * s, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ca6f1e";
      ctx.beginPath();
      ctx.arc(cx - dir * 16 * s, cy + 12 * s, 8 * s, 0, Math.PI * 2);
      ctx.fill();
      drawHeadBand(ctx, cx, cy, s, "#ca6f1e");
      break;
    }
    case "brute": {
      // Huge shoulders and a spiked club.
      ctx.fillStyle = "#7b241c";
      ctx.beginPath();
      ctx.ellipse(cx - 16 * s, cy - 8 * s, 11 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 16 * s, cy - 8 * s, 11 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 7 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 18 * s, cy + 12 * s);
      ctx.lineTo(cx + dir * 28 * s, cy - 24 * s);
      ctx.stroke();
      ctx.fillStyle = "#8a6420";
      ctx.beginPath();
      ctx.arc(cx + dir * 29 * s, cy - 28 * s, 10 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#cfd8dc";
      for (const [ox, oy] of [[-8, -6], [6, -9], [10, 4], [-4, 8]]) {
        ctx.beginPath();
        ctx.arc(cx + dir * 29 * s + ox * s, cy - 28 * s + oy * s, 2.4 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      drawHeadBand(ctx, cx, cy, s, "#641e16");
      break;
    }
    case "boss": {
      // Horned crown, cape, and a flaming blade.
      ctx.fillStyle = "#2b0f0c";
      ctx.beginPath();
      ctx.moveTo(cx - dir * 12 * s, cy - 10 * s);
      ctx.lineTo(cx - dir * 30 * s, cy + 26 * s);
      ctx.lineTo(cx - dir * 6 * s, cy + 26 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#cfd8dc";
      ctx.lineWidth = 5 * s;
      ctx.beginPath();
      ctx.moveTo(cx + dir * 18 * s, cy + 10 * s);
      ctx.lineTo(cx + dir * 30 * s, cy - 34 * s);
      ctx.stroke();
      const flame = ctx.createRadialGradient(cx + dir * 30 * s, cy - 38 * s, 1, cx + dir * 30 * s, cy - 38 * s, 18 * s);
      flame.addColorStop(0, "rgba(255,180,60,.95)");
      flame.addColorStop(1, "rgba(255,80,20,0)");
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.arc(cx + dir * 30 * s, cy - 38 * s, 18 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f39c12";
      ctx.fillRect(cx - 11 * s, cy - 31 * s, 22 * s, 7 * s);
      for (const ox of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.moveTo(cx + (ox - 4) * s, cy - 31 * s);
        ctx.lineTo(cx + ox * s, cy - 42 * s);
        ctx.lineTo(cx + (ox + 4) * s, cy - 31 * s);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "#f3ead2";
      ctx.lineWidth = 4.5 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 11 * s, cy - 28 * s);
      ctx.quadraticCurveTo(cx - 22 * s, cy - 34 * s, cx - 20 * s, cy - 46 * s);
      ctx.moveTo(cx + 11 * s, cy - 28 * s);
      ctx.quadraticCurveTo(cx + 22 * s, cy - 34 * s, cx + 20 * s, cy - 46 * s);
      ctx.stroke();
      break;
    }
    default:
      drawHeadBand(ctx, cx, cy, s, trim);
  }
}

function drawHeadBand(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - 19 * s, 10.5 * s, Math.PI * 1.02, Math.PI * 1.98);
  ctx.lineTo(cx + 10.5 * s, cy - 19 * s);
  ctx.lineTo(cx - 10.5 * s, cy - 19 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(cx - 10.5 * s, cy - 23 * s, 21 * s, 4.5 * s);
}

function drawUnitHpBar(ctx, unit, cx, cy, s) {
  const w = 48;
  const x = cx - w / 2;
  const y = cy - 56 * s;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.72)";
  ctx.beginPath();
  ctx.roundRect(x - 1, y - 1, w + 2, 10, 4);
  ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? "#58d977" : frac > 0.25 ? "#ffb347" : "#ff5147";
  if (frac > 0) {
    ctx.beginPath();
    ctx.roundRect(x, y, w * frac, 8, 3);
    ctx.fill();
  }
  ctx.font = "bold 11px 'Trebuchet MS', sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0,0,0,.8)";
  const label = unit.name + " " + unit.hp;
  ctx.strokeText(label, cx, cy + 38 * s);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, cx, cy + 38 * s);
  ctx.restore();
}

function drawSelectionBrackets(ctx, unit, now) {
  const cx = tileCenterX(unit.drawX);
  const cy = tileCenterY(unit.drawY);
  const pulse = 30 + Math.sin(now / 220) * 2.5;
  ctx.save();
  ctx.strokeStyle = "#ffd970";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * pulse, cy + sy * pulse - sy * 13);
    ctx.lineTo(cx + sx * pulse, cy + sy * pulse);
    ctx.lineTo(cx + sx * pulse - sx * 13, cy + sy * pulse);
    ctx.stroke();
  }
  ctx.restore();
}

// Red rings on enemies you can hit right now, dashed rings on enemies
// you could reach after moving, green rings on allies you can heal.
function drawTargetRings(ctx, state, now) {
  const pulse = 1 + Math.sin(now / 200) * 0.06;
  for (const unit of livingUnits(state)) {
    let color = null;
    let dashed = false;
    if (state.targetIds && state.targetIds.has(unit.id)) {
      color = state.selected && state.selected.def.heals ? "#58d977" : "#ff3b30";
    } else if (state.threatenedIds && state.threatenedIds.has(unit.id)) {
      color = "#ff8a5e";
      dashed = true;
    }
    if (!color) continue;
    const cx = tileCenterX(unit.drawX);
    const cy = tileCenterY(unit.drawY);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    if (dashed) ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.ellipse(cx, cy + 23 * unit.def.scale, 27 * pulse, 11 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crosshair ticks above the head.
    ctx.lineWidth = 3.5;
    const hy = cy - 70 * unit.def.scale;
    ctx.beginPath();
    ctx.moveTo(cx - 9, hy);
    ctx.lineTo(cx - 3, hy);
    ctx.moveTo(cx + 3, hy);
    ctx.lineTo(cx + 9, hy);
    ctx.moveTo(cx, hy - 9);
    ctx.lineTo(cx, hy - 3);
    ctx.moveTo(cx, hy + 3);
    ctx.lineTo(cx, hy + 9);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCursor(ctx, state, now) {
  if (!state.cursorVisible || state.phase !== "player") return;
  const { x, y } = state.cursor;
  ctx.save();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 6]);
  ctx.lineDashOffset = state.frozenEffects ? 0 : -now / 40;
  ctx.strokeRect(x * TILE_SIZE + 3, y * TILE_SIZE + 3, TILE_SIZE - 6, TILE_SIZE - 6);
  ctx.restore();
}

function effectAge(state, effect, now) {
  // The rAF timestamp can predate an effect spawned mid-frame; clamp.
  return state.frozenEffects ? (effect.frozenAge || 0) : Math.max(0, now - effect.born);
}

function drawProjectiles(ctx, state, now) {
  for (const p of state.projectiles) {
    const t = Math.min(1, effectAge(state, p, now) / p.duration);
    const x = p.fromX + (p.toX - p.fromX) * t;
    const y = p.fromY + (p.toY - p.fromY) * t - Math.sin(t * Math.PI) * 26;
    ctx.save();
    if (p.kind === "arrow" || p.kind === "stone") {
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 3.5;
      const angle = Math.atan2(p.toY - p.fromY, p.toX - p.fromX);
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(angle) * 15, y - Math.sin(angle) * 15);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = "#cfd8dc";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 20);
      glow.addColorStop(0, p.kind === "hexfire" ? "#a9ffb8" : "#ffe29a");
      glow.addColorStop(0.45, p.kind === "hexfire" ? "#2ecc71" : "#ff8c2e");
      glow.addColorStop(1, "rgba(255,80,20,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawEffectRings(ctx, state, now) {
  for (const ring of state.rings) {
    const t = Math.min(1, effectAge(state, ring, now) / ring.duration);
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.9;
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 5 * (1 - t) + 1;
    ctx.beginPath();
    ctx.ellipse(ring.x, ring.y, ring.maxRadius * t, ring.maxRadius * t * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawFloatingTexts(ctx, state, now) {
  ctx.save();
  ctx.textAlign = "center";
  for (const floater of state.floaters) {
    const age = effectAge(state, floater, now);
    const t = Math.min(1, age / floater.duration);
    const rise = state.frozenEffects ? 0 : t * 44;
    ctx.globalAlpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
    ctx.font = "900 " + floater.size + "px 'Trebuchet MS', sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(0,0,0,.85)";
    ctx.strokeText(floater.text, floater.x, floater.y - rise);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x, floater.y - rise);
  }
  ctx.restore();
}
