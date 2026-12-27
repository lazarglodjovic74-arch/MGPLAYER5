"use strict";

const element = id => document.getElementById(id);
const image = element("android-screen");
const selector = element("android-device");
const token = location.pathname.split("/")[1];
const buttons = [...document.querySelectorAll("[data-android-key]")];
const keyNames = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", KeyW:"up", KeyA:"left", KeyS:"down", KeyD:"right", Enter: "enter", Escape: "back" };
let shown = true;
let imageUrl;
let screenGeneration = 0;
let inFlight = false;
let statusInFlight = false;
let press;
let lastDevice = "";
let previousGamepad = new Set();
let frameCount = 0;
let rateStarted = 0;

function message(text) { element("android-message").textContent = text; }

async function request(route, options = {}) {
  const response = await fetch(route, { ...options, cache: "no-store",
    headers: { "X-MGPlayer": token, ...options.headers } });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error);
  }
  return response;
}

function deviceRoute(route, serial = selector.value) { return "api/" + route + "?device=" + encodeURIComponent(serial); }

function cleanupScreen() {
  screenGeneration++;
  press = null;
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;
  image.removeAttribute("src");
  image.hidden = true;
  element("empty-screen").hidden = false;
  element("screen-fps").hidden = true;
  frameCount = 0;
  rateStarted = 0;
}

function controls(active) {
  element("install-apk").disabled = !active;
  element("play-store").disabled = !active;
  element("refresh-apps").disabled = !active;
  for (const button of buttons) button.disabled = !active;
}

async function updateApps() {
  const library = element("android-apps");
  const status = element("app-library-status");
  const serial = selector.value;
  library.replaceChildren();
  status.textContent = serial ? "Reading installed apps…" : "Connect an Android device to see its apps.";
  if (!serial) return;
  try {
    const { apps } = await (await request(deviceRoute("apps", serial))).json();
    if (serial !== selector.value) return;
    status.textContent = apps.length ? "Choose an app to open it here." : "Install an APK or open Google Play to add apps.";
    for (const name of apps) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.addEventListener("click", async () => {
        try {
          await request(deviceRoute("launch", serial), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ package: name }) });
          message("Opened " + name + ".");
        } catch (error) { message(error.message); }
      });
      library.append(button);
    }
  } catch (error) { if (serial === selector.value) status.textContent = error.message; }
}

async function updateStatus() {
  if (!shown || statusInFlight) return;
  statusInFlight = true;
  try {
    const status = await (await request("api/status")).json();
    if (status.devices.join("|") !== [...selector.options].map(option => option.value).filter(Boolean).join("|")) {
      const previous = selector.value;
      selector.replaceChildren(...(status.devices.length ? status.devices : [""]).map(serial => new Option(serial || "No device", serial)));
      if (status.devices.includes(previous)) selector.value = previous;
    }
    for (const option of selector.options) {
      if (!option.value) continue;
      const avd = status.deviceNames?.[option.value];
      if (avd) option.textContent = avd === "MGPlayer5_Play_API24" ? "MGPlayer5 Google Play" :
        avd === "MGPlayer5_API21" ? "MGPlayer5 Android" : avd;
    }
    if (selector.value !== lastDevice) { lastDevice = selector.value; cleanupScreen(); updateApps(); }
    selector.disabled = !status.devices.length;
    element("start-device").disabled = !status.configured || status.starting || !!selector.value;
    controls(!!selector.value);
    element("device-state").textContent = selector.value ? "Connected" : status.starting ? "Starting" : "Offline";
    if (!status.adb) message("Android Platform Tools are missing. See WINDOWS.md in the Windows package.");
    else if (!status.configured && !selector.value) message("Start your Android Studio virtual device, or configure one using WINDOWS.md.");
    else if (status.starting && !selector.value) message("Waiting for the virtual Android device to finish starting.");
  } catch (error) { message(error.message); }
  finally { statusInFlight = false; }
}

async function refreshScreen() {
  if (!shown || !selector.value || inFlight || document.hidden) return;
  inFlight = true;
  const serial = selector.value, generation = screenGeneration;
  try {
    const response = await request(deviceRoute("screen", serial));
    const blob = await response.blob();
    if (!shown || selector.value !== serial || generation !== screenGeneration) return;
    const previous = imageUrl;
    imageUrl = URL.createObjectURL(blob);
    image.src = imageUrl;
    image.hidden = false;
    element("empty-screen").hidden = true;
    if (previous) URL.revokeObjectURL(previous);
    const now = performance.now();
    if (!rateStarted) rateStarted = now;
    else frameCount++;
    if (now - rateStarted >= 1500) {
      element("screen-fps").textContent = (1000 * frameCount / (now - rateStarted)).toFixed(1) + " capture FPS";
      element("screen-fps").hidden = false;
      rateStarted = now;
      frameCount = 0;
    }
  } catch (error) {
    if (shown && generation === screenGeneration) message(error.message);
  } finally { inFlight = false; }
}

async function screenLoop() {
  const started = performance.now();
  await refreshScreen();
  const active = shown && selector.value && !document.hidden;
  setTimeout(screenLoop, active ? Math.max(0, 66 - (performance.now() - started)) : 240);
}

function position(event) {
  if (!image.naturalWidth || image.hidden) return null;
  const rect = image.getBoundingClientRect();
  const ratio = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const left = rect.left + (rect.width - image.naturalWidth * ratio) / 2;
  const top = rect.top + (rect.height - image.naturalHeight * ratio) / 2;
  const x = Math.min(image.naturalWidth - 1, Math.max(0, Math.floor((event.clientX - left) / ratio)));
  const y = Math.min(image.naturalHeight - 1, Math.max(0, Math.floor((event.clientY - top) / ratio)));
  return { x, y };
}

async function sendInput(action) {
  if (!shown || !selector.value) return;
  try {
    await request(deviceRoute("input"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
  } catch (error) { message(error.message); }
}

image.addEventListener("pointerdown", event => {
  if (event.button !== 0 || press) return;
  const from = position(event);
  if (!from) return;
  image.setPointerCapture(event.pointerId);
  press = { id: event.pointerId, serial: selector.value, from, time: performance.now() };
});
image.addEventListener("pointerup", event => {
  if (!press || press.id !== event.pointerId) return;
  const previous = press;
  press = null;
  const to = position(event);
  if (!to || previous.serial !== selector.value) return;
  const { x, y } = previous.from;
  if (Math.hypot(to.x - x, to.y - y) < 12) sendInput({ type: "tap", x, y });
  else sendInput({ type: "swipe", x, y, toX: to.x, toY: to.y, ms: Math.round(performance.now() - previous.time) });
});
image.addEventListener("pointercancel", () => { press = null; });
for (const button of buttons) button.addEventListener("click", () => sendInput({ type: "key", key: button.dataset.androidKey }));
window.addEventListener("keydown", event => {
  if (!shown || !selector.value || event.repeat || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|SELECT|BUTTON)$/.test(event.target.tagName)) return;
  if (!Object.hasOwn(keyNames, event.code)) return;
  event.preventDefault();
  sendInput({ type: "key", key: keyNames[event.code] });
});
selector.addEventListener("change", () => { lastDevice = selector.value; cleanupScreen(); updateApps(); refreshScreen(); });
element("refresh-apps").addEventListener("click", updateApps);
element("start-device").addEventListener("click", async () => {
  try {
    await request("api/start", { method: "POST" });
    message("Waiting for Android to start.");
    updateStatus();
  } catch (error) { message(error.message); }
});
element("install-apk").addEventListener("click", () => element("apk").click());
element("play-store").addEventListener("click", async () => {
  try {
    const { device } = await (await request(deviceRoute("play-store"), { method: "POST" })).json();
    if (device && device !== selector.value) {
      await updateStatus();
      if ([...selector.options].some(option => option.value === device)) {
        selector.value = device;
        selector.dispatchEvent(new Event("change"));
      }
    }
    message("Google Play opened on the Android device.");
  } catch (error) { message(error.message); }
});
element("apk").addEventListener("change", async () => {
  const picker = element("apk");
  const file = picker.files[0];
  if (!file) return;
  picker.value = "";
  if (!file.name.toLowerCase().endsWith(".apk") || !file.size || file.size > 256 * 1024 * 1024) {
    return message("Choose an APK smaller than 256 MB.");
  }
  try {
    message("Installing " + file.name + "…");
    await request(deviceRoute("install"), { method: "POST", headers: { "Content-Type": "application/vnd.android.package-archive" }, body: file });
    message("Installed. Open the app from the list.");
    updateApps();
  } catch (error) { message(error.message); }
});

function selectPlatform(platform) {
  const android = platform === "android";
  const retroSelected = platform === "retro";
  if (shown && !android) cleanupScreen();
  shown = android;
  element("android-panel").hidden = !android;
  element("console-panel").hidden = platform !== "console";
  const retro = element("retro-panel");
  retro.hidden = !retroSelected;
  if (!retroSelected) retro.removeAttribute("src");
  else if (!retro.hasAttribute("src")) retro.src = "index.html";
  if (android) updateStatus();
  element("android-tab").setAttribute("aria-pressed", String(android));
  element("retro-tab").setAttribute("aria-pressed", String(retroSelected));
  element("console-tab").setAttribute("aria-pressed", String(platform === "console"));
}

function pollAndroidGamepad() {
  const next = shown && selector.value && !document.hidden ? connectedGamepadButtons() : new Set();
  for (const key of next) {
    if (!previousGamepad.has(key)) sendInput({ type: "key", key });
  }
  previousGamepad = next;
}
for (const platform of ["android", "retro", "console"])
  element(platform + "-tab").addEventListener("click", () => selectPlatform(platform));
setInterval(updateStatus, 1600);
setInterval(pollAndroidGamepad, 32);
updateStatus();
screenLoop();
