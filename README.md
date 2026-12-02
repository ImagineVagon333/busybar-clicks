# Clicks

A tiny JS app for [BUSY Bar](https://busy.app): it counts button presses.

App id: `app.imaginevagon333.clicks`

## Controls

| Button | Action |
|---|---|
| OK (short press) | +1 |
| Start (short press) | +1 |
| Back (short press) | leave the app |
| Back (long hold) | force quit (handled by the firmware) |

The count lives while the app runs and starts from zero on the next launch. The app has no settings.

## Requirements

- Node.js 24 (`nvm use`); Node 26 is not supported yet
- BUSY Bar with HTTP API 27.16.0 or newer, connected over USB (or the [emulator](https://github.com/busy-app/busybar-emulator))

## Build and install

```bash
npm install
npm run build          # -> dist/app.imaginevagon333.clicks.tgz
npm run app:install
npm run app:run
```

On Windows run the build from PowerShell or cmd, not Git Bash.

The package can also be installed by hand: http://10.0.4.20 → Apps → Add app.

## Type check

```bash
npm run typecheck
```

## License

MIT
