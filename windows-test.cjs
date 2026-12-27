"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createDesktop, controllerArgs, keyboardCommand } = require("./mgplayer5-windows.cjs");
const { androidTypingKey } = require("./android-keyboard.js");

async function main() {
  assert.deepEqual(controllerArgs({ type: "tap", x: 10, y: 27 }), ["tap", "10", "27"]);
  assert.deepEqual(controllerArgs({ type: "key", key: "home" }), ["keyevent", "3"]);
  assert.deepEqual(controllerArgs({ type: "key", key: "south" }), ["keyevent", "96"]);
  assert.deepEqual(androidTypingKey("@"), { code: 3, shift: true });
  assert.deepEqual(androidTypingKey("a"), { code: 30, shift: false });
  assert.deepEqual(androidTypingKey("Backspace"), { code: 14, shift: false });
  assert.equal(androidTypingKey("Control"), null);
  assert.equal(keyboardCommand({ code: 3, shift: true }), "input text '@'");
  assert.equal(keyboardCommand({ code: 14, shift: false }), "input keyevent 67");
  assert.throws(() => keyboardCommand({ code: "1:3:1", shift: true }), /Unsupported/);
  assert.throws(() => controllerArgs({ type: "tap", x: "$(command)", y: 0 }), /Invalid touch/);
  assert.throws(() => controllerArgs({ type: "key", key: "constructor" }), /Unsupported control/);
  const desktop = createDesktop();
  desktop.server.listen(0, "127.0.0.1");
  await once(desktop.server, "listening");
  const host = "http://127.0.0.1:" + desktop.server.address().port;
  const base = host + desktop.prefix;
  try {
    const home = await fetch(base);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /Device screen/);
    assert.match(html, /data-console="ps4"/);
    assert.match(html, /data-console="xbox"/);
    assert.match(html, /id="roblox-store"/);
    const retro = await fetch(base + "index.html");
    assert.equal(retro.status, 200);
    assert.match(retro.headers.get("content-security-policy"), /frame-ancestors 'self'/);
    assert.equal((await fetch(host + "/api/status")).status, 404);
    assert.equal((await fetch(base + "gamepad-input.js")).status, 200);
    assert.equal((await fetch(base + "android-keyboard.js")).status, 200);
    assert.equal((await fetch(base + "console-hub.js")).status, 200);
    assert.equal((await fetch(base + "console-hub.css")).status, 200);
    assert.equal((await fetch(base + "api/input?device=emulator-5554", {
      method: "POST", headers: { Origin: "https://invalid.example", "X-MGPlayer": desktop.prefix.split("/")[1] }, body: "{}"
    })).status, 403);
    assert.equal((await fetch(base + "api/play-store?device=emulator-5554", { method: "POST" })).status, 403);
    const token = desktop.prefix.split("/")[1];
    const headers = { Origin: host, "X-MGPlayer": token };
    const externalStore = await fetch(base + "api/play-store?product=https%3A%2F%2Fexample.com", { method: "POST", headers });
    assert.equal(externalStore.status, 400);
    assert.match((await externalStore.json()).error, /listing is unavailable/);
    assert.equal((await fetch(base + "api/screen?device=USB_DEVICE")).status, 400);
    const info = await (await fetch(base + "api/status")).json();
    assert.ok(Array.isArray(info.devices));
  } finally { desktop.server.close(); }
  console.log("PASS: desktop assets, same-origin controls, loopback token, device validation and ADB request validation.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
