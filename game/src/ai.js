// ai.js — the enemy brain. Each enemy weighs every tile it can reach
// against every hero it could hit from there: expected damage, a kill
// bonus, extra spite for healers and the wounded, splash value, minus
// the counterattack it would eat. Healers mend; everyone else advances
// toward the nearest hero when no shot is on.

"use strict";

function planEnemyAction(state, unit) {
  const movement = computeMovementRange(state, unit);
  if (unit.def.heals) return planHealerAction(state, unit, movement);
  return planAttackerAction(state, unit, movement);
}

function planAttackerAction(state, unit, movement) {
  const heroes = livingUnits(state, "player");
  let best = null;
  for (const entry of movement.values()) {
    const range = attackRangeFrom(state, unit, entry.x, entry.y);
    const terrain = terrainAt(state, entry.x, entry.y);
    for (const hero of heroes) {
      if (!distanceInRange(range, manhattan(entry.x, entry.y, hero.x, hero.y))) continue;
      const score = scoreAttackFrom(state, unit, entry, hero, terrain);
      if (!best || score > best.score) best = { entry, target: hero, score };
    }
  }
  if (best) return best;
  return { entry: advanceTowardHeroes(state, unit, movement, heroes), target: null };
}

function scoreAttackFrom(state, unit, entry, hero, terrain) {
  // Forecast as if the unit already stood on the candidate tile.
  const savedX = unit.x;
  const savedY = unit.y;
  unit.x = entry.x;
  unit.y = entry.y;
  const forecast = forecastAction(state, unit, hero);
  unit.x = savedX;
  unit.y = savedY;
  const strike = forecast.strike;
  let score = (strike.damage * strike.hitChance) / 10;
  if (strike.damage >= hero.hp) score += 30;                    // secure the kill
  if (hero.def.heals) score += 9;                               // kill the medic
  if (hero.def.splash > 0) score += 5;                          // then the mage
  score += (1 - hero.hp / hero.maxHp) * 8;                      // finish the wounded
  if (forecast.counter) {
    score -= (forecast.counter.damage * forecast.counter.hitChance) / 14;
    if (forecast.counter.damage >= unit.hp) score -= 22;        // do not suicide
  }
  if (unit.def.splash > 0) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const bystander = livingUnitAt(state, hero.x + dx, hero.y + dy);
      if (bystander && bystander.team === "player") score += 6;
      if (bystander && bystander.team === "enemy" && bystander !== unit) score -= 7;
    }
  }
  score += terrain.evadeBonus / 6 + terrain.atkBonus * 1.5;
  if (unit.classId === "boss") score += 4;                      // Kala presses hard
  return score;
}

function planHealerAction(state, unit, movement) {
  const wounded = livingUnits(state, "enemy")
    .filter((ally) => ally !== unit && ally.hp < ally.maxHp)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  let best = null;
  for (const entry of movement.values()) {
    const range = attackRangeFrom(state, unit, entry.x, entry.y);
    for (const ally of wounded) {
      if (!distanceInRange(range, manhattan(entry.x, entry.y, ally.x, ally.y))) continue;
      const healed = Math.min(unit.def.atk, ally.maxHp - ally.hp);
      const score = healed * 2 + (ally.classId === "boss" ? 16 : 0)
        + terrainAt(state, entry.x, entry.y).evadeBonus / 6;
      if (!best || score > best.score) best = { entry, target: ally, score };
    }
  }
  if (best) return best;
  // No one to mend: shadow the most wounded ally, else stay put in cover.
  const anchor = wounded[0] || livingUnits(state, "enemy").find((u) => u !== unit);
  if (!anchor) return { entry: movement.get(tileKey(unit.x, unit.y)), target: null };
  let bestTile = null;
  for (const entry of movement.values()) {
    const dist = manhattan(entry.x, entry.y, anchor.x, anchor.y);
    const score = -Math.abs(dist - 2) * 4 + terrainAt(state, entry.x, entry.y).evadeBonus / 5;
    if (!bestTile || score > bestTile.score) bestTile = { entry, score };
  }
  return { entry: bestTile.entry, target: null };
}

// No shot available: close the distance, preferring cover on the way.
// Ranged units stop at their preferred range instead of walking adjacent.
function advanceTowardHeroes(state, unit, movement, heroes) {
  let best = null;
  for (const entry of movement.values()) {
    const nearest = Math.min(...heroes.map((h) => manhattan(entry.x, entry.y, h.x, h.y)));
    const terrain = terrainAt(state, entry.x, entry.y);
    let score = -nearest * 10 + terrain.evadeBonus / 4 + terrain.atkBonus * 2;
    if (unit.def.rangeMin > 1 && nearest < unit.def.rangeMin) score -= 25;
    if (terrain.healPerTurn > 0 && unit.hp < unit.maxHp) score += 6;
    if (!best || score > best.score) best = { entry, score };
  }
  return best.entry;
}
