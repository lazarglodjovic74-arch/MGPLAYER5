# MGPlayer5 Emulator

MGPlayer5 is an offline CHIP-8 and Nintendo Entertainment System (NES) player. Open `index.html` in a modern web browser. All required files are included. ROM files are read on your device and are never sent to a server.

On Windows, `Start-MGPlayer5-Windows.cmd` opens the local desktop edition. It can display and control an Android Studio virtual device through ADB, and it includes the NES and CHIP-8 player in the same window. See [Windows setup](WINDOWS.md) for requirements and instructions.

## Play

1. Select **CHIP-8 demo** for *Catch the Pulse* or **NES demo** for *Color Courier*. Both built-in games are original.
2. Select **Open ROM** to load an uncompressed NES file (`.nes`, up to 8 MB) or a CHIP-8 file (`.ch8`, `.chip8` or `.rom`, up to 3,584 bytes) that you have permission to use.
3. Use the displayed keypad or controller. For NES, move with WASD, arrows, or a compatible Xbox-style controller. Use X and Z for the NES buttons, Enter for Start and Shift for Select. For CHIP-8, use `1234 QWER ASDF ZXCV`. The CHIP-8 **Profile** setting changes shift and memory-transfer behavior.

The web player supports compatible NES cartridges and original CHIP-8. Android uses the Windows companion with a local virtual device. PlayStation and Nintendo Switch are outside the scope of this release. Compatibility varies by ROM or Android app.

## Development

`chip8.js` contains the original CHIP-8 interpreter and its demo. `nes-demo.js` builds the original NES demo cartridge. Run `node test.cjs` to verify both cores and both demos.

NES emulation uses [JSNES 3.1.0](https://github.com/bfirsh/jsnes). The bundled library is covered by the Apache License 2.0 in `JSNES-LICENSE.txt`.
