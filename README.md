# Nusantara Tactics

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/pakun1/best-turn-based-tactics-game-20261213-entry/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/pakun1/best-turn-based-tactics-game-20261213-entry/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in plain HTML/CSS/JavaScript — no
libraries, no network, no build step. Open `game/index.html` in a desktop
browser (or serve `game/` with any static server) and play.

Four heroes of the archipelago — Arka the Spearman, Laras the Archer,
Bara the Fire Mage and Maya the Healer — fight river pirates across three
hand-made maps, ending with Kala, the Ash Warlord.

## How to play

- Click a hero: **blue tiles** are movement range, **red tiles** are
  attack range. Click a blue tile to move, then a red-ringed enemy to
  preview the attack — damage, hit chance, crit chance and the
  counterattack are all shown before you commit.
- Terrain decides fights: **forest** gives cover (−20% to be hit),
  **hills** grant +2 ATK and +1 range, **villages** heal 4 HP per turn,
  and the **river** is impassable except at the bridge.
- Classes combine: the Spearman counterattacks hard, the Archer shoots
  at range 2–3 but not point-blank, the Fire Mage splashes fire onto
  neighbours, and the Healer mends allies instead of attacking.
- The turn order strip shows both teams in acting order; the battle log
  explains every hit and miss ("Miss — forest cover").
- Keyboard: arrows/WASD + Enter, Tab cycles heroes, E ends the turn,
  Esc cancels/pauses, R restarts, M mutes. All sound is synthesized
  with WebAudio.
- Win a stage for a 1–3 star rating based on turns used and heroes
  still standing, then advance to the next map.

## Layout

- `game/index.html` + `game/style.css` — page and panels
- `game/src/` — `rng.js` (seeded dice), `maps.js` (terrain + stages),
  `units.js` (classes), `board.js` (ranges and paths), `combat.js`
  (forecasts and resolution), `ai.js` (enemy brain), `render.js`
  (canvas art), `ui.js` (DOM panels), `input.js`, `audio.js`,
  `main.js` (game flow and test hooks)
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`

Built for make.fun — https://make.fun/r/gcf6w5vx
