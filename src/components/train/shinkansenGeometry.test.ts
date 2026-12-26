import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { END_BODY, MIDDLE_BODY } from "./shinkansenGeometry";

/** z ごとの、いちばん低い（高い）点の高さ */
const edgeHeights = (geometry: BufferGeometry, pick: (...ys: number[]) => number) => {
  const p = geometry.getAttribute("position");
  const edges = new Map<number, number>();
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    edges.set(z, pick(edges.get(z) ?? p.getY(i), p.getY(i)));
  }
  return edges;
};

describe("新幹線の塗り分け", () => {
  it.each([
    ["中間車", MIDDLE_BODY],
    ["先頭車", END_BODY],
  ])("%sの上部と下部は、すき間なく同じ高さで接する", (_, body) => {
    const upper = edgeHeights(body.upper, Math.min);
    const lower = edgeHeights(body.lower, Math.max);
    expect(upper.size).toBeGreaterThan(1);
    expect([...lower.keys()]).toEqual([...upper.keys()]);
    for (const [z, y] of upper) expect(lower.get(z)).toBeCloseTo(y, 5);
  });

  it("帯は車体の左右で対称", () => {
    const [right, left] = END_BODY.stripes.map((g) => {
      g.computeBoundingBox();
      return g.boundingBox;
    });
    expect(right?.max.x).toBeCloseTo(-(left?.min.x ?? 0), 5);
    expect(right?.min.y).toBeCloseTo(left?.min.y ?? 0, 5);
    expect(right?.max.y).toBeCloseTo(left?.max.y ?? 0, 5);
  });
});
