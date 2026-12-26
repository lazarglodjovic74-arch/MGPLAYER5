"use strict";

const byId = id => document.getElementById(id);
const display = byId("screen").getContext("2d");
const fileInput = byId("file");
const keypad = byId("keypad");
const romKeys = [1,2,3,12,4,5,6,13,7,8,9,14,10,0,11,15];
const physicalKeys = "1234QWERASDFZXCV";
const keyNames = Object.fromEntries(romKeys.map((key, i) => [physicalKeys[i].toLowerCase(), key]));
const keypadButtons = new Map();
let emulator;
let selected;
let running = false;
let soundOn = false;
let audio;
let audioGain;
let lastFrame = 0;
let cycleBudget = 0;
let timerBudget = 0;
let loadGeneration = 0;
const activeInputs = new Map();

function updateControls() {
  byId("state").textContent = emulator ? (running ? "Running" : "Paused") : "Idle";
  byId("pause").disabled = !emulator;
  byId("pause").textContent = running ? "Pause" : "Resume";
  byId("restart").disabled = !selected;
}

function paint() {
  display.fillStyle = "#0f0f12";
  display.fillRect(0, 0, 64, 32);
  if (!emulator) return;
  display.fillStyle = "#ffdc48";
  emulator.pixels.forEach((pixel, index) => {
    if (pixel) display.fillRect(index % 64, Math.floor(index / 64), 1, 1);
  });
  emulator.dirty = false;
}

function start(game) {
  const next = new Chip8(game.rom, byId("profile").value);
  releaseInputs();
  selected = game;
  emulator = next;
  running = true;
  cycleBudget = timerBudget = 0;
  byId("title").textContent = game.name;
  byId("message").textContent = game.demo ? "Use ← and → or W and E to catch the pulses." : "ROM loaded from your device.";
  updateControls();
  paint();
}

function setSound() {
  if (audioGain) audioGain.gain.value = soundOn && running && emulator && emulator.sound > 0 ? 0.045 : 0;
}

function frame(now) {
  const elapsed = lastFrame ? Math.min(now - lastFrame, 50) : 0;
  lastFrame = now;
  if (running) {
    try {
      cycleBudget += elapsed * 0.7;
      timerBudget += elapsed * 0.06;
      while (timerBudget >= 1) { emulator.tickTimers(); timerBudget--; }
      while (cycleBudget >= 1) { emulator.step(); cycleBudget--; }
      if (emulator.dirty) paint();
    } catch (error) {
      running = false;
      byId("message").textContent = error.message;
      updateControls();
      byId("state").textContent = "Stopped";
    }
  }
  setSound();
  requestAnimationFrame(frame);
}

function applyKey(key) {
  const down = [...activeInputs.values()].includes(key);
  if (emulator) emulator.setKey(key, down);
  keypadButtons.get(key).classList.toggle("active", down);
}

function input(source, key, down) {
  if (down) activeInputs.set(source, key);
  else activeInputs.delete(source);
  applyKey(key);
}

function releaseInputs() {
  const pressed = new Set(activeInputs.values());
  activeInputs.clear();
  for (const key of pressed) applyKey(key);
}

function keyboardKey(event) {
  if (selected && selected.demo) {
    if (event.key === "ArrowLeft") return 5;
    if (event.key === "ArrowRight") return 6;
  }
  return keyNames[event.key.toLowerCase()];
}

romKeys.forEach((key, index) => {
  const button = document.createElement("button");
  const label = document.createElement("span");
  label.textContent = physicalKeys[index];
  button.type = "button";
  button.textContent = key.toString(16).toUpperCase();
  button.append(label);
  button.setAttribute("aria-label", "CHIP-8 key " + button.firstChild.textContent + ", keyboard " + label.textContent);
  button.addEventListener("pointerdown", event => {
    button.setPointerCapture(event.pointerId);
    input("pointer:" + event.pointerId, key, true);
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"])
    button.addEventListener(eventName, event => input("pointer:" + event.pointerId, key, false));
  button.addEventListener("keydown", event => {
    if (!event.repeat && (event.key === " " || event.key === "Enter")) {
      event.preventDefault();
      input("keypad:" + key, key, true);
    }
  });
  button.addEventListener("keyup", event => {
    if (event.key === " " || event.key === "Enter") input("keypad:" + key, key, false);
  });
  keypadButtons.set(key, button);
  keypad.append(button);
});

window.addEventListener("keydown", event => {
  if (!running || event.repeat || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|SELECT)$/.test(event.target.tagName)) return;
  const key = keyboardKey(event);
  if (key === undefined) return;
  event.preventDefault();
  input("keyboard:" + event.code, key, true);
});
window.addEventListener("keyup", event => {
  const source = "keyboard:" + event.code;
  const key = activeInputs.get(source);
  if (key !== undefined) input(source, key, false);
});
window.addEventListener("blur", releaseInputs);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && running) {
    running = false;
    releaseInputs();
    setSound();
    updateControls();
  }
});

byId("open").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const generation = ++loadGeneration;
  fileInput.value = "";
  try {
    if (!/\.(ch8|chip8|rom)$/i.test(file.name)) throw new Error("Choose a CHIP-8 file ending in .ch8, .chip8 or .rom.");
    if (file.size < 2 || file.size > 3584) throw new Error("A CHIP-8 ROM must contain 2–3584 bytes.");
    const rom = new Uint8Array(await file.arrayBuffer());
    if (generation === loadGeneration) start({ name: file.name, rom, demo: false });
  } catch (error) {
    if (generation === loadGeneration) byId("message").textContent = error.message;
  }
});
byId("demo").addEventListener("click", () => {
  loadGeneration++;
  start({ name: "Catch the Pulse", rom: pulseRom(), demo: true });
});
byId("pause").addEventListener("click", () => {
  running = !running;
  releaseInputs();
  setSound();
  updateControls();
});
byId("restart").addEventListener("click", () => { if (selected) start(selected); });
byId("profile").addEventListener("change", () => { if (selected) start(selected); });
byId("sound").addEventListener("click", async () => {
  try {
    if (!audio) {
      audio = new AudioContext();
      audioGain = audio.createGain();
      audioGain.gain.value = 0;
      const tone = audio.createOscillator();
      tone.type = "square";
      tone.frequency.value = 440;
      tone.connect(audioGain);
      audioGain.connect(audio.destination);
      tone.start();
    }
    await audio.resume();
    soundOn = !soundOn;
    byId("sound").textContent = soundOn ? "Sound on" : "Sound off";
    byId("sound").setAttribute("aria-pressed", String(soundOn));
    setSound();
  } catch {
    byId("message").textContent = "Audio could not start in this browser.";
  }
});
paint();
updateControls();
requestAnimationFrame(frame);
