// maps.js — terrain definitions and the three hand-made stages.
// Each stage is a 12x9 grid written as text rows, plus the two forces.
// Terrain is the tactics: forest hides you, the river funnels you onto
// one bridge, hills extend a bow, and a village patches wounds.

"use strict";

const BOARD_WIDTH = 12;
const BOARD_HEIGHT = 9;
const TILE_SIZE = 70;

// moveCost Infinity = impassable. evadeBonus lowers the attacker's hit
// chance against a unit standing there. atkBonus / rangeBonus reward the
// unit standing there. healPerTurn is paid at the start of the owner's turn.
const TERRAIN_TYPES = {
  plain:   { name: "Plain",   moveCost: 1,        evadeBonus: 0,  atkBonus: 0, rangeBonus: 0, healPerTurn: 0,
             note: "Open ground. No bonus, no cover." },
  forest:  { name: "Forest",  moveCost: 2,        evadeBonus: 20, atkBonus: 0, rangeBonus: 0, healPerTurn: 0,
             note: "Forest cover: attackers suffer -20% hit. Move cost 2." },
  hill:    { name: "Hill",    moveCost: 2,        evadeBonus: 0,  atkBonus: 2, rangeBonus: 1, healPerTurn: 0,
             note: "High ground: +2 ATK and +1 attack range. Move cost 2." },
  village: { name: "Village", moveCost: 1,        evadeBonus: 10, atkBonus: 0, rangeBonus: 0, healPerTurn: 4,
             note: "Friendly village: heals 4 HP at turn start, -10% to be hit." },
  bridge:  { name: "Bridge",  moveCost: 1,        evadeBonus: 0,  atkBonus: 0, rangeBonus: 0, healPerTurn: 0,
             note: "The only way across the river. A chokepoint worth holding." },
  river:   { name: "River",   moveCost: Infinity, evadeBonus: 0,  atkBonus: 0, rangeBonus: 0, healPerTurn: 0,
             note: "Fast water. Impassable — use the bridge." },
  rock:    { name: "Rock",    moveCost: Infinity, evadeBonus: 0,  atkBonus: 0, rangeBonus: 0, healPerTurn: 0,
             note: "Bare rock. Impassable." },
};

const TERRAIN_GLYPHS = {
  ".": "plain",
  "F": "forest",
  "H": "hill",
  "V": "village",
  "=": "bridge",
  "~": "river",
  "^": "rock",
};

// The hero squad is the same four in every stage; only their start tiles
// change. Enemy forces grow: raiders, then a captain, then the Ash Warlord.
const STAGES = [
  {
    number: 1,
    name: "Stage 1 — The River Mouth",
    shortName: "The River Mouth",
    objective: "Defeat all enemies",
    intro: "River pirates have seized the bridge at Muara. Cross the water, "
      + "use the forest for cover, and drive every raider off the map.",
    seed: 1101,
    rows: [
      "..F...~.F...",
      ".F..H.~...F.",
      "....F.~.F...",
      ".V....=..F.F",
      "..F...~..H..",
      "....F.~.....",
      ".H....~.F.V.",
      "...F..~...F.",
      "..F...~..F..",
    ],
    heroes: [
      { classId: "spearman", x: 2, y: 4 },
      { classId: "archer",   x: 1, y: 3 },
      { classId: "mage",     x: 1, y: 5 },
      { classId: "healer",   x: 0, y: 4 },
    ],
    enemies: [
      { classId: "raider",  x: 8, y: 3 },
      { classId: "raider",  x: 9, y: 5 },
      { classId: "slinger", x: 10, y: 2 },
      { classId: "raider",  x: 10, y: 6 },
      { classId: "slinger", x: 9, y: 7 },
    ],
  },
  {
    number: 2,
    name: "Stage 2 — The Mist Forest",
    shortName: "The Mist Forest",
    objective: "Defeat all enemies",
    intro: "A pirate captain and his hexer hold the mist forest. Trees break "
      + "every shot — fight from the hills, and do not bunch up for fire.",
    seed: 2202,
    rows: [
      ".F.F..H.F.F.",
      "F...F...F..F",
      "..F...V...F.",
      ".H.F.F.F.H..",
      "F...F...F..F",
      "..F..^..F...",
      ".F.F...F.FH.",
      "F...F.V...F.",
      ".H.F.F...F..",
    ],
    heroes: [
      { classId: "spearman", x: 1, y: 4 },
      { classId: "archer",   x: 0, y: 3 },
      { classId: "mage",     x: 0, y: 5 },
      { classId: "healer",   x: 1, y: 6 },
    ],
    enemies: [
      { classId: "raider",  x: 8, y: 2 },
      { classId: "slinger", x: 10, y: 1 },
      { classId: "hexer",   x: 9, y: 4 },
      { classId: "brute",   x: 8, y: 5 },
      { classId: "raider",  x: 10, y: 6 },
      { classId: "shaman",  x: 11, y: 4 },
      { classId: "slinger", x: 9, y: 7 },
    ],
  },
  {
    number: 3,
    name: "Stage 3 — The Ash Fort",
    shortName: "The Ash Fort",
    objective: "Defeat Kala, the Ash Warlord",
    intro: "Kala the Ash Warlord waits beyond the river with his whole crew. "
      + "Take the bridge, heal at the village, and bring the big man down.",
    seed: 3303,
    rows: [
      "..F..~..^F..",
      ".H...~.F....",
      "....F~...H.F",
      ".V...=..F...",
      "..F..~....V.",
      "....H~.F....",
      ".F...=...F..",
      "...F.~.H....",
      "..F..~..F.^.",
    ],
    heroes: [
      { classId: "spearman", x: 2, y: 4 },
      { classId: "archer",   x: 1, y: 3 },
      { classId: "mage",     x: 1, y: 5 },
      { classId: "healer",   x: 0, y: 4 },
    ],
    enemies: [
      { classId: "raider",  x: 8, y: 3 },
      { classId: "slinger", x: 10, y: 2 },
      { classId: "hexer",   x: 9, y: 5 },
      { classId: "brute",   x: 8, y: 6 },
      { classId: "shaman",  x: 11, y: 5 },
      { classId: "raider",  x: 10, y: 7 },
      { classId: "boss",    x: 10, y: 4 },
    ],
  },
];

function stageByNumber(number) {
  return STAGES[Math.max(0, Math.min(STAGES.length - 1, number - 1))];
}

// Turn a stage's text rows into a grid of terrain keys: grid[y][x].
function buildTerrainGrid(stage) {
  return stage.rows.map((row) => row.split("").map((glyph) => TERRAIN_GLYPHS[glyph] || "plain"));
}
