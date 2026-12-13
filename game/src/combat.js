// combat.js — damage forecasts (the preview popup) and resolving an
// attack or a heal: hit rolls, crits, splash fire, counterattacks, and
// a plain-language reason whenever a shot misses.

"use strict";

const BASE_HIT_CHANCE = 90;
const CRIT_CHANCE = 10;
const CRIT_MULTIPLIER = 1.5;

// What one strike would do, before any dice are rolled. The forecast is
// exactly what the preview popup shows, so the player plans with truth.
function strikeForecast(state, attacker, defender, isCounter) {
  const attackerTerrain = terrainAt(state, attacker.x, attacker.y);
  const defenderTerrain = terrainAt(state, defender.x, defender.y);
  const hillBonus = attackerTerrain.atkBonus;
  const counterBonus = isCounter ? attacker.def.counterBonus : 0;
  const damage = Math.max(1, attacker.def.atk + hillBonus + counterBonus - defender.def.def);
  const hitChance = Math.max(30, Math.min(100, BASE_HIT_CHANCE - defenderTerrain.evadeBonus));
  const notes = [];
  if (defenderTerrain.evadeBonus > 0) {
    notes.push(defenderTerrain.name + " cover: -" + defenderTerrain.evadeBonus + "% hit");
  }
  if (hillBonus > 0) notes.push("Hill: +" + hillBonus + " ATK");
  if (counterBonus > 0) notes.push("Spear Wall counter: +" + counterBonus + " damage");
  return { damage, hitChance, critChance: CRIT_CHANCE, notes };
}

// Full preview of attacker acting on target, including the counterattack
// the target would answer with (if it survives and can reach back).
function forecastAction(state, attacker, target) {
  if (attacker.def.heals) {
    const amount = Math.min(attacker.def.atk, target.maxHp - target.hp);
    return {
      kind: "heal",
      healAmount: amount,
      notes: ["Mend restores " + amount + " HP. No counterattack."],
      counter: null,
    };
  }
  const strike = strikeForecast(state, attacker, target, false);
  let counter = null;
  const survives = target.hp > strike.damage;
  if (!target.def.heals && survives) {
    const range = attackRangeFrom(state, target, target.x, target.y);
    if (distanceInRange(range, manhattan(target.x, target.y, attacker.x, attacker.y))) {
      counter = strikeForecast(state, target, attacker, true);
    }
  }
  const notes = strike.notes.slice();
  if (attacker.def.splash > 0) {
    notes.push("Splash: " + attacker.def.splash + " fire damage to units beside the target");
  }
  if (!counter && !target.def.heals && survives) {
    notes.push(target.name + " cannot counterattack from this range");
  }
  if (!survives) notes.push("Lethal if it hits — no counterattack");
  return { kind: "attack", strike, counter, notes };
}

function missReason(state, defender) {
  const terrain = terrainAt(state, defender.x, defender.y);
  if (terrain.evadeBonus > 0) return "Miss — " + terrain.name.toLowerCase() + " cover";
  return "Miss";
}

// Roll one strike. Returns an event record the animation layer plays back:
// { attacker, defender, hit, crit, damage, reason }.
function rollStrike(state, attacker, defender, isCounter) {
  const forecast = strikeForecast(state, attacker, defender, isCounter);
  const hit = state.rng.rollPercent(forecast.hitChance);
  if (!hit) {
    return { attacker, defender, hit: false, crit: false, damage: 0, reason: missReason(state, defender) };
  }
  const crit = state.rng.rollPercent(forecast.critChance);
  const damage = crit ? Math.round(forecast.damage * CRIT_MULTIPLIER) : forecast.damage;
  return { attacker, defender, hit: true, crit, damage, reason: crit ? "CRIT!" : "" };
}

function applyDamage(unit, damage) {
  unit.hp = Math.max(0, unit.hp - damage);
  if (unit.hp <= 0) unit.alive = false;
  return unit.alive;
}

// Resolve a whole action into a list of events for the animator:
// the main strike, splash burns, then the counterattack if it happens.
// HP changes are applied as each event is created; the animator only
// shows what already happened, in order.
function resolveAction(state, attacker, target) {
  const events = [];
  if (attacker.def.heals) {
    const amount = Math.min(attacker.def.atk, target.maxHp - target.hp);
    target.hp += amount;
    events.push({ kind: "heal", attacker, defender: target, hit: true, crit: false, damage: -amount, reason: "+" + amount + " HP" });
    return events;
  }
  const counterForecast = forecastAction(state, attacker, target).counter;
  const main = rollStrike(state, attacker, target, false);
  main.kind = "strike";
  if (main.hit) applyDamage(target, main.damage);
  events.push(main);

  if (main.hit && attacker.def.splash > 0) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const bystander = livingUnitAt(state, target.x + dx, target.y + dy);
      if (!bystander || bystander === attacker) continue;
      applyDamage(bystander, attacker.def.splash);
      events.push({
        kind: "splash", attacker, defender: bystander, hit: true, crit: false,
        damage: attacker.def.splash, reason: "Splash -" + attacker.def.splash,
      });
    }
  }

  if (target.alive && counterForecast) {
    const counter = rollStrike(state, target, attacker, true);
    counter.kind = "counter";
    if (counter.hit) applyDamage(attacker, counter.damage);
    events.push(counter);
  }
  return events;
}
