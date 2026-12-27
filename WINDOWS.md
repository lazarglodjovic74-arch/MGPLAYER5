# MGPlayer5 for Windows

Double-click `Start-MGPlayer5-Windows.cmd` with Node.js 22 or later installed. MGPlayer5 opens its own window using the installed Microsoft Edge runtime. The Windows companion is a local app and listens only on loopback.

## Android

1. Install Android SDK Platform Tools and Android Emulator from Android Studio, then create and start a local Android virtual device in Android Studio. MGPlayer5 detects Android Emulator devices reported by ADB. If your SDK lives outside its default path, set `ANDROID_HOME` or point `adb` in the local config to your `adb.exe`.
2. Open MGPlayer5 and select **Android**. Pick the emulator from **Connected virtual device** if multiple emulators are running.
3. Use **Install APK** for a compatible APK you are allowed to install. Open it from **Installed apps** without leaving MGPlayer5. Tap or drag the screen using your mouse or touch. Arrow keys and Enter work in apps that support Android navigation keys.
4. **Google Play** opens the store within the Android screen and selects a connected device that includes Play Store. Catalog access and available games depend on the device, region and account.

WASD and compatible Xbox-style controllers send navigation and gamepad button events to Android. This works with apps that accept those inputs. NES supports held directions and buttons on the same controller.

For **Start Android** inside MGPlayer5, create `android-runtime.json` next to the launcher with the local paths and name of an existing AVD:

```json
{
  "adb": "C:/Example/Android/Sdk/platform-tools/adb.exe",
  "emulator": "C:/Example/Android/Sdk/emulator/emulator.exe",
  "sdk": "C:/Example/Android/Sdk",
  "avdHome": "C:/Example/Android/avd",
  "avd": "Your_AVD_Name"
}
```

This player displays Android frames and sends touch controls via ADB. It does not mirror Android audio, and its refresh rate is limited by screen-capture speed. Android architecture and device compatibility still apply. The SDK, Android system images, APKs and local device settings are not part of the ZIP or public repository.

## NES and CHIP-8

Open **NES & CHIP-8** in the same window, or open `index.html` directly. Both cores work without the Windows companion.

## Console profiles

Select **Consoles** for the separate PS4, PS5, Switch and Xbox menus. **Input test** shows WASD, arrow keys and standard controller button activity. **Mouse test** displays pointer position and clicks. These profiles provide input diagnostics. Game engines and console storefronts are unavailable in these profiles.
