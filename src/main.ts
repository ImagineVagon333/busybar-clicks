import { device } from "@shared/device";
import manifest from "./appmeta/manifest.json";

/** The name the app draws under; the device clears elements by this id. */
const APP = manifest.id;

/** Logs the time a frame takes to build and send, ten frames at a time. Visible with `log debug` in the device CLI. */
const PERF = false;

const WHITE = "#FFFFFFFF";
const SUBTLE_WHITE = "#FFFFFF80";
const GOLD = "#FFD000FF";

const W = 72;

/** Pause between frames while only the boost meter is draining. */
const IDLE_MS = 50;

/** Every this many clicks the screen flashes red for a moment. */
const FADE_EVERY = 10;
/** Every this many clicks a small firework goes off. */
const FIREWORK_EVERY = 50;
/** Every this many clicks the easter egg plays (with the sound). */
const EASTER_EVERY = 100;
/** From this count on the number stays "hot". */
const HOT_AT = 100;

/**
 * Fireworks and flames are prerendered .anim files that the device plays by itself (tools/make_anims.mjs):
 * the app sends one request to start them instead of one request per frame.
 * The firework file lasts 1.6 s; the element removes itself after FIREWORK_S.
 */
const FIREWORK_S = 2;
const FIREWORK_COLORS = ["cyan", "pink", "gold", "green"];
const EASTER_S = 3;

/** Boost meter: every click adds BOOST_GAIN, the meter drains BOOST_DRAIN per second. Sustained mashing at more than ~3 clicks a second fills it. */
const BOOST_GAIN = 10;
const BOOST_DRAIN = 30;
const BOOST_SHOW = 12;
const BOOST_MAX = 100;

/**
 * The red flash: a translucent red rectangle over the whole screen (the number shows through it) that fades out.
 * Each step is one request, so a few coarse steps are enough; a step that the previous request took too long for is skipped.
 */
const FADE_MS = 400;
const FADE_ALPHAS = [0x60, 0x40, 0x28, 0x14];
const FADE_Z = 20;

const GAUGE_X = 8;
const GAUGE_W = 56;
/** The bottom row: the label sits right above it. */
const GAUGE_Y = 15;

const SOUND = "sounds/ooo.snd";

type Rgb = readonly [number, number, number];

/** Cold to hot: the colour of the number at 0, 25, 45, 65, 85 and 100 clicks. */
const HEAT: readonly (readonly [number, Rgb])[] = [
  [0, [51, 85, 255]],
  [25, [0, 210, 255]],
  [45, [60, 255, 110]],
  [65, [255, 230, 0]],
  [85, [255, 130, 0]],
  [100, [255, 30, 0]],
];

function hex2(n: number): string {
  const v = Math.max(0, Math.min(255, Math.round(n)));
  return (v < 16 ? "0" : "") + v.toString(16);
}

/** "RRGGBB". */
function rgb6(rgb: Rgb): string {
  return hex2(rgb[0]) + hex2(rgb[1]) + hex2(rgb[2]);
}

/** Colour for a value on the cold-to-hot scale; anything past the last stop stays at the last one. */
function heat(value: number): Rgb {
  if (value <= HEAT[0][0]) return HEAT[0][1];
  for (let i = 1; i < HEAT.length; i++) {
    const [v1, c1] = HEAT[i];
    if (value <= v1) {
      const [v0, c0] = HEAT[i - 1];
      const u = (value - v0) / (v1 - v0);
      return [c0[0] + (c1[0] - c0[0]) * u, c0[1] + (c1[1] - c0[1]) * u, c0[2] + (c1[2] - c0[2]) * u];
    }
  }
  return HEAT[HEAT.length - 1][1];
}

/** The device runs the script with a tiny runtime, so no reliance on Math.random. */
let seed = (Date.now() % 2147483647) | 1;
function rnd(): number {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
}

/** Eight steps of the heat scale along the meter, built once: the meter goes from cold on the left to hot on the right. */
const GAUGE_KEYS = "abcdefgh";
const GAUGE_PALETTE = (() => {
  let lines = "";
  for (let i = 0; i < GAUGE_KEYS.length; i++) lines += `\n${GAUGE_KEYS.charAt(i)} c #${rgb6(heat((i * 100) / (GAUGE_KEYS.length - 1)))}`;
  return lines;
})();
const GAUGE_COLD_TO_HOT = (() => {
  let row = "";
  for (let i = 0; i < GAUGE_W; i++) row += GAUGE_KEYS.charAt(Math.floor((i * GAUGE_KEYS.length) / GAUGE_W));
  return row;
})();
const GAUGE_TRACK = "t".repeat(GAUGE_W);

/** The meter as a 56x1 XPM bitmap: the filled part in the heat colours (or flashing when full), the rest a dim track. */
function gaugeXpm(width: number, flash: 0 | 1 | 2): string {
  const bar = flash === 0 ? GAUGE_COLD_TO_HOT.slice(0, width) : "w".repeat(width);
  const row = bar + GAUGE_TRACK.slice(width);
  const full = flash === 0 ? "" : `\nw c ${flash === 1 ? "#FFFFFF" : "#FFD000"}`;
  const colours = GAUGE_KEYS.length + 1 + (flash === 0 ? 0 : 1);
  return `! XPM2\n${GAUGE_W} 1 ${colours} 1\nt c #282828${GAUGE_PALETTE}${full}\n${row}`;
}

/** The red flash colour `elapsed` ms after it started, or null once it is over. */
function fadeColor(elapsed: number): string | null {
  if (elapsed >= FADE_MS) return null;
  const step = Math.min(FADE_ALPHAS.length - 1, Math.floor((elapsed * FADE_ALPHAS.length) / FADE_MS));
  return `#FF0000${hex2(FADE_ALPHAS[step])}`;
}

type El = Record<string, unknown>;

/**
 * Entry point, called at the end of the file: the device runs this script from top to bottom and starts nothing by itself.
 *
 * OK and Start each add one to the counter. Back leaves the app. The count lives only while the app runs.
 *
 * - The number goes from cold to hot with the count and stays hot from 100.
 * - Every 10th click flashes the screen red, every 50th also sets off a small firework, every 100th is an easter egg with a sound.
 * - Very fast clicking fills a boost meter along the bottom edge.
 */
function main(): void {
  let count = 0;
  let stopped = false;

  let boost = 0;
  let lastAdvance = Date.now();
  let easterT0: number | null = null;
  let fadeT0: number | null = null;
  let fireworkSide = 0;

  /** One-shot elements (firework, flames) waiting for the next request. */
  let oneShots: El[] = [];
  let ledPending = false;

  // At most one display request in flight: clicks that arrive meanwhile are coalesced into one redraw of the latest state.
  let drawing = false;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // What the device shows now, so a request carries only what changed.
  let shownText = "";
  let shownGauge: string | null = null;
  let shownFade: string | null = null;

  let perfN = 0;
  let perfBuild = 0;
  let perfSend = 0;

  const report = (err: unknown) =>
    console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const animating = (): boolean => boost > 0 || easterT0 !== null || fadeT0 !== null || shownFade !== null;

  /** Moves time forward: drains the boost meter, ends the easter egg and the red flash. */
  const advance = (now: number): void => {
    boost = Math.max(0, boost - (BOOST_DRAIN * (now - lastAdvance)) / 1000);
    lastAdvance = now;
    if (easterT0 !== null && now - easterT0 >= EASTER_S * 1000) easterT0 = null;
    if (fadeT0 !== null && now - fadeT0 >= FADE_MS) fadeT0 = null;
  };

  const textElements = (now: number): { key: string; els: El[] } => {
    let countColor: string;
    let label: string;
    let labelColor: string;
    let key: string;
    if (easterT0 !== null) {
      const flash = Math.floor((now - easterT0) / 110) % 3;
      countColor = flash === 0 ? WHITE : flash === 1 ? "#FFE000FF" : "#FF7A00FF";
      label = "OOOOOO!";
      labelColor = GOLD;
      key = `${count}|e${flash}`;
    } else {
      const full = boost >= BOOST_MAX;
      countColor = `#${rgb6(heat(Math.min(count, HOT_AT)))}FF`;
      label = full ? "BOOST!" : "clicks";
      labelColor = full ? GOLD : SUBTLE_WHITE;
      key = `${count}|${countColor}|${label}`;
    }
    // The glyphs start two rows below y: digits on rows 2-8, the label on rows 10-14, the boost meter on row 15.
    return {
      key,
      els: [
        { id: "count", type: "text", font: "bold", text: String(count), color: countColor, align: "top_mid", x: W / 2, y: 0, z_index: 10 },
        { id: "label", type: "text", font: "small", text: label, color: labelColor, align: "top_mid", x: W / 2, y: 8, z_index: 10 },
      ],
    };
  };

  const pump = (): void => {
    if (stopped) return;
    if (drawing) {
      dirty = true;
      return;
    }

    const t0 = Date.now();
    advance(t0);

    const els: El[] = oneShots;
    oneShots = [];

    const text = textElements(t0);
    if (text.key !== shownText) els.push(...text.els);

    let gauge: string | null = null;
    if (easterT0 === null && boost >= BOOST_SHOW) {
      const width = Math.max(1, Math.round((GAUGE_W * Math.min(boost, BOOST_MAX)) / BOOST_MAX));
      const flash = boost >= BOOST_MAX ? ((Math.floor(t0 / 100) % 2) + 1 as 1 | 2) : 0;
      gauge = gaugeXpm(width, flash);
    }
    if (gauge !== null && gauge !== shownGauge) {
      els.push({ id: "gauge", type: "xpmbitmap", x: GAUGE_X, y: GAUGE_Y, align: "top_left", data: gauge, z_index: 5 });
    }
    const clearGauge = gauge === null && shownGauge !== null;

    const fade = fadeT0 === null ? null : fadeColor(t0 - fadeT0);
    if (fade !== null && fade !== shownFade) {
      els.push({ id: "fade", type: "rectangle", x: 0, y: 0, align: "top_left", width: W, height: 16, fill: "solid", fill_colors: [fade], border_width: 0, z_index: FADE_Z });
    }
    const clearFade = fade === null && shownFade !== null;

    const clearIds = [...(clearGauge ? ["gauge"] : []), ...(clearFade ? ["fade"] : [])];

    const led = ledPending;
    if (els.length === 0 && clearIds.length === 0) {
      if (animating()) schedule(IDLE_MS);
      return;
    }
    ledPending = false;

    const t1 = Date.now();
    drawing = true;
    dirty = false;

    const request = async (): Promise<void> => {
      if (els.length > 0) {
        await device.DisplayDraw({
          application_name: APP,
          priority: 50,
          elements: els as never,
          ...(led ? { led_notification_color: "#FF2000FF" } : {}),
        });
        shownText = text.key;
        if (gauge !== null) shownGauge = gauge;
        if (fade !== null) shownFade = fade;
      }
      if (clearIds.length > 0) {
        if (clearGauge) shownGauge = null;
        if (clearFade) shownFade = null;
        await device.DisplayClear({ application_name: APP, element_ids: clearIds });
      }
    };

    request()
      .catch(report)
      .then(() => {
        if (PERF) {
          perfN += 1;
          perfBuild += t1 - t0;
          perfSend += Date.now() - t1;
          if (perfN === 10) {
            console.log(`PERF ${APP}: build=${perfBuild / 10}ms send=${perfSend / 10}ms per frame`);
            perfN = 0;
            perfBuild = 0;
            perfSend = 0;
          }
        }
        drawing = false;
        if (stopped) return;
        if (dirty) pump();
        else if (animating()) schedule(IDLE_MS);
      });
  };

  const schedule = (ms: number): void => {
    if (timer !== undefined || stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      pump();
    }, ms);
  };

  const onClick = (): void => {
    const now = Date.now();
    advance(now);

    count += 1;
    boost = Math.min(BOOST_MAX, boost + BOOST_GAIN);

    if (count % EASTER_EVERY === 0) {
      easterT0 = now;
      boost = 0;
      ledPending = true;
      // Above the fireworks, behind the number.
      oneShots.push({ id: "flames", type: "animation", path: "animations/flames.anim", loop: true, x: 0, y: 0, align: "top_left", timeout: EASTER_S, z_index: 2 });
      device.AudioPlay({ application_name: APP, path: SOUND }).catch(report);
      return pump();
    }

    if (count % FADE_EVERY === 0) fadeT0 = now;

    if (count % FIREWORK_EVERY === 0) {
      fireworkSide ^= 1;
      const colour = FIREWORK_COLORS[Math.floor(rnd() * FIREWORK_COLORS.length)];
      oneShots.push({
        id: fireworkSide === 0 ? "fw_left" : "fw_right",
        type: "animation",
        path: `animations/firework_${colour}.anim`,
        x: fireworkSide === 0 ? 0 : W - 24,
        y: 0,
        align: "top_left",
        timeout: FIREWORK_S,
        z_index: 1,
      });
    }

    pump();
  };

  pump();

  // Back leaves the app. With the handler detached and no timer pending nothing keeps it alive and the device takes the screen back.
  const unbind = listen("input", (event) => {
    if (stopped || event.action !== "short") return;

    if (event.key === "back") {
      stopped = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (easterT0 !== null) device.AudioStop().catch(() => {});

      // Not detached from inside the handler itself: with nothing else left the unbind stops the app on the spot, while this handler is still running.
      setTimeout(unbind, 0);
      return;
    }

    if (event.key === "ok" || event.key === "start") onClick();
  });
}

main();
