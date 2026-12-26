import { describe, expect, it } from "vitest";
import { BUILDING_KINDS, pickBuilding } from "../../constants/scenery";
import type { BuildingKind } from "../../types/gameObjects";
import { buildingParts, LIT_VARIANTS, litVariant } from "./buildingGeometry";

const kinds = Object.keys(BUILDING_KINDS) as BuildingKind[];

describe("ビルの形", () => {
  // 1.8 は、高さのない古い保存データの高さ
  it.each(kinds.flatMap((kind) => [...BUILDING_KINDS[kind].heights, 1.8].map((height) => [kind, height] as const)))(
    "%s（高さ %s）は、敷地に収まり、地面に立つ",
    (kind, height) => {
      let bottom = Number.POSITIVE_INFINITY;
      for (const { geometry } of buildingParts(kind, height, 0)) {
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox;
        if (!bounds) throw new Error("bounds");
        bottom = Math.min(bottom, bounds.min.y);
        for (const v of [bounds.max.x, bounds.max.z, -bounds.min.x, -bounds.min.z]) expect(v).toBeLessThan(0.5);
      }
      expect(bottom).toBeCloseTo(0);
    },
  );

  it.each(kinds)("%s は、どのつき方でも、つく窓とつかない窓の両方がある", (kind) => {
    for (let variant = 0; variant < LIT_VARIANTS; variant++) {
      const names = buildingParts(kind, BUILDING_KINDS[kind].heights[0], variant).map(({ part }) => part);
      expect(names).toEqual(expect.arrayContaining(["lit", "glass"]));
    }
  });

  it("窓明かりのつき方は、負の座標でも範囲に収まる", () => {
    for (let x = -25; x <= 25; x++) {
      const variant = litVariant([x, 0, -x * 2]);
      expect(variant).toBeGreaterThanOrEqual(0);
      expect(variant).toBeLessThan(LIT_VARIANTS);
    }
  });
});

describe("置くビルの選び方", () => {
  it.each(kinds)("%s を選ぶと、その種類の高さと色になる", (kind) => {
    const building = pickBuilding(kind);
    expect(building.kind).toBe(kind);
    expect(BUILDING_KINDS[kind].heights).toContain(building.height);
    expect(BUILDING_KINDS[kind].colors).toContain(building.color);
  });
});
