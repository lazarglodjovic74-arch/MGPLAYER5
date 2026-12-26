# MGPlayer5 Emulator

MGPlayer5 is an independent CHIP-8 interpreter and player. Open `index.html` in a modern web browser. All required files are included and gameplay works offline. ROM files are read on your device and are never sent to a server.

## Play

1. Select **Play built-in demo** to run the included original minigame, *Catch the Pulse*. Move with the left and right arrows or W and E.
2. Select **Open ROM** to load a CHIP-8 file you are allowed to use. Supported extensions are `.ch8`, `.chip8` and `.rom`. The maximum size is 3,584 bytes.
3. Use the labeled keypad or the keys `1234 QWER ASDF ZXCV`. The **Profile** control changes shift and memory-transfer behavior for older programs.

This version runs original CHIP-8 programs on a 64 × 32 display. It does not implement Super-CHIP, XO-CHIP, Android, PlayStation or Nintendo consoles. ROM compatibility varies.

## Development

`chip8.js` is the interpreter and includes the original demo ROM. Run `node test.cjs` to verify the CPU, graphics, keypad, timers and demo.
