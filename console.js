"use strict";

const byId = id => document.getElementById(id);
const canvas = byId("screen");
const display = canvas.getContext("2d");
const fileInput = byId("file");
const keypad = byId("keypad");
const romKeys = [1,2,3,12,4,5,6,13,7,8,9,14,10,0,11,15];
const physicalKeys = "1234QWERASDFZXCV";
const keyNames = Object.fromEntries(romKeys.map((key, i) => [physicalKeys[i].toLowerCase(), key]));
const nesKeys = [
  ["A", "X", "KeyX", "BUTTON_A"], ["B", "Z", "KeyZ", "BUTTON_B"],
  ["Select", "Shift", "ShiftRight", "BUTTON_SELECT"], ["Start", "Enter", "Enter", "BUTTON_START"],
  ["Up", "↑", "ArrowUp", "BUTTON_UP"], ["Down", "↓", "ArrowDown", "BUTTON_DOWN"],
  ["Left", "←", "ArrowLeft", "BUTTON_LEFT"], ["Right", "→", "ArrowRight", "BUTTON_RIGHT"]
];
const nesAliases = { KeyW: "ArrowUp", KeyA: "ArrowLeft", KeyS: "ArrowDown", KeyD: "ArrowRight", ShiftLeft: "ShiftRight" };
const padToNes = { south:"BUTTON_A", east:"BUTTON_B", select:"BUTTON_SELECT", start:"BUTTON_START", up:"BUTTON_UP", down:"BUTTON_DOWN", left:"BUTTON_LEFT", right:"BUTTON_RIGHT" };
const keypadButtons = new Map();
let emulator;
let selected;
let running = false;
let soundOn = false;
let audio;
let audioGain;
let nesAudioGain;
let nesImage;
let nextAudioTime = 0;
const nesSamples = [[], []];
const activeSounds = new Set();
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
  display.fillRect(0, 0, canvas.width, canvas.height);
  if (!emulator || selected.system === "nes") return;
  display.fillStyle = "#ffdc48";
  emulator.pixels.forEach((pixel, index) => {
    if (pixel) display.fillRect(index % 64, Math.floor(index / 64), 1, 1);
  });
  emulator.dirty = false;
}

function paintNes(pixels) {
  if (!nesImage) return;
  const rgba = nesImage.data;
  for (let pixel = 0, offset = 0; pixel < pixels.length; pixel++, offset += 4) {
    const color = pixels[pixel];
    rgba[offset] = color & 255;
    rgba[offset + 1] = (color >> 8) & 255;
    rgba[offset + 2] = (color >> 16) & 255;
    rgba[offset + 3] = 255;
  }
  display.putImageData(nesImage, 0, 0);
}

function pushNesSample(left, right) {
  if (!soundOn || !audio || audio.state !== "running") return;
  nesSamples[0].push(left);
  nesSamples[1].push(right);
  if (nesSamples[0].length < 2048) return;
  const samples = audio.createBuffer(2, nesSamples[0].length, 48000);
  samples.copyToChannel(Float32Array.from(nesSamples[0]), 0);
  samples.copyToChannel(Float32Array.from(nesSamples[1]), 1);
  nesSamples.forEach(channel => { channel.length = 0; });
  const playback = audio.createBufferSource();
  playback.buffer = samples;
  playback.connect(nesAudioGain);
  activeSounds.add(playback);
  playback.onended = () => { activeSounds.delete(playback); playback.disconnect(); };
  if (nextAudioTime < audio.currentTime || nextAudioTime > audio.currentTime + 0.15)
    nextAudioTime = audio.currentTime + 0.018;
  playback.start(nextAudioTime);
  nextAudioTime += samples.duration;
}

function clearNesAudio() {
  for (const playback of activeSounds) playback.stop();
  activeSounds.clear();
  nesSamples.forEach(channel => { channel.length = 0; });
  nextAudioTime = 0;
}

function start(game) {
  const isNes = game.system === "nes";
  const next = isNes
    ? new jsnes.NES({ onFrame: paintNes, onAudioSample: pushNesSample, sampleRate: 48000 })
    : new Chip8(game.rom, byId("profile").value);
  if (isNes) next.loadROM(game.rom);
  releaseInputs();
  clearNesAudio();
  selected = game;
  emulator = next;
  running = true;
  cycleBudget = timerBudget = 0;
  canvas.classList.toggle("nes", isNes);
  canvas.width = isNes ? 256 : 64;
  canvas.height = isNes ? 240 : 32;
  nesImage = isNes ? display.createImageData(256, 240) : null;
  byId("mode").textContent = isNes ? "Nintendo NES" : "CHIP-8";
  byId("profile-row").hidden = isNes;
  byId("nes-guide").hidden = !isNes;
  byId("chip-guide").hidden = isNes;
  buildKeypad(isNes);
  byId("title").textContent = game.name;
  byId("message").textContent = game.instructions || "ROM loaded from your device.";
  updateControls();
  paint();
}

function setSound() {
  if (audioGain) audioGain.gain.value = soundOn && running && selected.system === "chip8" && emulator.sound > 0 ? 0.045 : 0;
}

function frame(now) {
  const elapsed = lastFrame ? Math.min(now - lastFrame, 50) : 0;
  lastFrame = now;
  if (running) {
    try {
      pollGamepad();
      if (selected.system === "nes") {
        cycleBudget += elapsed * 0.0601;
        while (cycleBudget >= 1) { emulator.frame(); cycleBudget--; }
      } else {
        cycleBudget += elapsed * 0.7;
        timerBudget += elapsed * 0.06;
        while (timerBudget >= 1) { emulator.tickTimers(); timerBudget--; }
        while (cycleBudget >= 1) { emulator.step(); cycleBudget--; }
        if (emulator.dirty) paint();
      }
    } catch (error) {
      running = false;
      clearNesAudio();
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
  if (emulator && selected.system === "nes") {
    if (down) emulator.buttonDown(1, key); else emulator.buttonUp(1, key);
  } else if (emulator) emulator.setKey(key, down);
  const button = keypadButtons.get(key);
  if (button) button.classList.toggle("active", down);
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
  if (selected && selected.system === "nes") {
    const code = nesAliases[event.code] || event.code;
    const mapping = nesKeys.find(key => key[2] === code);
    return mapping ? jsnes.Controller[mapping[3]] : undefined;
  }
  if (selected && selected.demo) {
    if (event.key === "ArrowLeft" || event.code === "KeyA") return 5;
    if (event.key === "ArrowRight" || event.code === "KeyD") return 6;
  }
  return keyNames[event.key.toLowerCase()];
}

function pollGamepad() {
  if (!(selected.system === "nes" || selected.demo)) return;
  const buttons = connectedGamepadButtons();
  for (const [name, constant] of Object.entries(padToNes)) {
    const key = selected.system === "nes" ? jsnes.Controller[constant] : name === "left" ? 5 : name === "right" ? 6 : undefined;
    if (key === undefined) continue;
    const source = "gamepad:" + name;
    const down = buttons.has(name);
    if (activeInputs.has(source) !== down) input(source, key, down);
  }
}

function addKey(key, printed, physical) {
  const button = document.createElement("button");
  const label = document.createElement("span");
  label.textContent = physical;
  button.type = "button";
  button.textContent = printed;
  button.append(label);
  button.setAttribute("aria-label", printed + ", keyboard " + physical);
  button.addEventListener("pointerdown", event => {
    button.setPointerCapture(event.pointerId);
    input("pointer:" + event.pointerId, key, true);
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"])
    button.addEventListener(eventName, event => input("pointer:" + event.pointerId, key, false));
  button.addEventListener("keydown", event => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) input("keypad:" + key, key, true);
  });
  button.addEventListener("keyup", event => {
    if (event.key === " " || event.key === "Enter") input("keypad:" + key, key, false);
  });
  keypadButtons.set(key, button);
  keypad.append(button);
}

function buildKeypad(isNes) {
  keypad.replaceChildren();
  keypadButtons.clear();
  byId("keypad-title").textContent = isNes ? "NES controller" : "CHIP-8 keypad";
  if (isNes) {
    for (const [printed, physical, , constant] of nesKeys) addKey(jsnes.Controller[constant], printed, physical);
  } else {
    romKeys.forEach((key, index) => addKey(key, key.toString(16).toUpperCase(), physicalKeys[index]));
  }
}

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
    clearNesAudio();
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
    const isNes = /\.nes$/i.test(file.name);
    if (!isNes && !/\.(ch8|chip8|rom)$/i.test(file.name)) throw new Error("Choose a .nes, .ch8, .chip8 or .rom file.");
    if (isNes) {
      if (file.size < 16 || file.size > 8 * 1024 * 1024) throw new Error("Choose an uncompressed NES ROM smaller than 8 MB.");
    } else if (file.size < 2 || file.size > 3584) throw new Error("A CHIP-8 ROM must contain 2–3584 bytes.");
    const rom = new Uint8Array(await file.arrayBuffer());
    if (isNes && (rom[0] !== 0x4e || rom[1] !== 0x45 || rom[2] !== 0x53 || rom[3] !== 0x1a))
      throw new Error("That file does not have a valid NES header.");
    if (isNes && (rom[7] & 12) !== 8) {
      const required = 16 + ((rom[6] & 4) ? 512 : 0) + rom[4] * 16384 + rom[5] * 8192;
      if (!rom[4] || rom.length < required) throw new Error("The NES cartridge file is incomplete.");
    }
    if (generation === loadGeneration) start({ name: file.name, rom, system: isNes ? "nes" : "chip8" });
  } catch (error) {
    if (generation === loadGeneration) byId("message").textContent = error.message;
  }
});
byId("demo").addEventListener("click", () => {
  loadGeneration++;
  start({ name: "Catch the Pulse", rom: pulseRom(), system: "chip8", demo: true, instructions: "Use ← and → or W and E to catch the pulses." });
});
byId("nes-demo").addEventListener("click", () => {
  loadGeneration++;
  try {
    start({ name: "Color Courier", rom: courierRom(), system: "nes", demo: true,
      instructions: "Move with the arrow keys or the controller buttons and collect the blue marker." });
  } catch (error) { byId("message").textContent = error.message; }
});
byId("pause").addEventListener("click", () => {
  running = !running;
  releaseInputs();
  if (!running) clearNesAudio();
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
      nesAudioGain = audio.createGain();
      nesAudioGain.gain.value = 0.55;
      nesAudioGain.connect(audio.destination);
      const tone = audio.createOscillator();
      tone.type = "square";
      tone.frequency.value = 440;
      tone.connect(audioGain);
      audioGain.connect(audio.destination);
      tone.start();
    }
    await audio.resume();
    soundOn = !soundOn;
    if (!soundOn) clearNesAudio();
    byId("sound").textContent = soundOn ? "Sound on" : "Sound off";
    byId("sound").setAttribute("aria-pressed", String(soundOn));
    setSound();
  } catch {
    byId("message").textContent = "Audio could not start in this browser.";
  }
});
paint();
buildKeypad(false);
updateControls();
requestAnimationFrame(frame);
