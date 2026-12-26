"use strict";

// Original CHIP-8 instruction interpreter. The display contains 64 × 32 one-bit pixels.
const CHIP8_FONT = [
  0xf0,0x90,0x90,0x90,0xf0, 0x20,0x60,0x20,0x20,0x70, 0xf0,0x10,0xf0,0x80,0xf0, 0xf0,0x10,0xf0,0x10,0xf0,
  0x90,0x90,0xf0,0x10,0x10, 0xf0,0x80,0xf0,0x10,0xf0, 0xf0,0x80,0xf0,0x90,0xf0, 0xf0,0x10,0x20,0x40,0x40,
  0xf0,0x90,0xf0,0x90,0xf0, 0xf0,0x90,0xf0,0x10,0xf0, 0xf0,0x90,0xf0,0x90,0x90, 0xe0,0x90,0xe0,0x90,0xe0,
  0xf0,0x80,0x80,0x80,0xf0, 0xe0,0x90,0x90,0x90,0xe0, 0xf0,0x80,0xf0,0x80,0xf0, 0xf0,0x80,0xf0,0x80,0x80
];

class Chip8 {
  constructor(rom, profile = "modern", randomByte = () => Math.floor(Math.random() * 256)) {
    if (!(rom instanceof Uint8Array) || rom.length < 2 || rom.length > 3584) {
      throw new Error("A CHIP-8 ROM must contain 2–3584 bytes.");
    }
    this.memory = new Uint8Array(4096);
    this.memory.set(CHIP8_FONT, 0x50);
    this.memory.set(rom, 0x200);
    this.registers = new Uint8Array(16);
    this.pixels = new Uint8Array(64 * 32);
    this.keys = new Uint8Array(16);
    this.stack = [];
    this.pc = 0x200;
    this.address = 0;
    this.delay = 0;
    this.sound = 0;
    this.waiting = -1;
    this.dirty = true;
    this.classic = profile === "classic";
    this.randomByte = randomByte;
  }

  setKey(key, down) {
    if (!Number.isInteger(key) || key < 0 || key > 15) return;
    if (down && !this.keys[key] && this.waiting >= 0) {
      this.registers[this.waiting] = key;
      this.waiting = -1;
    }
    this.keys[key] = Number(down);
  }

  tickTimers() {
    if (this.delay) this.delay--;
    if (this.sound) this.sound--;
  }

  step() {
    if (this.waiting >= 0) return;
    if (this.pc < 0 || this.pc + 1 >= this.memory.length) throw new Error("Instruction address is outside memory.");
    const op = (this.memory[this.pc] << 8) | this.memory[this.pc + 1];
    const x = (op >> 8) & 15, y = (op >> 4) & 15, n = op & 15, byte = op & 255, address = op & 0xfff;
    const v = this.registers;
    const unsupported = () => { throw new Error("Unsupported CHIP-8 instruction " + op.toString(16).padStart(4, "0").toUpperCase() + "."); };
    this.pc += 2;
    switch (op >> 12) {
      case 0:
        if (op === 0x00e0) { this.pixels.fill(0); this.dirty = true; }
        else if (op === 0x00ee) {
          if (!this.stack.length) throw new Error("Return with an empty stack.");
          this.pc = this.stack.pop();
        } else unsupported();
        break;
      case 1: this.pc = address; break;
      case 2:
        if (this.stack.length >= 16) throw new Error("CHIP-8 stack is full.");
        this.stack.push(this.pc);
        this.pc = address;
        break;
      case 3: if (v[x] === byte) this.pc += 2; break;
      case 4: if (v[x] !== byte) this.pc += 2; break;
      case 5: if (n !== 0) unsupported(); if (v[x] === v[y]) this.pc += 2; break;
      case 6: v[x] = byte; break;
      case 7: v[x] += byte; break;
      case 8: this.math(x, y, n, unsupported); break;
      case 9: if (n !== 0) unsupported(); if (v[x] !== v[y]) this.pc += 2; break;
      case 10: this.address = address; break;
      case 11: this.pc = address + v[0]; break;
      case 12: v[x] = this.randomByte() & byte; break;
      case 13: this.draw(v[x], v[y], n); break;
      case 14:
        if (byte === 0x9e) { if (this.keys[v[x]]) this.pc += 2; }
        else if (byte === 0xa1) { if (!this.keys[v[x]]) this.pc += 2; }
        else unsupported();
        break;
      case 15: this.misc(x, byte, unsupported); break;
      default: unsupported();
    }
  }

  math(x, y, mode, unsupported) {
    const v = this.registers, a = v[x], b = v[y];
    const source = this.classic ? b : a;
    switch (mode) {
      case 0: v[x] = b; break;
      case 1: v[x] = a | b; if (this.classic) v[15] = 0; break;
      case 2: v[x] = a & b; if (this.classic) v[15] = 0; break;
      case 3: v[x] = a ^ b; if (this.classic) v[15] = 0; break;
      case 4: v[x] = a + b; v[15] = Number(a + b > 255); break;
      case 5: v[x] = a - b; v[15] = Number(a >= b); break;
      case 6: v[x] = source >> 1; v[15] = source & 1; break;
      case 7: v[x] = b - a; v[15] = Number(b >= a); break;
      case 14: v[x] = source << 1; v[15] = source >> 7; break;
      default: unsupported();
    }
  }

  draw(x, y, rows) {
    if (!rows) throw new Error("16 × 16 sprites require Super-CHIP.");
    this.checkRange(rows);
    let collision = false;
    const startX = x % 64, startY = y % 32;
    for (let row = 0; row < rows && startY + row < 32; row++) {
      const sprite = this.memory[this.address + row];
      for (let bit = 0; bit < 8 && startX + bit < 64; bit++) {
        if (!(sprite & (0x80 >> bit))) continue;
        const index = (startY + row) * 64 + startX + bit;
        if (this.pixels[index]) collision = true;
        this.pixels[index] ^= 1;
      }
    }
    this.registers[15] = Number(collision);
    this.dirty = true;
  }

  misc(x, mode, unsupported) {
    const v = this.registers;
    switch (mode) {
      case 0x07: v[x] = this.delay; break;
      case 0x0a: this.waiting = x; break;
      case 0x15: this.delay = v[x]; break;
      case 0x18: this.sound = v[x]; break;
      case 0x1e: this.address = (this.address + v[x]) & 0xfff; break;
      case 0x29: this.address = 0x50 + (v[x] & 15) * 5; break;
      case 0x33:
        this.checkRange(3);
        this.memory.set([Math.floor(v[x] / 100), Math.floor(v[x] / 10) % 10, v[x] % 10], this.address);
        break;
      case 0x55:
      case 0x65:
        this.checkRange(x + 1);
        if (mode === 0x55) this.memory.set(v.subarray(0, x + 1), this.address);
        else v.set(this.memory.subarray(this.address, this.address + x + 1));
        if (this.classic) this.address = (this.address + x + 1) & 0xfff;
        break;
      default: unsupported();
    }
  }

  checkRange(count) {
    if (this.address + count > this.memory.length) throw new Error("Memory access is outside CHIP-8 RAM.");
  }
}

// Original bundled demo. Labels are resolved into the ROM; the game runs entirely on the virtual CPU.
function pulseRom() {
  const bytes = [], locations = new Map(), pending = [];
  const mark = name => locations.set(name, 0x200 + bytes.length);
  const emit = (...ops) => ops.forEach(op => bytes.push(op >> 8, op & 255));
  const address = (opcode, name) => { pending.push([bytes.length, opcode, name]); emit(0); };
  const jump = name => address(0x1000, name);
  emit(0x611d, 0x6400, 0x6505, 0x6606, 0x6804, 0x691c, 0x6a0f);
  mark("spawn");
  emit(0xc23f, 0x423f, 0x623d, 0x6309);
  mark("frame");
  emit(0x00e0, 0x8090); // Keep the paddle in V9 between frames.
  address(0xa000, "paddle");
  emit(0xd012);
  address(0xa000, "pulse");
  emit(0xd233, 0x3f01);
  jump("drawScore");
  emit(0x7401, 0x84a2, 0x6b03, 0xfb18);
  jump("spawn");
  mark("drawScore");
  emit(0xf429, 0x6c02, 0x6d01, 0xdcd5, 0xf815);
  mark("wait");
  emit(0xfb07, 0x3b00);
  jump("wait");
  emit(0xe5a1);
  jump("left");
  emit(0xe6a1);
  jump("right");
  jump("fall");
  mark("left");
  emit(0x3900, 0x79ff);
  jump("fall");
  mark("right");
  emit(0x3938, 0x7901);
  mark("fall");
  emit(0x7301, 0x331f);
  jump("frame");
  jump("spawn");
  mark("paddle");
  bytes.push(0x7e, 0xff);
  mark("pulse");
  bytes.push(0x40, 0xe0, 0x40);
  for (const [at, op, label] of pending) {
    const instruction = op | locations.get(label);
    bytes[at] = instruction >> 8;
    bytes[at + 1] = instruction & 255;
  }
  return Uint8Array.from(bytes);
}

if (typeof module === "object") module.exports = { Chip8, pulseRom };
