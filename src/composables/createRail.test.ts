import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { MAX_RAIL_HEIGHT } from "../constants/rail";
import { useGameStore } from "../stores/game";
import { chain } from "../testing/helpers";
import { RAIL_TOOLS, type RailTool } from "../types/gameObjects";
import type { Pose, Vec3 } from "../types/common";
import type { Rail } from "../types/rail";
import { createRail } from "./createRail";
import { useGhostPreview } from "./useGhostPreview";
import { useRailsGeometry } from "./useRailsGeometry";

const g = useRailsGeometry();
const straight = (pose: Pose) => g.makeStraight(pose);

let store: ReturnType<typeof useGameStore>;
beforeEach(() => {
  setActivePinia(createPinia());
  store = useGameStore();
});

const create = (tool: RailTool, x: number, z: number): Rail => {
  const rail = createRail(store, tool, x, z);
  if ("error" in rail) throw new Error(rail.error);
  return rail;
};

const expectPoint = (actual: Vec3, expected: Vec3) => {
  for (const i of [0, 1, 2]) expect(actual[i]).toBeCloseTo(expected[i]);
};

/** 左右のあるレールが、どちら向きか */
const sideOf = (rail: Rail) =>
  rail.type === "switch" ? rail.variant.replace("double-", "") : "direction" in rail ? rail.direction : undefined;

const SIDED_TOOLS = ["curve", "curve-slope-up", "curve-slope-down", "switch", "switch-double", "u-turn"] as const;

describe("最初の1本", () => {
  it("直線は、向き0で置いた場所の中心のまわりに回る", () => {
    store.placementYaw = Math.PI / 2;
    const rail = create("straight", 3.2, -1.7);
    expectPoint(rail.position, [4, 0, -2]);
    expect(rail.rotation[1]).toBeCloseTo(Math.PI / 2);
    expectPoint(rail.connections.start, [4, 0, -1]);
    expectPoint(rail.connections.end, [4, 0, -3]);
  });

  it("スロープは上りで、中心のまわりに回る", () => {
    store.placementYaw = Math.PI;
    const rail = create("slope", 0, 0);
    expectPoint(rail.connections.start, [4, 0, 0]);
    expectPoint(rail.connections.end, [0, 0.7, 0]);
  });

  it("下りの曲線スロープは地面より下がるので、理由を返し、プレビューも出さない", () => {
    expect(createRail(store, "curve-slope-down", 0, 0)).toEqual({ error: expect.stringContaining("地面より下がる") });
    store.selectedTool = "curve-slope-down";
    useGhostPreview().updatePointer(0, 0);
    expect(store.ghostRail).toBeNull();
  });

  it.each(["curve", "curve-slope-up"] as const)("%s は、曲がった先が置く向きに近い側へ曲がる", (tool) => {
    store.placementYaw = Math.PI / 4;
    expect(sideOf(create(tool, 0, 0))).toBe("left");
    store.placementYaw = (7 * Math.PI) / 4;
    expect(sideOf(create(tool, 0, 0))).toBe("right");
  });

  it.each(["switch", "switch-y", "switch-double", "u-turn"] as const)("%s は、置く向きに延びる", (tool) => {
    store.placementYaw = Math.PI / 2;
    const rail = create(tool, 1, 1);
    expectPoint(rail.connections.start, [1, 0, 1]);
    expect(rail.rotation[1]).toBeCloseTo(Math.PI / 2);
  });
});

describe("2本目以降", () => {
  it("カーソルに最も近い、空いている端につながる", () => {
    store.rails = chain([straight, straight]); // x = 0 〜 4
    expectPoint(create("straight", 5, 0).connections.start, [4, 0, 0]);
    expectPoint(create("straight", -1, 0).connections.end, [-2, 0, 0]);
  });

  it.each(SIDED_TOOLS)("%s の左右は、カーソルのある側になる", (tool) => {
    // 端 (4, 0) から +X へ。左は -Z 側。下りも置けるように、高さのある端につなぐ
    store.rails = chain([(pose) => g.makeSlope(pose)]);
    expect(sideOf(create(tool, 6, -2))).toBe("left");
    expect(sideOf(create(tool, 6, 2))).toBe("right");
  });

  it("スロープは、カーソルがつなぐ端よりカメラから遠ければ上り、近ければ下り", () => {
    store.cameraPosition = [-10, 8, 0];
    store.rails = chain([straight, (pose) => g.makeSlope(pose)]); // 端は (6, 0.7, 0)
    expect(create("slope", 8, 0).connections.end[1]).toBeCloseTo(1.4);
    expect(create("slope", 5, 0).connections.end[1]).toBeCloseTo(0);
  });

  it("地面より下がるスロープは、理由を返す", () => {
    store.cameraPosition = [-10, 8, 0];
    store.rails = chain([straight]);
    expect(createRail(store, "slope", 1.4, 0)).toHaveProperty("error");
  });

  it("曲線スロープも、地面より下がる・高さ制限を超えるなら理由を返す", () => {
    store.rails = chain([straight]);
    expect(createRail(store, "curve-slope-down", 4, 0)).toHaveProperty("error");
    store.rails = [g.makeStraight({ point: [0, MAX_RAIL_HEIGHT, 0], theta: 0 })];
    expect(createRail(store, "curve-slope-up", 4, 0)).toHaveProperty("error");
    expect(createRail(store, "curve-slope-down", 4, 0)).not.toHaveProperty("error");
  });

  it("空いている端がなければ、理由を返す", () => {
    const left = (pose: Pose) => g.makeLeftCurve(pose);
    store.rails = chain(Array.from({ length: 8 }, () => left));
    expect(createRail(store, "straight", 0, 0)).toHaveProperty("error");
  });
});

describe("プレビューと設置が同じになる", () => {
  const withoutId = (rail: Rail) => ({ ...rail, id: "" });
  const cases = RAIL_TOOLS.flatMap((tool) =>
    (["最初の1本", "2本目"] as const).flatMap((nth) => (["左", "右"] as const).map((side) => ({ tool, nth, side }))),
  ).filter(({ tool, nth }) => !(tool === "curve-slope-down" && nth === "最初の1本")); // 地面より下がるので置けない

  it.each(cases)("$tool / $nth / $side", ({ tool, nth, side }) => {
    // 2本目は高さのある端につなぐ（下りも置けるように）
    if (nth === "2本目") store.rails = chain([(pose) => g.makeSlope(pose)]);
    store.placementYaw = side === "左" ? Math.PI / 4 : (7 * Math.PI) / 4;
    store.selectedTool = tool;
    const [x, z] = [6.3, side === "左" ? -2.4 : 2.4];
    useGhostPreview().updatePointer(x, z);
    if (!store.ghostRail) throw new Error("プレビューが出ていない");
    expect(withoutId(store.ghostRail)).toEqual(withoutId(create(tool, x, z)));
  });

  it("置けないときは、プレビューを出さない", () => {
    store.cameraPosition = [-10, 8, 0];
    store.rails = chain([straight]);
    store.selectedTool = "slope";
    useGhostPreview().updatePointer(1.4, 0);
    expect(store.ghostRail).toBeNull();
  });
});
