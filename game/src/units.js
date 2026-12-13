// units.js — the unit classes: four heroes, six enemy kinds, one boss.
// Every class has a distinct silhouette (spear and shield, bow, pointed
// hat, healer's staff, axe, sling, hood, brute shoulders, horned crown)
// and a job that combines with the others: hold, snipe, burn, mend.

"use strict";

// rangeMin/rangeMax are Manhattan distances. splash > 0 means the attack
// also burns every unit next to the target tile. heals means the unit
// restores allies instead of attacking and never counterattacks.
const UNIT_CLASSES = {
  spearman: {
    label: "Spearman", team: "player", face: "🛡️",
    maxHp: 32, atk: 11, def: 5, move: 4, speed: 6, rangeMin: 1, rangeMax: 1,
    splash: 0, heals: false, counterBonus: 3, scale: 1,
    robe: "#2f6fd0", trim: "#ffd970",
    ability: "Spear Wall: counterattacks deal +3 damage. Hold the bridge and let them come.",
  },
  archer: {
    label: "Archer", team: "player", face: "🏹",
    maxHp: 23, atk: 11, def: 2, move: 5, speed: 9, rangeMin: 2, rangeMax: 3,
    splash: 0, heals: false, counterBonus: 0, scale: 1,
    robe: "#2e9e57", trim: "#f3ead2",
    ability: "Longbow: range 2-3, but cannot hit an adjacent enemy. A hill adds +1 range.",
  },
  mage: {
    label: "Fire Mage", team: "player", face: "🔥",
    maxHp: 22, atk: 12, def: 2, move: 4, speed: 7, rangeMin: 1, rangeMax: 2,
    splash: 5, heals: false, counterBonus: 0, scale: 1,
    robe: "#8e44ad", trim: "#ffb347",
    ability: "Ember Burst: range 1-2, and fire splashes 5 damage onto every unit beside the target.",
  },
  healer: {
    label: "Healer", team: "player", face: "✚",
    maxHp: 25, atk: 10, def: 3, move: 5, speed: 8, rangeMin: 1, rangeMax: 2,
    splash: 0, heals: true, counterBonus: 0, scale: 1,
    robe: "#f3ead2", trim: "#2e9e57",
    ability: "Mend: heals an ally for 10 HP at range 1-2 instead of attacking. Never counterattacks.",
  },
  raider: {
    label: "Raider", team: "enemy", face: "🪓",
    maxHp: 24, atk: 10, def: 3, move: 4, speed: 6, rangeMin: 1, rangeMax: 1,
    splash: 0, heals: false, counterBonus: 0, scale: 1,
    robe: "#b03a2e", trim: "#2b2b2b",
    ability: "Axe work at range 1. Rushes the nearest hero.",
  },
  slinger: {
    label: "Slinger", team: "enemy", face: "🎯",
    maxHp: 20, atk: 9, def: 2, move: 5, speed: 9, rangeMin: 2, rangeMax: 3,
    splash: 0, heals: false, counterBonus: 0, scale: 1,
    robe: "#ca6f1e", trim: "#5d4037",
    ability: "Sling stones at range 2-3. Fragile up close.",
  },
  hexer: {
    label: "Hexer", team: "enemy", face: "🕯️",
    maxHp: 21, atk: 11, def: 2, move: 4, speed: 7, rangeMin: 1, rangeMax: 2,
    splash: 4, heals: false, counterBonus: 0, scale: 1,
    robe: "#4a235a", trim: "#58d977",
    ability: "Hexfire at range 1-2 splashes 4 damage to neighbours. Do not bunch up.",
  },
  brute: {
    label: "Brute Captain", team: "enemy", face: "💪",
    maxHp: 40, atk: 13, def: 5, move: 3, speed: 4, rangeMin: 1, rangeMax: 1,
    splash: 0, heals: false, counterBonus: 0, scale: 1.22,
    robe: "#7b241c", trim: "#f39c12",
    ability: "A mountain of a man: 40 HP and a club that hits for 13.",
  },
  shaman: {
    label: "Shaman", team: "enemy", face: "🌿",
    maxHp: 22, atk: 9, def: 3, move: 4, speed: 8, rangeMin: 1, rangeMax: 2,
    splash: 0, heals: true, counterBonus: 0, scale: 1,
    robe: "#145a32", trim: "#f3ead2",
    ability: "Mends wounded allies for 9 HP. Kill him first or the fight drags.",
  },
  boss: {
    label: "Ash Warlord", team: "enemy", face: "👑",
    maxHp: 52, atk: 15, def: 6, move: 4, speed: 5, rangeMin: 1, rangeMax: 2,
    splash: 4, heals: false, counterBonus: 0, scale: 1.38,
    robe: "#641e16", trim: "#ffb347",
    ability: "Kala, the Ash Warlord: 52 HP, a flaming blade at range 1-2, and splash fire.",
  },
};

const HERO_NAMES = {
  spearman: "Arka",
  archer: "Laras",
  mage: "Bara",
  healer: "Maya",
};

const ENEMY_NAMES = {
  raider: ["Raka", "Darma", "Jaka", "Wira"],
  slinger: ["Sinta", "Rani", "Tito"],
  hexer: ["Nyi Roro"],
  brute: ["Guntur"],
  shaman: ["Mbah Suro"],
  boss: ["Kala"],
};

let nextUnitId = 1;

function createUnit(classId, x, y, nameIndex) {
  const def = UNIT_CLASSES[classId];
  const names = def.team === "player" ? null : ENEMY_NAMES[classId];
  const name = def.team === "player"
    ? HERO_NAMES[classId]
    : names[Math.min(nameIndex || 0, names.length - 1)];
  return {
    id: nextUnitId++,
    classId,
    name,
    team: def.team,
    x, y,
    drawX: x, drawY: y,       // fractional tile position while animating
    hp: def.maxHp,
    maxHp: def.maxHp,
    acted: false,             // already used this phase
    moved: false,             // already moved this activation
    alive: true,
    flashUntil: 0,            // hit-flash deadline (ms clock)
    deathFade: 0,             // 0 alive .. 1 fully faded corpse marker
    def,
  };
}

function unitDisplayName(unit) {
  return unit.name + " the " + unit.def.label;
}

function rangeText(unit) {
  return unit.def.rangeMin === unit.def.rangeMax
    ? String(unit.def.rangeMin)
    : unit.def.rangeMin + "-" + unit.def.rangeMax;
}
