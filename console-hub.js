"use strict";

const consoleProfiles = {
  ps4: { name: "PlayStation 4", text: "PS4 navigation and controller layout", south: "Cross", east: "Circle", west: "Square", north: "Triangle", select: "Share", start: "Options",
    titles: ["Roblox · available on PS4"] },
  ps5: { name: "PlayStation 5", text: "PS5 navigation and controller layout", south: "Cross", east: "Circle", west: "Square", north: "Triangle", select: "Create", start: "Options",
    titles: ["Roblox · available on PS5", "Grand Theft Auto VI · PS5 purchase"] },
  switch: { name: "Nintendo Switch", text: "Switch navigation and controller layout", south: "B", east: "A", west: "Y", north: "X", select: "Minus", start: "Plus",
    titles: ["A compatible Switch engine is required before games can be imported here."] },
  xbox: { name: "Xbox", text: "Xbox navigation and controller layout", south: "A", east: "B", west: "X", north: "Y", select: "View", start: "Menu",
    titles: ["Roblox · available on Xbox", "Grand Theft Auto VI · Xbox Series X|S purchase"] }
};

const consoleActions = [
  ["up", "Up"], ["down", "Down"], ["left", "Left"], ["right", "Right"],
  ["south", "South"], ["east", "East"], ["west", "West"], ["north", "North"],
  ["l1", "L1 / LB"], ["r1", "R1 / RB"], ["l2", "L2 / LT"], ["r2", "R2 / RT"],
  ["select", "Select"], ["start", "Start"]
];
const consoleKeys = {
  KeyW:"up", ArrowUp:"up", KeyS:"down", ArrowDown:"down", KeyA:"left", ArrowLeft:"left", KeyD:"right", ArrowRight:"right",
  KeyZ:"south", KeyX:"east", KeyC:"west", KeyV:"north", KeyQ:"l1", KeyE:"r1", KeyR:"l2", KeyF:"r2", ShiftLeft:"select", ShiftRight:"select", Enter:"start"
};
const consoleKeyLabels = {
  w:"KeyW", a:"KeyA", s:"KeyS", d:"KeyD", z:"KeyZ", x:"KeyX", c:"KeyC", v:"KeyV",
  q:"KeyQ", e:"KeyE", r:"KeyR", f:"KeyF", Shift:"ShiftLeft"
};
const consolePadExtra = [["west",2],["north",3],["l1",4],["r1",5],["l2",6],["r2",7]];

function consoleKeyCode(event) {
  if (Object.hasOwn(consoleKeys, event.code)) return event.code;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return consoleKeyLabels[key] || key;
}

function consoleGamepadState(gamepads) {
  const devices = Array.from(gamepads || []).filter(pad => pad?.connected && pad.mapping === "standard");
  const active = readGamepad(devices);
  for (const pad of devices) {
    for (const [name, index] of consolePadExtra) {
      if (pad.buttons[index]?.pressed) active.add(name);
    }
  }
  return { connected: devices.length, active };
}

if (typeof document !== "undefined") {
  const find = id => document.getElementById(id);
  const panel = find("console-panel");
  const pointer = find("pointer-test");
  const cursor = find("pointer-cursor");
  const profileTabs = [...panel.querySelectorAll("[data-console]")];
  const keyboard = new Map();
  const buttonNodes = new Map();
  let profile = consoleProfiles.ps4;
  let controller = new Set();
  let lastMousePoint;
  let releaseClick;

  function updateButtons() {
    const pressed = new Set([...keyboard.values(), ...controller]);
    for (const [name, button] of buttonNodes) button.classList.toggle("active", pressed.has(name));
  }

  function record(source, name) {
    const label = profile[name] || consoleActions.find(action => action[0] === name)?.[1];
    find("console-input-status").textContent = source + " · " + label;
  }

  function renderProfile(key) {
    profile = consoleProfiles[key];
    find("console-title").textContent = profile.name;
    find("console-description").textContent = profile.text;
    find("console-hero").dataset.theme = key;
    find("console-input-status").textContent = "Waiting for input.";
    for (const tab of profileTabs) tab.setAttribute("aria-pressed", String(tab.dataset.console === key));
    for (const [name, label] of consoleActions) {
      const button = buttonNodes.get(name);
      button.textContent = profile[name] || label;
      button.setAttribute("aria-label", "Test " + button.textContent);
    }
    find("console-games").replaceChildren(...profile.titles.map(title => {
      const item = document.createElement("li");
      item.textContent = title;
      return item;
    }));
  }

  for (const [name] of consoleActions) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.input = name;
    button.addEventListener("click", event => {
      record(event.detail ? "Mouse" : "Keyboard", name);
      if (releaseClick) clearTimeout(releaseClick);
      updateButtons();
      button.classList.add("active");
      releaseClick = setTimeout(updateButtons, 220);
    });
    buttonNodes.set(name, button);
    find("console-buttons").append(button);
  }

  for (const tab of profileTabs) {
    tab.addEventListener("click", () => renderProfile(tab.dataset.console));
    tab.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      event.stopPropagation();
      const next = (profileTabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : -1) + profileTabs.length) % profileTabs.length;
      profileTabs[next].focus();
      renderProfile(profileTabs[next].dataset.console);
    });
  }

  window.addEventListener("keydown", event => {
    const code = consoleKeyCode(event);
    if (panel.hidden || event.ctrlKey || event.altKey || event.metaKey ||
      (code === "Enter" && event.target.tagName === "BUTTON") ||
      !Object.hasOwn(consoleKeys, code)) return;
    event.preventDefault();
    if (event.repeat) return;
    const name = consoleKeys[code];
    keyboard.set(code, name);
    record("Keyboard", name);
    updateButtons();
  });
  window.addEventListener("keyup", event => {
    if (keyboard.delete(consoleKeyCode(event))) updateButtons();
  });
  window.addEventListener("blur", () => { keyboard.clear(); updateButtons(); });
  find("console-tab").addEventListener("click", () => find("input-title").focus());
  for (const id of ["android-tab", "retro-tab"]) {
    find(id).addEventListener("click", () => {
      keyboard.clear();
      controller.clear();
      updateButtons();
    });
  }

  function mousePosition(event) {
    const area = pointer.getBoundingClientRect();
    const x = Math.max(0, Math.min(area.width, Math.round(event.clientX - area.left)));
    const y = Math.max(0, Math.min(area.height, Math.round(event.clientY - area.top)));
    cursor.style.left = x + "px";
    cursor.style.top = y + "px";
    cursor.hidden = false;
    lastMousePoint = x + ", " + y;
    find("mouse-status").textContent = "Pointer: " + lastMousePoint;
  }
  pointer.addEventListener("pointermove", mousePosition);
  pointer.addEventListener("pointerdown", event => {
    mousePosition(event);
    pointer.setPointerCapture(event.pointerId);
    pointer.classList.add("pressed");
    find("console-input-status").textContent = "Mouse · click at " + lastMousePoint;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    pointer.addEventListener(type, () => pointer.classList.remove("pressed"));
  }

  function pollConsoleController() {
    if (panel.hidden || document.hidden || !navigator.getGamepads) return;
    let state;
    try { state = consoleGamepadState(navigator.getGamepads()); }
    catch { return; }
    find("controller-status").textContent = state.connected
      ? "Standard controller connected."
      : "Press a controller button to detect it.";
    for (const name of state.active) if (!controller.has(name)) record("Controller", name);
    controller = state.active;
    updateButtons();
  }
  renderProfile("ps4");
  setInterval(pollConsoleController, 32);
}
