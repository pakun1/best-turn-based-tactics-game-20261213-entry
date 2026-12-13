// main.js — the game itself: state, stage flow (title, intro, player
// phase, enemy phase, victory, defeat), selection and movement,
// attack animation playback, keyboard/mouse handling, screenshot
// scenes, and the window.NusantaraTactics test hooks.

"use strict";

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");

const state = {
  stage: STAGES[0],
  stageNumber: 1,
  grid: buildTerrainGrid(STAGES[0]),
  units: [],
  turn: 1,
  phase: "title",            // title | intro | player | enemy | victory | defeat
  mode: "select",            // select | move | action | preview
  selected: null,
  movement: null,            // Map tileKey -> {x, y, cost, path}
  attackTiles: null,
  targetIds: new Set(),
  threatenedIds: new Set(),
  previewTarget: null,
  origin: null,              // where the selected unit started its move
  hoverTile: null,
  cursor: { x: 2, y: 4 },
  cursorVisible: false,
  currentActorId: null,
  busy: false,
  paused: false,
  rng: createSeededRng(STAGES[0].seed),
  floaters: [],
  projectiles: [],
  rings: [],
  shakeUntil: 0,
  shakeMagnitude: 0,
  frozenEffects: false,
};

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function refreshAll(cardUnit) {
  Ui.refreshTopBar(state);
  Ui.refreshTurnOrder(state);
  Ui.refreshUnitCard(state, cardUnit !== undefined ? cardUnit : state.selected);
  Ui.refreshButtons(state);
}

// ---------------------------------------------------------------- stages

function startStage(number, options) {
  const opts = options || {};
  const stage = stageByNumber(number);
  state.stage = stage;
  state.stageNumber = stage.number;
  state.grid = buildTerrainGrid(stage);
  state.turn = 1;
  state.rng = createSeededRng(stage.seed);
  state.selected = null;
  state.movement = null;
  state.attackTiles = null;
  state.targetIds = new Set();
  state.threatenedIds = new Set();
  state.previewTarget = null;
  state.currentActorId = null;
  state.busy = false;
  state.paused = false;
  state.floaters = [];
  state.projectiles = [];
  state.rings = [];
  state.mode = "select";
  nextUnitId = 1;
  const nameCounts = {};
  state.units = stage.heroes.map((h) => createUnit(h.classId, h.x, h.y, 0))
    .concat(stage.enemies.map((e) => {
      const idx = nameCounts[e.classId] || 0;
      nameCounts[e.classId] = idx + 1;
      return createUnit(e.classId, e.x, e.y, idx);
    }));
  Ui.clearLog();
  Ui.hidePreview();
  Ui.hidePhaseBanner();
  Ui.addLog(stage.name + " — " + stage.objective + ".", "sys");
  Ui.refreshTerrainCard(state, state.cursor.x, state.cursor.y);
  if (opts.skipIntro) {
    state.phase = "player";
    Ui.hideOverlay();
    Ui.setActionHint("Your phase. Click a hero — blue tiles are movement, red tiles are attack range.");
    refreshAll(null);
  } else {
    state.phase = "intro";
    showStageIntro();
    Ui.setActionHint("Read the objective, then start the battle.");
    refreshAll(null);
  }
}

function showStageIntro() {
  const stage = state.stage;
  const enemyCount = livingUnits(state, "enemy").length;
  Ui.showOverlay(
    '<div class="overlay-card"><h2>' + stage.name + "</h2>"
    + '<div class="tagline">Objective: ' + stage.objective + " · " + enemyCount + " enemies</div>"
    + "<p>" + stage.intro + "</p>"
    + '<div class="howto"><b>Your squad:</b> 🛡️ Arka (spear, counterattacks) · '
    + "🏹 Laras (bow, range 2-3) · 🔥 Bara (fire splash) · ✚ Maya (heals).<br>"
    + "<b>Terrain:</b> forest = cover, hill = +ATK/+range, village = healing, "
    + "river = bridge only.</div>"
    + '<div class="overlay-buttons"><button id="ov-start" type="button" class="primary">'
    + "⚔ Start battle</button></div></div>"
  );
  document.getElementById("ov-start").addEventListener("click", () => {
    SoundBank.unlock();
    SoundBank.confirm();
    beginPlayerPhase(true);
  });
}

function showTitle() {
  state.phase = "title";
  Ui.showOverlay(
    '<div class="overlay-card"><h1>NUSANTARA<br>TACTICS</h1>'
    + '<div class="tagline">Four heroes. Three maps. One very rude warlord.</div>'
    + '<div class="howto"><b>How to play:</b> click a hero, move on the '
    + "<b>blue</b> tiles, then strike a red-ringed enemy inside the <b>red</b> "
    + "range. The preview shows damage, hit chance and the counterattack "
    + "before you commit. Forest gives cover, hills extend your reach, "
    + "villages heal, and the river only opens at the bridge.</div>"
    + '<div class="stage-buttons">'
    + STAGES.map((s) => '<button type="button" data-stage="' + s.number + '">Stage '
      + s.number + "<small>" + s.shortName + "</small></button>").join("")
    + "</div>"
    + "<p>Keyboard: arrows + Enter, Tab cycles heroes, E ends the turn.</p></div>"
  );
  for (const button of document.querySelectorAll("[data-stage]")) {
    button.addEventListener("click", () => {
      SoundBank.unlock();
      SoundBank.confirm();
      startStage(Number(button.dataset.stage));
    });
  }
  Ui.setActionHint("Pick a stage to begin. Stage 1 teaches the river and the bridge.");
  refreshAll(null);
}

function beginPlayerPhase(firstTurn) {
  state.phase = "player";
  state.mode = "select";
  Ui.hideOverlay();
  applyVillageHealing("player");
  for (const unit of livingUnits(state, "player")) {
    unit.acted = false;
    unit.moved = false;
  }
  Ui.showPhaseBanner("YOUR PHASE", true, firstTurn ? 900 : 1100);
  SoundBank.turnStart();
  Ui.setActionHint("Turn " + state.turn + " — click a hero. Blue = move, red = attack range.");
  Ui.addLog("— Turn " + state.turn + ": your phase —", "sys");
  refreshAll(null);
}

function applyVillageHealing(team) {
  for (const unit of livingUnits(state, team)) {
    const terrain = terrainAt(state, unit.x, unit.y);
    if (terrain.healPerTurn > 0 && unit.hp < unit.maxHp) {
      const healed = Math.min(terrain.healPerTurn, unit.maxHp - unit.hp);
      unit.hp += healed;
      spawnFloater(unit, "+" + healed + " village", "#7dff9a", 20);
      Ui.addLog(unit.name + " rests in the village (+" + healed + " HP).", team === "player" ? "good" : "enemy");
    }
  }
}

// ------------------------------------------------------------- selection

function selectUnit(unit) {
  if (!unit || !unit.alive || unit.team !== "player" || unit.acted) return false;
  state.selected = unit;
  state.mode = "move";
  state.origin = { x: unit.x, y: unit.y };
  state.previewTarget = null;
  Ui.hidePreview();
  refreshSelectionOverlays();
  SoundBank.select();
  const verb = unit.def.heals ? "heal" : "attack";
  Ui.setActionHint(unit.name + " the " + unit.def.label + ": click a blue tile to move, "
    + "or a ringed " + (unit.def.heals ? "ally" : "enemy") + " to move and " + verb + ".");
  refreshAll(unit);
  return true;
}

function refreshSelectionOverlays() {
  const unit = state.selected;
  if (!unit) {
    state.movement = null;
    state.attackTiles = null;
    state.targetIds = new Set();
    state.threatenedIds = new Set();
    return;
  }
  if (state.mode === "move") {
    state.movement = computeMovementRange(state, unit);
  }
  state.attackTiles = computeAttackTiles(state, unit, unit.x, unit.y);
  state.targetIds = new Set(targetableUnits(state, unit).map((u) => u.id));
  state.threatenedIds = new Set();
  if (state.mode === "move" && state.movement) {
    for (const other of livingUnits(state)) {
      if (other === unit || state.targetIds.has(other.id)) continue;
      const wanted = unit.def.heals
        ? other.team === "player" && other.hp < other.maxHp
        : other.team === "enemy";
      if (wanted && canThreatenAfterMove(state, unit, state.movement, other)) {
        state.threatenedIds.add(other.id);
      }
    }
  }
}

function clearSelection() {
  state.selected = null;
  state.mode = "select";
  state.movement = null;
  state.attackTiles = null;
  state.targetIds = new Set();
  state.threatenedIds = new Set();
  state.previewTarget = null;
  Ui.hidePreview();
}

async function moveSelectedTo(entry) {
  const unit = state.selected;
  if (!unit || state.busy) return false;
  state.busy = true;
  Ui.hidePreview();
  await animateUnitPath(unit, entry.path);
  unit.x = entry.x;
  unit.y = entry.y;
  unit.drawX = entry.x;
  unit.drawY = entry.y;
  unit.moved = true;
  state.mode = "action";
  state.busy = false;
  refreshSelectionOverlays();
  const targets = targetableUnits(state, unit);
  if (targets.length > 0) {
    Ui.setActionHint(unit.def.heals
      ? "Click a green-ringed ally to heal, or press Wait."
      : "Click a red-ringed enemy to preview the attack, or press Wait.");
  } else {
    Ui.setActionHint("No target in range from here. Press Wait, or Undo move to reposition.");
  }
  Ui.refreshTerrainCard(state, unit.x, unit.y);
  refreshAll(unit);
  return true;
}

async function undoMove() {
  const unit = state.selected;
  if (!unit || !unit.moved || state.busy) return;
  state.busy = true;
  Ui.hidePreview();
  await animateUnitPath(unit, [{ x: unit.x, y: unit.y }, state.origin]);
  unit.x = state.origin.x;
  unit.y = state.origin.y;
  unit.drawX = unit.x;
  unit.drawY = unit.y;
  unit.moved = false;
  state.mode = "move";
  state.busy = false;
  SoundBank.cancel();
  refreshSelectionOverlays();
  Ui.setActionHint(unit.name + " steps back. Choose another blue tile.");
  refreshAll(unit);
}

function finishActivation(unit) {
  unit.acted = true;
  clearSelection();
  const ready = livingUnits(state, "player").filter((u) => !u.acted);
  if (ready.length === 0) {
    Ui.setActionHint("Every hero has acted. Press End Turn (E) and brace for the enemy phase.");
  } else {
    Ui.setActionHint(ready.map((u) => u.name).join(", ") + " still ready. Click a hero, or End Turn.");
  }
  refreshAll(null);
}

// ---------------------------------------------------------------- combat

function openPreview(target) {
  state.mode = "preview";
  state.previewTarget = target;
  Ui.showPreview(state, state.selected, target, true,
    () => confirmAction(target),
    () => {
      state.mode = "action";
      state.previewTarget = null;
      Ui.hidePreview();
      SoundBank.cancel();
      refreshAll(state.selected);
    });
  refreshAll(target);
}

async function confirmAction(target) {
  const attacker = state.selected;
  if (!attacker || state.busy) return false;
  state.busy = true;
  Ui.hidePreview();
  state.previewTarget = null;
  await playAction(attacker, target);
  state.busy = false;
  if (!checkBattleEnd()) finishActivation(attacker);
  return true;
}

// Resolve the dice, then play the events back as animation. HP is
// snapshotted and re-applied event by event so bars move on impact.
async function playAction(attacker, target) {
  const snapshot = new Map(state.units.map((u) => [u.id, { hp: u.hp, alive: u.alive }]));
  const events = resolveAction(state, attacker, target);
  for (const unit of state.units) {
    const saved = snapshot.get(unit.id);
    unit.hp = saved.hp;
    unit.alive = saved.alive;
  }
  for (const event of events) {
    await playCombatEvent(event);
  }
  refreshAll(state.selected);
}

async function playCombatEvent(event) {
  const { attacker, defender } = event;
  if (event.kind === "heal") {
    SoundBank.heal();
    spawnRing(defender, "#58d977", 46);
    defender.hp = Math.min(defender.maxHp, defender.hp - event.damage);
    spawnFloater(defender, event.reason, "#7dff9a", 26);
    Ui.addLog(attacker.name + " mends " + defender.name + " (" + event.reason + ").",
      attacker.team === "player" ? "good" : "enemy");
    await sleep(560);
    return;
  }
  if (event.kind === "splash") {
    spawnRing(defender, "#ff8c2e", 40);
    applyDamage(defender, event.damage);
    defender.flashUntil = performance.now() + 220;
    spawnFloater(defender, event.reason, "#ffb347", 21);
    Ui.addLog("Fire splashes onto " + defender.name + " (-" + event.damage + ").",
      defender.team === "player" ? "enemy" : "good");
    if (!defender.alive) await announceDeath(defender);
    await sleep(420);
    return;
  }
  // A strike or a counterattack: projectile for ranged, lunge for melee.
  const distance = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (distance > 1) {
    const kind = attacker.classId === "archer" || attacker.classId === "slinger" ? "arrow"
      : attacker.classId === "hexer" ? "hexfire" : "fireball";
    spawnProjectile(attacker, defender, kind);
    if (kind === "arrow") SoundBank.bowShot(); else SoundBank.fireCast();
    await sleep(340);
  } else {
    SoundBank.meleeSwing();
    await animateLunge(attacker, defender);
  }
  if (event.hit) {
    applyDamage(defender, event.damage);
    defender.flashUntil = performance.now() + 260;
    if (event.crit) {
      SoundBank.crit();
      state.shakeUntil = performance.now() + 320;
      state.shakeMagnitude = 9;
      spawnFloater(defender, "-" + event.damage + " CRIT!", "#ffd970", 32);
    } else {
      SoundBank.hit();
      if (event.damage >= 10) {
        state.shakeUntil = performance.now() + 200;
        state.shakeMagnitude = 5;
      }
      spawnFloater(defender, "-" + event.damage, defender.team === "player" ? "#ff8a7a" : "#ffffff", 28);
    }
    spawnRing(defender, event.crit ? "#ffd970" : "#ffffff", 42);
    Ui.addLog((event.kind === "counter" ? "Counter! " : "")
      + attacker.name + " hits " + defender.name + " for " + event.damage
      + (event.crit ? " (CRIT)" : "") + ".",
      attacker.team === "player" ? "good" : "enemy");
    if (!defender.alive) await announceDeath(defender);
  } else {
    SoundBank.miss();
    spawnFloater(defender, event.reason, "#bfe3da", 21);
    Ui.addLog(attacker.name + " attacks " + defender.name + " — " + event.reason.toLowerCase() + ".",
      attacker.team === "player" ? "enemy" : "good");
  }
  refreshAll(state.selected);
  await sleep(520);
}

async function announceDeath(unit) {
  SoundBank.death();
  spawnFloater(unit, "Fallen!", "#ff5147", 26);
  Ui.addLog(unitDisplayName(unit) + " has fallen!", unit.team === "player" ? "enemy" : "good");
  await sleep(380);
}

// ------------------------------------------------------------ enemy phase

async function endTurn() {
  if (state.phase !== "player" || state.busy) return false;
  clearSelection();
  state.phase = "enemy";
  state.busy = true;
  Ui.showPhaseBanner("ENEMY PHASE", false, 1150);
  SoundBank.enemyPhase();
  Ui.setActionHint("Enemy phase — watch their ranges and learn their habits.");
  Ui.addLog("— Enemy phase —", "enemy");
  refreshAll(null);
  await sleep(950);
  applyVillageHealing("enemy");
  const order = livingUnits(state, "enemy").sort((a, b) => b.def.speed - a.def.speed || a.id - b.id);
  for (const enemy of order) {
    if (!enemy.alive) continue;
    if (checkBattleEnd()) { state.busy = false; return true; }
    state.currentActorId = enemy.id;
    enemy.acted = false;
    refreshAll(enemy);
    await sleep(260);
    const plan = planEnemyAction(state, enemy);
    if (plan.entry && (plan.entry.x !== enemy.x || plan.entry.y !== enemy.y)) {
      await animateUnitPath(enemy, plan.entry.path);
      enemy.x = plan.entry.x;
      enemy.y = plan.entry.y;
      enemy.drawX = enemy.x;
      enemy.drawY = enemy.y;
    }
    if (plan.target && plan.target.alive) {
      await playAction(enemy, plan.target);
    } else {
      Ui.addLog(enemy.name + " advances.", "enemy");
      await sleep(220);
    }
    enemy.acted = true;
    refreshAll(enemy);
    if (checkBattleEnd()) { state.busy = false; state.currentActorId = null; return true; }
  }
  state.currentActorId = null;
  state.turn += 1;
  state.busy = false;
  beginPlayerPhase(false);
  return true;
}

// ------------------------------------------------------------ battle end

function battleOutcome() {
  const heroesAlive = livingUnits(state, "player").length;
  const enemiesAlive = livingUnits(state, "enemy").length;
  const boss = state.units.find((u) => u.classId === "boss");
  if (heroesAlive === 0) return "defeat";
  if (boss && !boss.alive) return "victory";
  if (enemiesAlive === 0) return "victory";
  return null;
}

function checkBattleEnd() {
  const outcome = battleOutcome();
  if (!outcome) return false;
  if (state.phase === "victory" || state.phase === "defeat") return true;
  clearSelection();
  state.currentActorId = null;
  if (outcome === "victory") showVictory();
  else showDefeat();
  return true;
}

function victoryStars() {
  const heroesAlive = livingUnits(state, "player").length;
  const parTurns = [8, 10, 12][state.stageNumber - 1];
  if (heroesAlive === 4 && state.turn <= parTurns) return 3;
  if (heroesAlive >= 3) return 2;
  return 1;
}

function showVictory() {
  state.phase = "victory";
  SoundBank.victory();
  const stars = victoryStars();
  const heroesAlive = livingUnits(state, "player").length;
  const starHtml = "★★★".split("").map((s, i) =>
    i < stars ? s : '<span class="dim">' + s + "</span>").join("");
  const nextButton = state.stageNumber < STAGES.length
    ? '<button id="ov-next" type="button" class="primary">Next stage ▸</button>'
    : '<button id="ov-next" type="button" class="primary">Play again from Stage 1</button>';
  Ui.showOverlay(
    '<div class="overlay-card"><h2>VICTORY!</h2>'
    + '<div class="stars">' + starHtml + "</div>"
    + '<div class="tagline">' + state.stage.shortName + " is safe — the archipelago breathes again.</div>"
    + '<div class="result-grid">'
    + "<div><b>" + state.turn + "</b>turns used</div>"
    + "<div><b>" + heroesAlive + " / 4</b>heroes standing</div>"
    + "<div><b>" + stars + " / 3</b>stars</div></div>"
    + '<div class="overlay-buttons">' + nextButton
    + '<button id="ov-retry" type="button">Replay this stage</button>'
    + '<button id="ov-title" type="button">Title screen</button></div></div>'
  );
  Ui.setActionHint("Victory in " + state.turn + " turns with " + heroesAlive + " heroes standing.");
  Ui.addLog("Victory! " + stars + " star(s).", "sys");
  document.getElementById("ov-next").addEventListener("click", () => {
    SoundBank.confirm();
    startStage(state.stageNumber < STAGES.length ? state.stageNumber + 1 : 1);
  });
  document.getElementById("ov-retry").addEventListener("click", () => startStage(state.stageNumber));
  document.getElementById("ov-title").addEventListener("click", () => { startStage(state.stageNumber, { skipIntro: true }); showTitle(); });
  refreshAll(null);
}

function showDefeat() {
  state.phase = "defeat";
  SoundBank.defeat();
  Ui.showOverlay(
    '<div class="overlay-card"><h2>DEFEAT</h2>'
    + '<div class="tagline">The squad falls at ' + state.stage.shortName + " on turn " + state.turn + ".</div>"
    + "<p>Try again: hold the bridge with Arka, shoot from hills with Laras, "
    + "keep Bara's fire away from your own line, and let Maya patch the wounded.</p>"
    + '<div class="overlay-buttons">'
    + '<button id="ov-retry" type="button" class="primary">Retry stage</button>'
    + '<button id="ov-title" type="button">Title screen</button></div></div>'
  );
  Ui.setActionHint("Defeat. Retry the stage — terrain is your fifth hero.");
  document.getElementById("ov-retry").addEventListener("click", () => startStage(state.stageNumber));
  document.getElementById("ov-title").addEventListener("click", () => { startStage(state.stageNumber, { skipIntro: true }); showTitle(); });
  refreshAll(null);
}

function showPause() {
  state.paused = true;
  Ui.showOverlay(
    '<div class="overlay-card"><h2>PAUSED</h2>'
    + '<div class="tagline">' + state.stage.name + " · Turn " + state.turn + "</div>"
    + '<div class="overlay-buttons">'
    + '<button id="ov-resume" type="button" class="primary">Resume (P)</button>'
    + '<button id="ov-restart" type="button">Restart stage (R)</button>'
    + '<button id="ov-title" type="button">Title screen</button></div></div>'
  );
  document.getElementById("ov-resume").addEventListener("click", hidePause);
  document.getElementById("ov-restart").addEventListener("click", () => { state.paused = false; startStage(state.stageNumber); });
  document.getElementById("ov-title").addEventListener("click", () => { state.paused = false; startStage(state.stageNumber, { skipIntro: true }); showTitle(); });
}

function hidePause() {
  state.paused = false;
  Ui.hideOverlay();
  refreshAll(state.selected);
}

// -------------------------------------------------------------- animation

async function animateUnitPath(unit, path) {
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    const started = performance.now();
    const duration = 115;
    SoundBank.step();
    await new Promise((resolve) => {
      const step = () => {
        const t = Math.min(1, (performance.now() - started) / duration);
        unit.drawX = from.x + (to.x - from.x) * t;
        unit.drawY = from.y + (to.y - from.y) * t;
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      step();
    });
  }
  const last = path[path.length - 1];
  unit.drawX = last.x;
  unit.drawY = last.y;
}

async function animateLunge(attacker, defender) {
  const homeX = attacker.drawX;
  const homeY = attacker.drawY;
  const towardX = homeX + Math.sign(defender.x - attacker.x) * 0.38;
  const towardY = homeY + Math.sign(defender.y - attacker.y) * 0.38;
  const started = performance.now();
  await new Promise((resolve) => {
    const step = () => {
      const t = Math.min(1, (performance.now() - started) / 300);
      const swing = Math.sin(t * Math.PI);
      attacker.drawX = homeX + (towardX - homeX) * swing;
      attacker.drawY = homeY + (towardY - homeY) * swing;
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    step();
  });
  attacker.drawX = homeX;
  attacker.drawY = homeY;
}

function spawnFloater(unit, text, color, size, frozenAge) {
  state.floaters.push({
    x: tileCenterX(unit.drawX),
    y: tileCenterY(unit.drawY) - 62 * unit.def.scale,
    text, color, size: size || 24,
    born: performance.now(),
    duration: 1250,
    frozenAge: frozenAge || 0,
  });
}

function spawnRing(unit, color, maxRadius) {
  state.rings.push({
    x: tileCenterX(unit.drawX),
    y: tileCenterY(unit.drawY) + 18,
    color, maxRadius,
    born: performance.now(),
    duration: 520,
    frozenAge: 160,
  });
}

function spawnProjectile(attacker, defender, kind) {
  state.projectiles.push({
    fromX: tileCenterX(attacker.drawX),
    fromY: tileCenterY(attacker.drawY) - 24,
    toX: tileCenterX(defender.drawX),
    toY: tileCenterY(defender.drawY) - 18,
    kind,
    born: performance.now(),
    duration: 340,
    frozenAge: 200,
  });
}

function pruneEffects(now) {
  if (state.frozenEffects) return;
  state.floaters = state.floaters.filter((f) => now - f.born < f.duration);
  state.projectiles = state.projectiles.filter((p) => now - p.born < p.duration);
  state.rings = state.rings.filter((r) => now - r.born < r.duration);
}

function renderLoop(now) {
  pruneEffects(now);
  drawBoard(ctx, state, now);
  requestAnimationFrame(renderLoop);
}

// ------------------------------------------------------------------ input

const Game = {
  onTileHover(x, y) {
    if (x < 0) {
      state.hoverTile = null;
      if (state.mode !== "preview") Ui.hidePreview();
      return;
    }
    state.hoverTile = { x, y };
    state.cursor = { x, y };
    Ui.refreshTerrainCard(state, x, y);
    if (state.phase !== "player" || state.busy || state.mode === "preview" || !state.selected) return;
    const unit = livingUnitAt(state, x, y);
    if (unit && state.targetIds.has(unit.id)) {
      Ui.showPreview(state, state.selected, unit, false);
      Ui.refreshUnitCard(state, unit);
    } else if (unit && state.threatenedIds.has(unit.id)) {
      // Preview from the tile the hero would shoot from after moving.
      const firing = bestFiringTile(state, state.selected, state.movement, unit);
      if (firing) {
        const saved = { x: state.selected.x, y: state.selected.y };
        state.selected.x = firing.x;
        state.selected.y = firing.y;
        Ui.showPreview(state, state.selected, unit, false);
        state.selected.x = saved.x;
        state.selected.y = saved.y;
        Ui.refreshUnitCard(state, unit);
      }
    } else {
      Ui.hidePreview();
      if (unit) Ui.refreshUnitCard(state, unit);
    }
  },

  async onTileClick(x, y) {
    if (state.phase !== "player" || state.busy || state.paused) return;
    state.cursor = { x, y };
    const unit = livingUnitAt(state, x, y);
    if (state.mode === "preview") return; // the popup buttons decide
    // Clicking another ready hero switches selection.
    if (unit && unit.team === "player" && !unit.acted && unit !== state.selected
        && state.mode !== "action") {
      selectUnit(unit);
      return;
    }
    if (state.selected && unit && state.targetIds.has(unit.id)) {
      if (state.mode === "move" && !state.selected.moved) {
        // Attacking from the spot: step into action mode first.
        state.mode = "action";
        refreshSelectionOverlays();
      }
      openPreview(unit);
      return;
    }
    if (state.selected && unit && state.threatenedIds.has(unit.id) && state.mode === "move") {
      const firing = bestFiringTile(state, state.selected, state.movement, unit);
      if (firing) {
        await moveSelectedTo(firing);
        if (state.targetIds.has(unit.id)) openPreview(unit);
      }
      return;
    }
    if (state.selected && state.mode === "move" && state.movement) {
      const entry = state.movement.get(tileKey(x, y));
      if (entry) {
        if (entry.x === state.selected.x && entry.y === state.selected.y) {
          state.mode = "action";
          refreshSelectionOverlays();
          Ui.setActionHint("Staying put. Click a ringed target, or press Wait.");
          refreshAll(state.selected);
        } else {
          await moveSelectedTo(entry);
        }
        return;
      }
    }
    if (unit) {
      Ui.refreshUnitCard(state, unit);
      Ui.refreshTerrainCard(state, x, y);
      if (unit.team === "player" && unit.acted) {
        Ui.setActionHint(unit.name + " has already acted this turn.");
      }
    } else if (state.selected && state.mode === "action") {
      Ui.setActionHint("Click a ringed target to act, Wait to finish, or Undo move to reposition.");
    }
  },

  onKey(key) {
    const lower = key.length === 1 ? key.toLowerCase() : key;
    if (lower === "m") {
      SoundBank.toggleMute();
      Ui.refreshButtons(state);
      return;
    }
    if (state.paused) {
      if (lower === "p" || key === "Escape") hidePause();
      return;
    }
    if (lower === "p" && (state.phase === "player" || state.phase === "enemy")) {
      showPause();
      return;
    }
    if (state.phase !== "player" || state.busy) return;
    const moves = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
    };
    if (moves[key] || moves[lower]) {
      const [dx, dy] = moves[key] || moves[lower];
      state.cursorVisible = true;
      state.cursor.x = Math.max(0, Math.min(BOARD_WIDTH - 1, state.cursor.x + dx));
      state.cursor.y = Math.max(0, Math.min(BOARD_HEIGHT - 1, state.cursor.y + dy));
      Game.onTileHover(state.cursor.x, state.cursor.y);
      return;
    }
    if (key === "Enter" || key === " ") {
      state.cursorVisible = true;
      if (state.mode === "preview" && state.previewTarget) confirmAction(state.previewTarget);
      else Game.onTileClick(state.cursor.x, state.cursor.y);
      return;
    }
    if (key === "Tab") {
      const ready = livingUnits(state, "player").filter((u) => !u.acted);
      if (ready.length > 0) {
        const index = state.selected ? ready.indexOf(state.selected) : -1;
        const next = ready[(index + 1) % ready.length];
        state.cursor = { x: next.x, y: next.y };
        state.cursorVisible = true;
        selectUnit(next);
      }
      return;
    }
    if (lower === "e") { endTurn(); return; }
    if (lower === "r") { startStage(state.stageNumber); return; }
    if (key === "Escape") {
      if (state.mode === "preview") {
        state.mode = "action";
        state.previewTarget = null;
        Ui.hidePreview();
        refreshAll(state.selected);
      } else if (state.selected && state.selected.moved) {
        undoMove();
      } else if (state.selected) {
        clearSelection();
        Ui.setActionHint("Selection cleared. Click a hero.");
        refreshAll(null);
      } else {
        showPause();
      }
    }
  },
};

// ------------------------------------------------------- screenshot scenes
// Deterministic staged scenes for the entry screenshots. Each one is a
// real game state rendered by the real code; effects are frozen so the
// frame is stable. ?shot=cover|intro|action|victory

function placeUnit(unit, x, y, hp) {
  unit.x = x;
  unit.y = y;
  unit.drawX = x;
  unit.drawY = y;
  if (hp !== undefined) unit.hp = hp;
}

function heroByClass(classId) {
  return state.units.find((u) => u.classId === classId && u.team === "player");
}

function enemiesByClass(classId) {
  return state.units.filter((u) => u.classId === classId && u.team === "enemy");
}

function setupCoverShot() {
  startStage(1, { skipIntro: true });
  state.turn = 3;
  const arka = heroByClass("spearman");
  const laras = heroByClass("archer");
  const bara = heroByClass("mage");
  const maya = heroByClass("healer");
  placeUnit(arka, 5, 4, 24);
  arka.acted = true;
  placeUnit(bara, 4, 5, 22);
  placeUnit(maya, 3, 3, 25);
  // Laras has just stepped onto the bridge; her move range (blue) and
  // bow range (red) are both up, previewing a shot into the forest.
  placeUnit(laras, 4, 3, 19);
  selectUnit(laras);
  placeUnit(laras, 6, 3, 19);
  laras.moved = true;
  state.mode = "action";
  const raiders = enemiesByClass("raider");
  const slingers = enemiesByClass("slinger");
  placeUnit(raiders[0], 9, 3, 14);   // in the forest: cover note
  placeUnit(raiders[1], 8, 5, 18);
  placeUnit(raiders[2], 10, 6, 24);
  placeUnit(slingers[0], 10, 2, 20);
  placeUnit(slingers[1], 9, 7, 12);
  refreshSelectionOverlays();
  state.frozenEffects = true;
  spawnFloater(raiders[1], "-6", "#ffffff", 26, 300);
  Ui.addLog("Arka holds the west bank. Laras takes the bridge.", "good");
  Ui.addLog("Raider Raka lurks in the forest — cover makes him hard to hit.", "enemy");
  openPreview(raiders[0]);
  Ui.setActionHint("Laras on the bridge: blue = move range, red = bow range 2-3. "
    + "Preview shows the forest-cover penalty before you commit.");
  refreshAll(raiders[0]);
}

function setupIntroShot() {
  startStage(3);
  state.frozenEffects = true;
}

function setupActionShot() {
  startStage(2, { skipIntro: true });
  state.turn = 4;
  state.phase = "enemy";
  const arka = heroByClass("spearman");
  const laras = heroByClass("archer");
  const bara = heroByClass("mage");
  const maya = heroByClass("healer");
  placeUnit(arka, 5, 4, 17);
  placeUnit(laras, 4, 2, 23);
  placeUnit(bara, 4, 5, 13);
  placeUnit(maya, 3, 6, 25);
  const hexer = enemiesByClass("hexer")[0];
  const brute = enemiesByClass("brute")[0];
  const raiders = enemiesByClass("raider");
  const slingers = enemiesByClass("slinger");
  const shaman = enemiesByClass("shaman")[0];
  placeUnit(hexer, 7, 4, 21);
  placeUnit(brute, 8, 5, 31);
  placeUnit(raiders[0], 8, 2, 24);
  placeUnit(raiders[1], 10, 6, 15);
  placeUnit(slingers[0], 10, 1, 20);
  placeUnit(slingers[1], 9, 7, 20);
  placeUnit(shaman, 11, 4, 22);
  state.currentActorId = hexer.id;
  state.frozenEffects = true;
  spawnProjectile(hexer, arka, "hexfire");
  spawnRing(arka, "#58d977", 48);
  spawnFloater(arka, "-11 CRIT!", "#ffd970", 32, 120);
  spawnFloater(bara, "Splash -4", "#ffb347", 22, 200);
  spawnFloater(laras, "Miss — forest cover", "#bfe3da", 22, 80);
  Ui.showPhaseBanner("ENEMY PHASE", false, 0);
  Ui.addLog("Nyi Roro's hexfire crits Arka for 11!", "enemy");
  Ui.addLog("Fire splashes onto Bara (-4).", "enemy");
  Ui.addLog("Slinger Sinta misses Laras — forest cover.", "good");
  Ui.setActionHint("Enemy phase: hexfire splashes neighbours — spread out, "
    + "and let the forest eat their shots.");
  Ui.refreshTerrainCard(state, hexer.x, hexer.y);
  refreshAll(hexer);
}

function setupVictoryShot() {
  startStage(1, { skipIntro: true });
  state.turn = 6;
  placeUnit(heroByClass("spearman"), 8, 4, 26);
  placeUnit(heroByClass("archer"), 7, 3, 19);
  placeUnit(heroByClass("mage"), 7, 5, 22);
  placeUnit(heroByClass("healer"), 6, 3, 25);
  const spots = [[9, 3], [8, 5], [10, 6], [10, 2], [9, 7]];
  livingUnits(state, "enemy").forEach((enemy, i) => {
    placeUnit(enemy, spots[i][0], spots[i][1], 0);
    enemy.alive = false;
    enemy.acted = true;
  });
  state.frozenEffects = true;
  Ui.refreshTerrainCard(state, 8, 4);
  showVictory();
}

// ------------------------------------------------------------------- boot

function wireButtons() {
  Ui.el["btn-wait"].addEventListener("click", () => {
    if (state.selected && !state.busy && state.phase === "player") {
      SoundBank.confirm();
      finishActivation(state.selected);
    }
  });
  Ui.el["btn-undo"].addEventListener("click", () => undoMove());
  Ui.el["btn-end-turn"].addEventListener("click", () => endTurn());
  Ui.el["btn-restart"].addEventListener("click", () => startStage(state.stageNumber));
  Ui.el["btn-pause"].addEventListener("click", () => {
    if (state.paused) hidePause();
    else if (state.phase === "player" || state.phase === "enemy") showPause();
  });
  Ui.el["btn-mute"].addEventListener("click", () => {
    SoundBank.toggleMute();
    Ui.refreshButtons(state);
  });
  Ui.el["btn-title"].addEventListener("click", () => {
    startStage(state.stageNumber, { skipIntro: true });
    showTitle();
  });
}

function bootGame() {
  Ui.init();
  wireButtons();
  attachInput(canvas, Game);
  fitStageToWindow();
  window.addEventListener("resize", fitStageToWindow);
  const params = new URLSearchParams(window.location.search);
  const shot = params.get("shot");
  if (shot === "cover") setupCoverShot();
  else if (shot === "intro") setupIntroShot();
  else if (shot === "action") setupActionShot();
  else if (shot === "victory") setupVictoryShot();
  else if (params.get("stage")) startStage(Number(params.get("stage")) || 1);
  else {
    startStage(1, { skipIntro: true });
    showTitle();
  }
  requestAnimationFrame(renderLoop);
}

// Test hooks: scripted play without touching the DOM.
//   NusantaraTactics.state                 live game state
//   .startStage(n)                         jump to a stage (skips intro)
//   .selectUnit(idOrNameOrClass)           select a ready hero
//   .moveUnitTo(x, y)                      move selected hero (Promise)
//   .attackTarget(idOrNameOrClass)         attack/heal now (Promise)
//   .endTurn()                             run the enemy phase (Promise)
function findUnit(selector) {
  return state.units.find((u) => u.id === selector || u.name === selector || u.classId === selector) || null;
}

window.NusantaraTactics = {
  get state() { return state; },
  startStage(number) { startStage(number, { skipIntro: true }); },
  selectUnit(selector) {
    const unit = findUnit(selector);
    return unit ? selectUnit(unit) : false;
  },
  async moveUnitTo(x, y) {
    if (!state.selected || !state.movement) return false;
    const entry = state.movement.get(tileKey(x, y));
    if (!entry) return false;
    return moveSelectedTo(entry);
  },
  async attackTarget(selector) {
    const target = findUnit(selector);
    if (!target || !state.selected || !state.targetIds.has(target.id)) return false;
    return confirmAction(target);
  },
  endTurn() { return endTurn(); },
  forecast(selector) {
    const target = findUnit(selector);
    return target && state.selected ? forecastAction(state, state.selected, target) : null;
  },
};

bootGame();
