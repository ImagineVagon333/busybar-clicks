# Clicks

A tiny JS app for [BUSY Bar](https://busy.app): it counts button presses, with red flashes, fireworks, a boost meter and an easter egg.

App id: `app.imaginevagon333.clicks`

## Controls

| Button | Action |
|---|---|
| OK (short press) | +1 |
| Start (short press) | +1 |
| Back (short press) | leave the app |
| Back (long hold) | force quit (handled by the firmware) |

The count lives while the app runs and starts from zero on the next launch. The app has no settings.

## What happens on screen

- The number goes from cold blue to hot red as the count grows, and stays red from 100.
- Every 10th press flashes the screen red: a translucent red layer over everything that fades out in 0.4 s.
- Every 50th press also sets off a small firework, alternately on the left and on the right.
- Every 100th press is an easter egg: flames, a flashing count, `OOOOOO!`, the LED and a sound.
- Pressing fast fills a boost meter along the bottom edge (+10 per press, −30 per second); when it is full it reads `BOOST!`.

The red flash is a translucent `rectangle` element. The fireworks and flames are prerendered `.anim` files that the bar plays by itself, so each one costs a single request instead of one per frame. The text is sent as raw display elements and only what changed is sent again.

## Requirements

- Node.js 24 (`nvm use`); Node 26 is not supported yet
- BUSY Bar with HTTP API 27.12.0 or newer, connected over USB (or the [emulator](https://github.com/busy-app/busybar-emulator))

Version 0.3.0 declares `api_version` 99.0.0 in `src/appmeta/manifest.json` on purpose: it is a test of how the Apps Catalog handles an API version that does not exist yet. The code itself needs nothing newer than 27.12.0.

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

## Assets

| Path | What it is |
|---|---|
| `src/animations/firework_*.anim` | 24×16 fireworks in four colours, 30 fps |
| `src/animations/flames.anim` | 72×16 looping flames, 20 fps |
| `src/sounds/ooo.snd` | the easter egg sound: raw PCM, signed 16-bit little-endian, mono, 22050 Hz |

All of them are made by the scripts in `tools/` and contain no third-party material.

## Tools

Python 3 (stdlib only) and Node scripts for working with a bar over USB at `10.0.4.20`:

| Script | Use |
|---|---|
| `tools/bar.py` | install a package, launch / quit the app, press OK, print the front screen as text |
| `tools/screenshot.py` | save the front (72×16) or back (160×80) screen as a PNG for the Apps Catalog |
| `tools/perf.py` | collect the app's `PERF` lines from the bar CLI (set `PERF = true` in `src/main.ts` first) |
| `tools/make_ooo.py` | synthesise `src/sounds/ooo.snd` |
| `tools/make_anims.mjs` | render `src/animations/*.anim`; takes the path to the Draw Tool chunk (`index-<hash>.js`) of the bar's Local Web, whose `.anim` encoder it reuses |

Run the Python scripts with `python -I tools/<script>.py`.

## License

MIT
