// input.js — mouse and keyboard. Clicks and hovers become tile
// coordinates; arrows/WASD move a cursor, Enter confirms, Tab cycles
// heroes, E ends the turn, Esc cancels or pauses.

"use strict";

function attachInput(canvas, game) {
  function eventTile(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * BOARD_WIDTH);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * BOARD_HEIGHT);
    return inBounds(x, y) ? { x, y } : null;
  }

  canvas.addEventListener("mousemove", (event) => {
    const tile = eventTile(event);
    if (tile) game.onTileHover(tile.x, tile.y);
  });
  canvas.addEventListener("mouseleave", () => game.onTileHover(-1, -1));
  canvas.addEventListener("click", (event) => {
    SoundBank.unlock();
    const tile = eventTile(event);
    if (tile) game.onTileClick(tile.x, tile.y);
  });

  document.addEventListener("keydown", (event) => {
    const key = event.key;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Tab"].includes(key)) {
      event.preventDefault();
    }
    SoundBank.unlock();
    game.onKey(key);
  });
}

// Keep the fixed 1280x800 stage fitted to whatever window it is in.
function fitStageToWindow() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 800);
  document.getElementById("stage").style.transform =
    "translate(-50%, -50%) scale(" + scale + ")";
}
