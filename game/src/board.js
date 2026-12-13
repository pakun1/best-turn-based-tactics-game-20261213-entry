// board.js — grid maths: terrain lookup, movement ranges with terrain
// costs (Dijkstra), attack ranges, and the paths units walk.

"use strict";

function tileKey(x, y) {
  return x + "," + y;
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < BOARD_WIDTH && y < BOARD_HEIGHT;
}

function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function terrainAt(state, x, y) {
  return TERRAIN_TYPES[state.grid[y][x]];
}

function terrainKeyAt(state, x, y) {
  return state.grid[y][x];
}

function livingUnitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

function livingUnits(state, team) {
  return state.units.filter((u) => u.alive && (!team || u.team === team));
}

// Effective attack range of a unit standing on a given tile: a hill
// stretches a ranged weapon by one tile.
function attackRangeFrom(state, unit, x, y) {
  const bonus = unit.def.rangeMax > 1 ? terrainAt(state, x, y).rangeBonus : 0;
  return { min: unit.def.rangeMin, max: unit.def.rangeMax + bonus };
}

function distanceInRange(range, distance) {
  return distance >= range.min && distance <= range.max;
}

// Dijkstra over terrain costs. Returns a Map of tileKey -> {x, y, cost, path}
// for every tile the unit can end its move on (its own tile included).
// Enemies block passage; allies can be passed through but not stopped on.
function computeMovementRange(state, unit) {
  const best = new Map();
  const startKey = tileKey(unit.x, unit.y);
  best.set(startKey, { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] });
  const frontier = [best.get(startKey)];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift();
    if (current.cost > best.get(tileKey(current.x, current.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!inBounds(nx, ny)) continue;
      const stepCost = terrainAt(state, nx, ny).moveCost;
      if (!isFinite(stepCost)) continue;
      const occupant = livingUnitAt(state, nx, ny);
      if (occupant && occupant.team !== unit.team) continue;
      const cost = current.cost + stepCost;
      if (cost > unit.def.move) continue;
      const key = tileKey(nx, ny);
      if (best.has(key) && best.get(key).cost <= cost) continue;
      const entry = { x: nx, y: ny, cost, path: current.path.concat([{ x: nx, y: ny }]) };
      best.set(key, entry);
      frontier.push(entry);
    }
  }
  // Tiles occupied by allies are walk-through only, never a resting place.
  for (const [key, entry] of Array.from(best.entries())) {
    const occupant = livingUnitAt(state, entry.x, entry.y);
    if (occupant && occupant !== unit) best.delete(key);
  }
  return best;
}

// Every tile the unit could attack (or heal) from where it stands.
function computeAttackTiles(state, unit, fromX, fromY) {
  const range = attackRangeFrom(state, unit, fromX, fromY);
  const tiles = [];
  for (let y = 0; y < BOARD_HEIGHT; y++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      if (distanceInRange(range, manhattan(fromX, fromY, x, y))) tiles.push({ x, y });
    }
  }
  return tiles;
}

// Units the given unit may target right now: enemies to attack, or
// wounded allies to heal.
function targetableUnits(state, unit) {
  const range = attackRangeFrom(state, unit, unit.x, unit.y);
  return livingUnits(state).filter((other) => {
    if (other === unit) return false;
    if (!distanceInRange(range, manhattan(unit.x, unit.y, other.x, other.y))) return false;
    if (unit.def.heals) return other.team === unit.team && other.hp < other.maxHp;
    return other.team !== unit.team;
  });
}

// Could this unit reach a tile from which it can target `target`?
// Used to ring threatened enemies before the move is committed.
function canThreatenAfterMove(state, unit, movement, target) {
  for (const entry of movement.values()) {
    const range = attackRangeFrom(state, unit, entry.x, entry.y);
    if (distanceInRange(range, manhattan(entry.x, entry.y, target.x, target.y))) return true;
  }
  return false;
}

// The cheapest tile to move to so that `target` is in range, preferring
// cover and high ground. Null when no such tile exists.
function bestFiringTile(state, unit, movement, target) {
  let best = null;
  for (const entry of movement.values()) {
    const range = attackRangeFrom(state, unit, entry.x, entry.y);
    if (!distanceInRange(range, manhattan(entry.x, entry.y, target.x, target.y))) continue;
    const terrain = terrainAt(state, entry.x, entry.y);
    const score = terrain.evadeBonus + terrain.atkBonus * 6 - entry.cost * 2;
    if (!best || score > best.score) best = { entry, score };
  }
  return best ? best.entry : null;
}
