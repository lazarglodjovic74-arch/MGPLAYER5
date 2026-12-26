"use strict";

const assert = require("node:assert/strict");
const { Chip8, pulseRom } = require("./chip8.js");
const rom = (...opcodes) => Uint8Array.from(opcodes.flatMap(op => [op >> 8, op & 255]));
const steps = (vm, count) => { for (let i = 0; i < count; i++) vm.step(); };

assert.throws(() => new Chip8(new Uint8Array(3585)), /3584/);
const alu = new Chip8(rom(0x60ff, 0x6102, 0x8014, 0x3001, 0x6209, 0x220e, 0x1212, 0x6277, 0x00ee, 0x1212));
steps(alu, 3);
assert.equal(alu.registers[0], 1);
assert.equal(alu.registers[15], 1);
steps(alu, 4);
assert.equal(alu.pc, 0x20c);
assert.equal(alu.registers[2], 0x77);

const video = new Chip8(rom(0xa050, 0x603f, 0x611f, 0xd015, 0xd015));
steps(video, 4);
assert.equal(video.pixels[2047], 1);
assert.equal(video.pixels.reduce((sum, pixel) => sum + pixel), 1);
video.step();
assert.equal(video.registers[15], 1);
assert.equal(video.pixels[2047], 0);

const keyboard = new Chip8(rom(0xf20a, 0xe29e, 0x6302, 0xf215, 0xf218, 0xf407));
keyboard.step();
keyboard.step();
assert.equal(keyboard.pc, 0x202);
keyboard.setKey(6, true);
steps(keyboard, 3);
keyboard.tickTimers();
keyboard.step();
assert.equal(keyboard.registers[2], 6);
assert.equal(keyboard.registers[3], 0);
assert.equal(keyboard.registers[4], 5);
assert.equal(keyboard.sound, 5);

for (const profile of ["modern", "classic"]) {
  const vm = new Chip8(rom(0x6008, 0x6103, 0x8016, 0xa300, 0xf155), profile);
  steps(vm, 5);
  assert.equal(vm.registers[0], profile === "classic" ? 1 : 4);
  assert.equal(vm.address, profile === "classic" ? 0x302 : 0x300);
  assert.equal(vm.memory[0x301], 3);
}

assert.throws(() => steps(new Chip8(rom(0xafff, 0xf033)), 2), /outside/);
assert.throws(() => steps(new Chip8(rom(0x00ee)), 1), /empty stack/);
const demo = new Chip8(pulseRom(), "modern", () => 29);
let scored = false;
for (let i = 0; i < 360; i++) {
  steps(demo, 12);
  demo.tickTimers();
  scored ||= demo.registers[4] !== 0;
}
assert.ok(scored && demo.pixels.some(Boolean), "demo draws and catches a pulse");
demo.setKey(5, true);
for (let i = 0; i < 20; i++) { steps(demo, 12); demo.tickTimers(); }
assert.ok(demo.registers[9] < 28, "demo paddle responds to left input");
console.log("PASS: core instructions, clipping, collision, keypad, timers, bounds and playable demo.");

const { NES, Controller } = require("./jsnes.min.js");
const { courierRom } = require("./nes-demo.js");
let pixels;
const nes = new NES({ onFrame: frame => { pixels = Uint32Array.from(frame); }, emulateSound: false });
nes.loadROM(courierRom());
for (let frame = 0; frame < 6; frame++) nes.frame();
assert.equal(pixels.length, 256 * 240);
assert.ok(new Set(pixels).size > 2, "NES demo draws its original sprites");
const before = nes.cpu.mem[0];
nes.buttonDown(1, Controller.BUTTON_RIGHT);
for (let frame = 0; frame < 14; frame++) nes.frame();
nes.buttonUp(1, Controller.BUTTON_RIGHT);
assert.ok(nes.cpu.mem[0] > before, "NES controller moves the player");
assert.throws(() => nes.loadROM(Uint8Array.from([0, 1, 2, 3])), /ROM|file|header/i);
console.log("PASS: NES cartridge, rendered pixels, controller input and invalid ROM.");

const { readGamepad } = require("./gamepad-input.js");
const buttons = Array.from({ length: 16 }, (_, index) => ({ pressed: index === 0 || index === 15 }));
assert.deepEqual(readGamepad([{ connected: true, mapping: "standard", buttons, axes: [0.06,-0.74] }]), new Set(["south","right","up"]));
assert.equal(readGamepad([{ connected: false, mapping: "standard", buttons, axes: [1,1] }]).size, 0);
assert.equal(readGamepad([{ connected: true, mapping: "standard", buttons: [], axes: [0.5,0.2] }]).size, 0);
console.log("PASS: controller buttons, analog movement, dead zone and disconnect.");
