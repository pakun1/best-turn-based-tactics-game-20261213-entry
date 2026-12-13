// ui.js — the DOM around the canvas: objective banner, turn order strip,
// selected-unit card, terrain card, action buttons, battle log, the
// damage preview popup, phase banners, and the overlay screens.

"use strict";

const Ui = {
  el: {},
  bannerTimer: 0,

  init() {
    const ids = [
      "objective-line", "turn-line", "turn-order", "unit-card", "terrain-card",
      "action-hint", "btn-wait", "btn-undo", "btn-end-turn", "btn-restart",
      "btn-pause", "btn-mute", "btn-title", "battle-log", "preview",
      "phase-banner", "overlay", "board",
    ];
    for (const id of ids) this.el[id] = document.getElementById(id);
  },

  refreshTopBar(state) {
    this.el["objective-line"].textContent = state.stage.objective;
    const phaseText = {
      player: "Your phase",
      enemy: "Enemy phase",
      title: "Choose a stage",
      intro: "Deployment",
      victory: "Victory!",
      defeat: "Defeat",
    }[state.phase] || "Your phase";
    const enemiesLeft = livingUnits(state, "enemy").length;
    this.el["turn-line"].textContent =
      state.stage.shortName + " · Turn " + state.turn + " · " + phaseText
      + " · Enemies left: " + enemiesLeft;
  },

  // Both teams in one strip, in the order they act: heroes by speed,
  // then enemies by speed. The current actor is outlined in gold,
  // finished units dim, the fallen are crossed out.
  refreshTurnOrder(state) {
    const bySpeed = (a, b) => b.def.speed - a.def.speed || a.id - b.id;
    const heroes = state.units.filter((u) => u.team === "player").sort(bySpeed);
    const enemies = state.units.filter((u) => u.team === "enemy").sort(bySpeed);
    const currentId = state.currentActorId
      || (state.selected ? state.selected.id : null);
    const chip = (unit) => {
      const classes = ["order-chip", "team-" + unit.team];
      if (unit.id === currentId && unit.alive) classes.push("is-current");
      if (!unit.alive) classes.push("is-dead");
      else if (unit.acted) classes.push("is-done");
      const hpPct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
      return '<div class="' + classes.join(" ") + '" title="' + unitDisplayName(unit)
        + " — HP " + unit.hp + "/" + unit.maxHp + '">'
        + '<div class="chip-face">' + unit.def.face + "</div>"
        + '<div class="chip-hp"><i style="width:' + hpPct + '%"></i></div></div>';
    };
    this.el["turn-order"].innerHTML =
      heroes.map(chip).join("")
      + '<div class="order-divider">⚔</div>'
      + enemies.map(chip).join("");
  },

  refreshUnitCard(state, unit) {
    const card = this.el["unit-card"];
    if (!unit) {
      card.className = "";
      card.innerHTML = '<div class="uc-empty"><b>Your squad:</b> Arka the Spearman, '
        + "Laras the Archer, Bara the Fire Mage, Maya the Healer.<br>"
        + "Click a hero to see where they can move and strike.</div>";
      return;
    }
    card.className = unit.team === "enemy" ? "enemy" : "";
    const hpPct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
    const terrain = terrainAt(state, unit.x, unit.y);
    const status = !unit.alive ? "Fallen"
      : unit.acted ? "Done for this turn"
      : unit.team === "player" ? "Ready to act" : "Waiting";
    card.innerHTML =
      '<div class="uc-head"><div class="uc-face">' + unit.def.face + "</div>"
      + '<div><div class="uc-name">' + unit.name + "</div>"
      + '<div class="uc-class">' + unit.def.label + " · "
      + (unit.team === "player" ? "Hero" : "Enemy") + " · " + status + "</div></div></div>"
      + '<div class="uc-hpbar' + (hpPct <= 30 ? " low" : "") + '"><i style="width:' + hpPct + '%"></i></div>'
      + '<div class="uc-hptext">HP ' + unit.hp + " / " + unit.maxHp + "</div>"
      + '<div class="uc-stats">'
      + statBox(unit.def.heals ? "HEAL" : "ATK", unit.def.atk)
      + statBox("DEF", unit.def.def)
      + statBox("MOV", unit.def.move)
      + statBox("RANGE", rangeText(unit))
      + statBox("SPD", unit.def.speed)
      + "</div>"
      + '<div class="uc-ability">' + unit.def.ability + "</div>"
      + '<div class="uc-terrain">Standing on: ' + terrain.name + " — " + terrain.note + "</div>";
  },

  refreshTerrainCard(state, x, y) {
    if (!inBounds(x, y)) return;
    const terrain = terrainAt(state, x, y);
    const occupant = livingUnitAt(state, x, y);
    this.el["terrain-card"].innerHTML =
      "<b>" + terrain.name + "</b> — " + terrain.note
      + (occupant ? "<br>Occupied by <b>" + unitDisplayName(occupant) + "</b> (HP " + occupant.hp + ")." : "");
  },

  setActionHint(text) {
    this.el["action-hint"].textContent = text;
  },

  refreshButtons(state) {
    const busy = state.busy || state.phase !== "player";
    this.el["btn-wait"].disabled = busy || !state.selected;
    this.el["btn-undo"].disabled = busy || !state.selected || !state.selected.moved;
    this.el["btn-end-turn"].disabled = busy;
    this.el["btn-mute"].textContent = SoundBank.muted ? "Sound: off (M)" : "Sound: on (M)";
  },

  addLog(text, kind) {
    const log = this.el["battle-log"];
    const line = document.createElement("div");
    if (kind) line.className = "log-" + kind;
    line.textContent = text;
    log.prepend(line);
    while (log.children.length > 9) log.removeChild(log.lastChild);
  },

  clearLog() {
    this.el["battle-log"].innerHTML = "";
  },

  showPhaseBanner(text, isPlayer, holdMs) {
    const banner = this.el["phase-banner"];
    banner.textContent = text;
    banner.className = isPlayer ? "player-phase" : "";
    window.clearTimeout(this.bannerTimer);
    if (holdMs) {
      this.bannerTimer = window.setTimeout(() => banner.classList.add("hidden"), holdMs);
    }
  },

  hidePhaseBanner() {
    window.clearTimeout(this.bannerTimer);
    this.el["phase-banner"].classList.add("hidden");
  },

  // The damage preview: expected damage, hit chance, crit chance, the
  // counterattack waiting for you, and why terrain changes the numbers.
  showPreview(state, attacker, target, locked, onConfirm, onCancel) {
    const forecast = forecastAction(state, attacker, target);
    const box = this.el["preview"];
    let html = "";
    if (forecast.kind === "heal") {
      html = "<h4>✚ " + attacker.name + " mends " + target.name + "</h4>"
        + '<div class="pv-row pv-big"><span>Heals</span><span>+' + forecast.healAmount + " HP</span></div>"
        + '<div class="pv-row"><span>' + target.name + " HP</span><span>"
        + target.hp + " → " + (target.hp + forecast.healAmount) + "</span></div>";
    } else {
      const s = forecast.strike;
      html = "<h4>⚔ " + attacker.name + " → " + target.name + " (" + target.def.label + ")</h4>"
        + '<div class="pv-row pv-big"><span>Damage</span><span>' + s.damage
        + " <small>(crit " + Math.round(s.damage * CRIT_MULTIPLIER) + ")</small></span></div>"
        + '<div class="pv-row"><span>Hit chance</span><span>' + s.hitChance + "%</span></div>"
        + '<div class="pv-row"><span>Crit chance</span><span>' + s.critChance + "%</span></div>"
        + '<div class="pv-row"><span>' + target.name + " HP</span><span>"
        + target.hp + " → " + Math.max(0, target.hp - s.damage) + "</span></div>";
      if (forecast.counter) {
        const c = forecast.counter;
        html += '<div class="pv-row pv-counter"><span>Counterattack</span><span>'
          + c.damage + " dmg · " + c.hitChance + "% hit</span></div>";
      }
    }
    if (forecast.notes.length > 0) {
      html += '<div class="pv-note">' + forecast.notes.join("<br>") + "</div>";
    }
    if (locked) {
      html += '<div class="pv-buttons">'
        + '<button id="pv-confirm" type="button" class="' + (forecast.kind === "heal" ? "heal" : "") + '">'
        + (forecast.kind === "heal" ? "Heal!" : "Attack!") + "</button>"
        + '<button id="pv-cancel" type="button">Back</button></div>';
    }
    box.innerHTML = html;
    box.className = locked ? "locked" : "";
    // Park the popup in the board corner opposite the target, so it
    // never covers the attacker, the target, or the range overlays.
    box.style.left = (target.x >= 6 ? 14 : 606) + "px";
    box.style.top = (target.y >= 5 ? 14 : 402) + "px";
    this.refreshTerrainCard(state, target.x, target.y);
    if (locked) {
      document.getElementById("pv-confirm").addEventListener("click", onConfirm);
      document.getElementById("pv-cancel").addEventListener("click", onCancel);
    }
  },

  hidePreview() {
    this.el["preview"].className = "hidden";
  },

  showOverlay(html) {
    const overlay = this.el["overlay"];
    overlay.innerHTML = html;
    overlay.classList.remove("hidden");
  },

  hideOverlay() {
    this.el["overlay"].classList.add("hidden");
    this.el["overlay"].innerHTML = "";
  },
};

function statBox(label, value) {
  return '<div class="uc-stat">' + label + "<b>" + value + "</b></div>";
}
