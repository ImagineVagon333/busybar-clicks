import { device } from "@shared/device";
import { column, render, type Node } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";

/** The name the app draws under; the device clears elements by this id. */
const APP = manifest.id;

const WHITE = "#FFFFFFFF";
const SUBTLE_WHITE = "#FFFFFF80";

/** The frame for the current count. The screen is 72×16, so two short lines are about all that fits. */
function frame(count: number): Node {
  return column({ justify: "center", align: "center" }, [
    { type: "text", id: "count", text: String(count), font: "bold", color: WHITE },
    {
      type: "text",
      id: "label",
      text: "clicks",
      font: "small",
      color: SUBTLE_WHITE,
    },
  ]);
}

/** Sends one frame to the device. */
async function draw(count: number): Promise<void> {
  const elements = render(frame(count));
  await device.DisplayDraw({ application_name: APP, priority: 50, elements });
}

/**
 * Entry point, called at the end of the file: the device runs this script from top to bottom and starts nothing by itself.
 *
 * OK and Start each add one to the counter. Back leaves the app. The count lives only while the app runs.
 */
function main(): void {
  let count = 0;
  let stopped = false;

  // At most one display request in flight: presses that arrive meanwhile are coalesced into one redraw of the latest count.
  let drawing = false;
  let dirty = false;

  const report = (err: unknown) =>
    console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const redraw = (): void => {
    if (drawing) {
      dirty = true;
      return;
    }

    drawing = true;
    dirty = false;
    draw(count)
      .catch(report)
      .then(() => {
        drawing = false;
        if (dirty && !stopped) redraw();
      });
  };

  redraw();

  // Back leaves the app. With the handler detached nothing keeps it alive and the device takes the screen back.
  const unbind = listen("input", (event) => {
    if (stopped || event.action !== "short") return;

    if (event.key === "back") {
      stopped = true;

      // Not detached from inside the handler itself: with nothing else left the unbind stops the app on the spot, while this handler is still running.
      setTimeout(unbind, 0);
      return;
    }

    if (event.key === "ok" || event.key === "start") {
      count += 1;
      redraw();
    }
  });
}

main();
