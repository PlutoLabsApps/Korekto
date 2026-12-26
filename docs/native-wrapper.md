# Native wrapper (Capacitor) — development builds only

Korekto ships as a Nuxt 4 web application and an installable PWA (see
`public/manifest.webmanifest` and `app/app.vue`). It does **not** ship a native
Android or iOS wrapper: there is no Capacitor dependency, no
`capacitor.config.*`, and no generated `android/` or `ios/` project in this
repository.

This document describes how to create a throwaway Capacitor shell locally so
the app can be exercised on a phone or emulator during development. It covers
**development builds only**. Production signing, Play Store / App Store
submission, and pointing a wrapper at production are out of scope.

> **Status: UNVERIFIED.** No step below has been executed in this
> environment: there is no Android SDK, Android Studio, Xcode, or physical
> device here, and the wrapper tooling is not installed. Treat every command
> as a starting point to confirm against the current Capacitor and platform
> documentation before relying on it. The only verified part is the PWA
> manifest itself — see [Verifying the PWA surface](#verifying-the-pwa-surface).

## Why a remote-server shell

Korekto is a server-rendered Nuxt app: pages, authentication, grading, OCR,
and file storage all run through `server/` and a PostgreSQL database. A
bundled static export (`nuxt generate`) would drop the API and server
rendering, so a wrapper that ships a local copy of the web bundle is not a
viable development target.

Development wrappers therefore load the app from a running dev server over
the network (`server.url` in the Capacitor config). That keeps the wrapper a
thin shell: no app code is duplicated, and the shell always shows the current
`npm run dev` build.

## Safety rules

- Use a **local dev server only** — never production, and never the
  development-stack deployment (`https://dev.korekto.plutolabs.app` or any
  other deployed host).
- Use a **debug build only**. Do not create signing keys, provisioning
  profiles, or release archives; those belong to the release process (T20),
  not to this procedure.
- Do the setup in a **separate, throwaway clone** of the repository. The
  generated `android/`, `ios/`, `capacitor.config.*`, and any installed
  Capacitor packages must not be committed to `main` or `development`.
  Delete the clone when the session ends.
- Keep secrets out of the wrapper: the dev server is configured through the
  usual local environment (see `docs/deployment.md` and `.env.example`), never
  through wrapper config files that might be shared.

## Prerequisites

- Node.js 22+ and the repository dependencies installed (`npm ci`).
- PostgreSQL for local development: `docker compose up -d db`.
- Android: Android Studio with an Android SDK and an emulator image, or a
  physical Android device with USB debugging enabled.
- iOS: a Mac with Xcode and the iOS simulator. iOS builds cannot run on
  Linux or Windows.

## 1. Start the dev server for device access

The dev server must be reachable from the device or emulator:

```bash
docker compose up -d db
NUXT_HOST=0.0.0.0 NUXT_PORT=3000 npm run dev
```

Then confirm the app loads from the machine's LAN address, e.g.
`http://192.168.1.10:3000` — find the address with `ip addr` (Linux) or
`ifconfig` (macOS). Browsers on the same LAN should reach it; if they cannot,
check the firewall before continuing.

Use the address the target actually needs:

| Target                  | `server.url` to use                                         |
| ----------------------- | ----------------------------------------------------------- |
| Android emulator        | `http://10.0.2.2:3000` (emulator alias for the host)        |
| Physical Android device | `http://<LAN IP of the dev machine>:3000`                   |
| iOS simulator           | `http://localhost:3000` (simulator shares the host network) |
| Physical iOS device     | `http://<LAN IP of the dev machine>:3000`                   |

Do not use `https://` or any deployed host. Plain `http://` on a trusted LAN
is expected for development; Capacitor needs cleartext allowed for the dev
URL (`cleartext: true` in the Capacitor server config), which is another
reason the wrapper must never be pointed at production.

## 2. Create the wrapper (throwaway clone only)

In the throwaway clone, install the Capacitor tooling and initialise a shell
that loads the dev server:

```bash
npm i -D @capacitor/cli @capacitor/core
npx cap init "Korekto (dev)" app.korekto.dev --web-dir=dist
```

Then edit `capacitor.config.ts` to add the dev-server URL for the target
above, e.g.:

```ts
server: {
  url: 'http://10.0.2.2:3000',
  cleartext: true,
},
```

`app.korekto.dev` is a development-only application ID; do not reuse a
production bundle ID. The `dist` web directory is a placeholder — the shell
loads remotely, so no web bundle is synced into the native project.

## 3. Android (UNVERIFIED)

```bash
npm i -D @capacitor/android
npx cap add android
npx cap sync android
```

Open `android/` in Android Studio and run the app on an emulator or a
physical device with USB debugging enabled. Android Studio builds a debug
APK; install it only on your own test device.

Do not configure a release keystore, app signing, or Play Console upload in
this flow. If the app fails to load, first check that the emulator can reach
`http://10.0.2.2:3000` (browse to it from the emulator) and that the dev
server is still running.

## 4. iOS (UNVERIFIED)

On a Mac with Xcode:

```bash
npm i -D @capacitor/ios
npx cap add ios
npx cap sync ios
```

Open `ios/App/App.xcworkspace` in Xcode and run the app in the iOS
simulator. For a physical device, use the LAN-IP URL from the table above
and your own development signing identity — no App Store provisioning,
distribution certificates, or archive/upload steps are part of this
procedure.

If the simulator shows a blank page, check that the dev server is reachable
at `http://localhost:3000` from the host and that the Capacitor server URL
matches the target in the table.

## Verifying the PWA surface

The PWA part of this work is verifiable without any native tooling. With a
dev server or a production build running, the following must succeed:

```bash
curl -fsS http://localhost:3000/manifest.webmanifest
curl -fsSI http://localhost:3000/icons/icon-512.png
curl -fsSI http://localhost:3000/icons/icon-192.png
curl -fsSI http://localhost:3000/icons/apple-touch-icon.png
```

The manifest must name `Korekto`, declare `start_url`/`scope` of `/`,
`display: standalone`, and 192/512 icons including a maskable 512 icon. The
unit tests in `tests/unit/pwa-manifest.test.ts` enforce the same checks
against the committed files, and `npm run build` copies `public/` into
`.output/public/`, so a built artifact can be checked the same way.

Installing the PWA from a browser (Chrome's install prompt, iOS "Add to
Home Screen") is a browser-side flow driven by that manifest and the head
metadata in `app/app.vue`; it was not exercised in an interactive browser
session for this change.

## Cleanup

Delete the throwaway clone, including `android/`, `ios/`, and
`capacitor.config.*`. Nothing from the wrapper setup belongs in a pull
request against this repository; changes to the web app itself are made in
`app/` and verified through the normal gates.
