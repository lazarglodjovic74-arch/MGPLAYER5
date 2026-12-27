"use strict";

const { createServer } = require("node:http");
const { randomBytes } = require("node:crypto");
const { execFile, spawn } = require("node:child_process");
const { existsSync, createWriteStream } = require("node:fs");
const { readFile, mkdtemp, rm, rmdir } = require("node:fs/promises");
const { join, isAbsolute } = require("node:path");
const { tmpdir } = require("node:os");
const { pipeline } = require("node:stream/promises");
const { promisify } = require("node:util");
const { androidTextKeys } = require("./android-keyboard.js");
const run = promisify(execFile);
const MAX_APK = 256 * 1024 * 1024;
const allowedDevices = /^emulator-[0-9]{4,5}$/;
const androidPackage = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const actionKeys = { back: "4", home: "3", apps: "187", up: "19", down: "20", left: "21", right: "22", enter: "23", south: "96", east: "97", start: "108", select: "109" };
const assets = {
  "": "text/html; charset=utf-8", "windows.html": "text/html; charset=utf-8", "index.html": "text/html; charset=utf-8",
  "console.css": "text/css; charset=utf-8", "android.css": "text/css; charset=utf-8", "mg.png": "image/png",
  "chip8.js": "text/javascript; charset=utf-8", "console.js": "text/javascript; charset=utf-8",
  "nes-demo.js": "text/javascript; charset=utf-8", "jsnes.min.js": "text/javascript; charset=utf-8",
  "android.js": "text/javascript; charset=utf-8", "gamepad-input.js": "text/javascript; charset=utf-8",
  "android-keyboard.js": "text/javascript; charset=utf-8",
  "console-hub.css": "text/css; charset=utf-8", "console-hub.js": "text/javascript; charset=utf-8"
};

function findAdb(config) {
  const candidates = [config.adb, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Android", "Sdk")];
  for (const path of candidates) {
    if (!path || !isAbsolute(path)) continue;
    const file = /adb\.exe$/i.test(path) ? path : join(path, "platform-tools", "adb.exe");
    if (existsSync(file)) return file;
  }
  return null;
}

function json(reply, status, result) {
  reply.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  reply.end(JSON.stringify(result));
}

async function readAction(request) {
  let raw = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 1024) throw new Error("Invalid control request.");
  }
  return JSON.parse(raw);
}

function coordinates(values) {
  if (!values.every(value => Number.isInteger(value) && value >= 0 && value <= 8192)) throw new Error("Invalid touch coordinates.");
  return values.map(String);
}

function controllerArgs(action) {
  if (action.type === "tap") return ["tap", ...coordinates([action.x, action.y])];
  if (action.type === "swipe") return ["swipe", ...coordinates([action.x, action.y, action.toX, action.toY, Math.min(700, Math.max(85, action.ms))])];
  if (action.type === "key" && Object.hasOwn(actionKeys, action.key)) return ["keyevent", actionKeys[action.key]];
  throw new Error("Unsupported control.");
}

const androidEditingKeys = { 1: 111, 14: 67, 15: 61, 28: 66, 57: 62, 102: 122, 103: 19, 105: 21, 106: 22, 107: 123, 108: 20, 111: 112 };

function keyboardCommand(action) {
  if (!Number.isInteger(action.code) || typeof action.shift !== "boolean") throw new Error("Unsupported Android typing key.");
  const char = androidTextKeys.get(`${action.code}:${action.shift}`);
  if (char) return `input text '${char === "'" ? "'\\''" : char}'`;
  if (!action.shift && Object.hasOwn(androidEditingKeys, action.code)) return `input keyevent ${androidEditingKeys[action.code]}`;
  throw new Error("Unsupported Android typing key.");
}

function createDesktop(config = {}) {
  const token = randomBytes(24).toString("hex");
  const prefix = "/" + token + "/";
  const adb = findAdb(config);
  let emulator;
  let installPending = false;
  const deviceNames = new Map();
  const settings = config.avd && config.emulator && config.sdk && config.avdHome &&
    [config.emulator, config.sdk, config.avdHome].every(isAbsolute) && /^[-_a-zA-Z0-9]+$/.test(config.avd) && existsSync(config.emulator);

  function adbCommand(args, options = {}) {
    if (!adb) throw new Error("Android Platform Tools (adb.exe) are missing. See WINDOWS.md.");
    return run(adb, args, { windowsHide: true, timeout: 10000, maxBuffer: 18 * 1024 * 1024, ...options });
  }

  async function devices() {
    if (!adb) return [];
    const { stdout } = await adbCommand(["devices"]);
    return stdout.split(/\r?\n/).map(line => line.trim().split(/\s+/))
      .filter(([serial, state]) => state === "device" && allowedDevices.test(serial))
      .map(([serial]) => serial);
  }

  async function identifyDevices(connected) {
    for (const name of deviceNames.keys()) if (!connected.includes(name)) deviceNames.delete(name);
    await Promise.all(connected.map(async serial => {
      if (deviceNames.has(serial)) return;
      try {
        const { stdout } = await adbCommand(["-s", serial, "emu", "avd", "name"], { timeout: 3000 });
        const label = stdout.split(/\r?\n/)[0].trim();
        if (/^[A-Za-z0-9_. -]{1,80}$/.test(label) && label !== "OK") deviceNames.set(serial, label);
      } catch { /* Keep the serial as a label if the device console is unavailable. */ }
    }));
    return Object.fromEntries(deviceNames);
  }

  async function installedApps(serial) {
    const { stdout } = await adbCommand(["-s", serial, "shell", "pm", "list", "packages", "-3"]);
    const packages = stdout.split(/\r?\n/).map(line => line.trim().replace(/^package:/, ""))
      .filter(name => androidPackage.test(name)).sort();
    if (!packages.length) return packages;
    try {
      const result = await adbCommand(["-s", serial, "shell", "cmd", "package", "query-activities",
        "--brief", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER"]);
      const launchable = new Set(result.stdout.split(/\r?\n/).map(line => line.trim().split("/")[0]).filter(name => androidPackage.test(name)));
      return launchable.size ? packages.filter(name => launchable.has(name)) : packages;
    } catch { return packages; }
  }

  async function playDevice(connected, preferred, configured, product) {
    const ordered = [...new Set([preferred, configured, ...connected])].filter(device => connected.includes(device));
    for (const serial of ordered) {
      if (product === "roblox") {
        const { stdout } = await adbCommand(["-s", serial, "shell", "getprop", "ro.build.version.sdk"]);
        if (Number(stdout.trim()) < 26) continue;
      }
      const { stdout } = await adbCommand(["-s", serial, "shell", "pm", "path", "com.android.vending"]).catch(error => {
        if (error.code === 1) return { stdout: "" };
        throw error;
      });
      if (stdout.includes("package:")) return serial;
    }
    return null;
  }

  function startConfiguredDevice() {
    if (!settings || !adb) return false;
    if (!emulator) {
      const gpu = config.gpu === "host" ? "host" : "swiftshader_indirect";
      emulator = spawn(config.emulator, ["-avd", config.avd, "-no-window", "-no-snapshot", "-gpu", gpu, "-no-audio"], {
        windowsHide: true, stdio: "ignore", env: { ...process.env, ANDROID_HOME: config.sdk, ANDROID_AVD_HOME: config.avdHome }
      });
      emulator.once("error", () => { emulator = null; });
      emulator.once("exit", () => { emulator = null; });
    }
    return true;
  }

  async function openPlayStore(preferred, product, allowStart, reply) {
    const connected = await devices();
    const names = await identifyDevices(connected);
    const configured = connected.find(serial => names[serial] === config.avd);
    const target = await playDevice(connected, preferred, configured, product);
    if (!target) {
      if (configured) {
        const { stdout } = await adbCommand(["-s", configured, "shell", "getprop", "sys.boot_completed"]);
        if (stdout.trim() !== "1") return json(reply, 202, { pending: true });
      } else if (emulator || (allowStart && startConfiguredDevice())) {
        return json(reply, 202, { pending: true });
      }
      const error = product === "roblox" ? "Roblox needs a Google Play device running Android 8 or newer." :
        "Google Play needs an Android virtual device with a Google Play system image.";
      return json(reply, 400, { error });
    }
    const args = product === "roblox"
      ? ["-a", "android.intent.action.VIEW", "-d", "'market://details?id=com.roblox.client'"]
      : ["-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER"];
    const result = await adbCommand(["-s", target, "shell", "am", "start", ...args, "-p", "com.android.vending"]);
    if (/Error|unable to resolve/i.test(result.stdout)) throw new Error("The local Google Play app could not open.");
    return json(reply, 200, { ok: true, device: target });
  }

  async function install(request, serial) {
    const length = Number(request.headers["content-length"]);
    if (!Number.isInteger(length) || length < 1 || length > MAX_APK) {
      throw new Error("Choose an APK smaller than 256 MB.");
    }
    if (installPending) throw new Error("An APK is already being installed.");
    installPending = true;
    let folder;
    try {
      folder = await mkdtemp(join(tmpdir(), "mgplayer5-apk-"));
      const file = join(folder, "game.apk");
      await pipeline(request, createWriteStream(file, { flags: "wx" }));
      const { stdout } = await adbCommand(["-s", serial, "install", file], { timeout: 180000 });
      if (!/^Success\s*$/mi.test(stdout)) throw new Error("Android did not install the APK.");
    } finally {
      installPending = false;
      if (folder) {
        await rm(join(folder, "game.apk"), { force: true });
        await rmdir(folder);
      }
    }
  }

  const server = createServer(async (request, reply) => {
    const host = "127.0.0.1:" + server.address().port;
    reply.setHeader("Cache-Control", "no-store");
    reply.setHeader("Referrer-Policy", "no-referrer");
    reply.setHeader("X-Content-Type-Options", "nosniff");
    reply.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; img-src 'self' blob:; object-src 'none'; frame-src 'self'");
    if (request.headers.host !== host || !request.url.startsWith(prefix)) return json(reply, 404, { error: "Not found." });
    const url = new URL(request.url, "http://" + host);
    const route = url.pathname.slice(prefix.length);
    const isPost = request.method === "POST";
    if (isPost && (request.headers.origin !== "http://" + host || request.headers["x-mgplayer"] !== token))
      return json(reply, 403, { error: "Invalid local request." });
    try {
      if (request.method === "GET" && Object.hasOwn(assets, route)) {
        const data = await readFile(join(__dirname, route || "windows.html"));
        reply.writeHead(200, { "Content-Type": assets[route] });
        return reply.end(data);
      }
      if (request.method === "GET" && route === "api/status") {
        const connected = await devices();
        const names = await identifyDevices(connected);
        const configuredDevice = connected.find(serial => names[serial] === config.avd) || null;
        return json(reply, 200, { adb: Boolean(adb), configured: Boolean(settings), configuredDevice,
          devices: connected, deviceNames: names, starting: Boolean(emulator) && !configuredDevice });
      }
      if (isPost && route === "api/start") {
        if (!settings) throw new Error("Set up an Android virtual device first. See WINDOWS.md.");
        if ((await devices()).length) return json(reply, 200, { started: false });
        return json(reply, 200, { started: startConfiguredDevice() });
      }
      const serial = url.searchParams.get("device");
      if (isPost && route === "api/play-store") {
        if (serial && !allowedDevices.test(serial)) return json(reply, 400, { error: "Choose a local Android emulator." });
        const product = url.searchParams.get("product");
        if (product && product !== "roblox") return json(reply, 400, { error: "This Play Store listing is unavailable." });
        return await openPlayStore(serial, product, url.searchParams.get("start") !== "no", reply);
      }
      if (!serial || !allowedDevices.test(serial)) return json(reply, 400, { error: "Choose a local Android emulator." });
      if (request.method === "GET" && route === "api/apps") {
        return json(reply, 200, { apps: await installedApps(serial) });
      }
      if (request.method === "GET" && route === "api/screen") {
        const { stdout } = await adbCommand(["-s", serial, "exec-out", "screencap", "-p"], { encoding: "buffer" });
        if (!stdout.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error("Android display has not started yet.");
        reply.writeHead(200, { "Content-Type": "image/png" });
        return reply.end(stdout);
      }
      if (isPost && route === "api/input") {
        const action = await readAction(request);
        if (action.type === "typing") {
          const command = keyboardCommand(action);
          // Keep typed characters out of process arguments and error messages.
          const result = adbCommand(["-s", serial, "shell", "-T"]);
          result.child.stdin.on("error", () => {});
          result.child.stdin.end(command + "\nexit $?\n");
          await result.catch(() => { throw new Error("Android did not accept the keyboard event."); });
        } else {
          await adbCommand(["-s", serial, "shell", "input", ...controllerArgs(action)]);
        }
        return json(reply, 200, { ok: true });
      }
      if (isPost && route === "api/install") {
        await install(request, serial);
        return json(reply, 200, { ok: true });
      }
      if (isPost && route === "api/launch") {
        const action = await readAction(request);
        if (typeof action.package !== "string" || !androidPackage.test(action.package)
          || !(await installedApps(serial)).includes(action.package)) return json(reply, 400, { error: "Choose an app installed on this device." });
        const { stdout } = await adbCommand(["-s", serial, "shell", "monkey", "-p", action.package, "-c", "android.intent.category.LAUNCHER", "1"]);
        if (!/Events injected: 1/.test(stdout)) throw new Error("This Android app has no launchable activity.");
        return json(reply, 200, { ok: true });
      }
      return json(reply, 404, { error: "Not found." });
    } catch (error) {
      return json(reply, 400, { error: error.stderr ? "Android is still starting, disconnected, or could not complete the action." : error.message });
    }
  });
  server.requestTimeout = 200000;
  server.once("close", () => { if (emulator) emulator.kill(); });
  return { server, prefix };
}

async function main() {
  const configFile = join(__dirname, "android-runtime.json");
  const config = existsSync(configFile) ? JSON.parse(await readFile(configFile, "utf8")) : {};
  const { server, prefix } = createDesktop(config);
  server.listen(0, "127.0.0.1", () => {
    const url = "http://127.0.0.1:" + server.address().port + prefix;
    if (process.argv.includes("--no-browser")) { console.log(url); return; }
    const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles].filter(Boolean);
    const edge = roots.map(root => join(root, "Microsoft", "Edge", "Application", "msedge.exe")).find(existsSync);
    if (!edge) { console.log("Open MGPlayer5 at " + url); return; }
    const profile = join(process.env.LOCALAPPDATA || tmpdir(), "MGPlayer5", "WindowsProfile");
    let idleTimer;
    const browser = spawn(edge, ["--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--app=" + url], { stdio: "ignore" });
    browser.once("error", () => console.log("Open MGPlayer5 at " + url));
    browser.once("exit", () => {
      // Edge can hand off to another MGPlayer5 window. Give the new window time to connect.
      idleTimer = setTimeout(() => server.close(), 120000);
    });
    server.on("request", () => { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } });
  });
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { createDesktop, controllerArgs, keyboardCommand };
