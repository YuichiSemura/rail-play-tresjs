import { describe, expect, it } from "vitest";
import {
  GONDOLA_BODY,
  GONDOLA_PIVOTS,
  GONDOLA_WINDOW,
  HUB_HEIGHT,
  WHEEL_BASE,
  WHEEL_RIM,
  WHEEL_STAND,
} from "./ferrisWheelGeometry";

const bounds = (geometry: typeof WHEEL_RIM) => {
  geometry.computeBoundingBox();
  if (!geometry.boundingBox) throw new Error("bounds");
  return geometry.boundingBox;
};

describe("観覧車の形", () => {
  const radius = Math.hypot(GONDOLA_PIVOTS[0][0], GONDOLA_PIVOTS[0][1]);

  it("いちばん下のゴンドラと輪は、乗り場の台に触れない", () => {
    const lowest = HUB_HEIGHT + Math.min(-radius + bounds(GONDOLA_BODY).min.y, bounds(WHEEL_RIM).min.y);
    expect(lowest).toBeGreaterThan(bounds(WHEEL_BASE).max.y);
  });

  it("となりのゴンドラどうしは、ぶつからない", () => {
    const [a, b] = GONDOLA_PIVOTS;
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(
      Math.hypot(bounds(GONDOLA_BODY).max.x * 2, bounds(GONDOLA_BODY).max.y - bounds(GONDOLA_BODY).min.y),
    );
  });

  it("ゴンドラは、手前と奥の支柱の間を通る", () => {
    const legInner = 0.42 - 0.055;
    expect(bounds(WHEEL_STAND).max.z).toBeGreaterThan(legInner);
    for (const part of [GONDOLA_BODY, GONDOLA_WINDOW]) expect(bounds(part).max.z).toBeLessThan(legInner);
  });
});
