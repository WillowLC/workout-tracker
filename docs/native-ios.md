# Jim for iPhone (native app)

The App Store version of Jim is the same web app, wrapped by [Capacitor](https://capacitorjs.com) 8 in a native iOS project (`ios/`). Everything in `src/` runs in both. The code that differs is behind `IS_NATIVE` (`src/platform/native.ts`) and loads only in the app.

## What is different in the app

| | Web app (GitHub Pages) | iPhone app |
|---|---|---|
| Updates | Service worker, "Update available" banner | The App Store. No service worker, no update banner |
| Storage safety | `navigator.storage.persist()` | **Automatic backups**: one full JSON backup per day for the last 7 days, in Documents/Automatic backups (Files app, On My iPhone, Jim). If Jim starts with no workouts while a backup has some, it offers to restore it. An empty database never overwrites a backup that has workouts. Reset all data deletes them too. |
| Export JSON / CSV, share recap | Browser download, Web Share | iOS share sheet (Save to Files, AirDrop, Mail...) |
| Haptics | Vibration API, iOS switch workaround | Real iOS haptics |
| Rest timer | Alert only while Jim is open | Also a local notification, so it fires with the phone locked |
| Install hint | Shown | Hidden |

Why automatic backups: iOS can clear a web view's IndexedDB when the phone is low on space, and WebKit has had bugs that drop the IndexedDB connection (WebKit bugs 273827, 277615). The daily file is the safety net. Moving storage to SQLite is the stronger fix if this ever proves not enough.

## Build and run

Needs a Mac with **Xcode** (free, from the Mac App Store). Node 22 is fine: Capacitor 8 needs Node 22 or later, and Capacitor 9 needs Node 24.

```bash
npm run ios:sync   # build the web app (base path /) and copy it into ios/
npm run ios:open   # open the project in Xcode
```

In Xcode, choose an iPhone simulator and press Run. To run on your own iPhone, plug it in, select it, and under Signing & Capabilities pick your team. A free Apple ID works for your own phone, with a 7-day signature. TestFlight and the App Store need the paid Apple Developer Program.

Run `npm run ios:sync` again after every web change.

## Settings in the project

- Bundle ID `app.jimlog.ios` (`capacitor.config.ts` and the Xcode project) is a placeholder. You can change it until the app record exists in App Store Connect, and not after.
- Home-screen name: **Jim** (`CFBundleDisplayName`). The App Store name can be longer, for example "Jim: Workout Log".
- iPhone only, portrait only, iOS 17 or later.
- `UIFileSharingEnabled` and `LSSupportsOpeningDocumentsInPlace` make the automatic backups visible in the Files app.
- `ITSAppUsesNonExemptEncryption` is false: Jim only uses the system's standard encryption, so no export compliance paperwork.
- The icon and launch images come from `npm run icons` (the same wordmark as the web icons).

## Not done yet (needs Xcode or an Apple account)

- Build and run once in the simulator and on a real iPhone. Check the restore offer, share sheet, haptics and rest notification.
- Apple Health (writing workouts, reading bodyweight) needs the HealthKit capability, a paid developer account and a device to test.
- Signing, TestFlight, App Store Connect: see `docs/app-store/`.
