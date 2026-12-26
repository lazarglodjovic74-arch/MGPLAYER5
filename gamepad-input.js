"use strict";

function readGamepad(gamepads) {
  const names = new Set();
  for (const pad of gamepads || []) {
    if (!pad || !pad.connected || pad.mapping !== "standard") continue;
    const pressed = index => Boolean(pad.buttons[index]?.pressed);
    for (const [name, index] of [["south",0],["east",1],["select",8],["start",9]]) {
      if (pressed(index)) names.add(name);
    }
    const horizontal = pad.axes[0] || 0, vertical = pad.axes[1] || 0;
    if (horizontal < -0.55 || pressed(14)) names.add("left");
    if (horizontal > 0.55 || pressed(15)) names.add("right");
    if (vertical < -0.55 || pressed(12)) names.add("up");
    if (vertical > 0.55 || pressed(13)) names.add("down");
  }
  return names;
}

function connectedGamepadButtons() {
  try { return readGamepad(navigator.getGamepads?.()); }
  catch { return new Set(); }
}

if (typeof module === "object") module.exports = { readGamepad };
