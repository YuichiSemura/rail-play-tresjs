import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useGameStore } from "./game";
import { usePresets } from "../composables/usePresets";
import * as g from "../geometry";
import { useUndoRedo } from "../composables/useUndoRedo";
import { chain, repeat } from "../testing/helpers";
import type { Pose } from "../types/common";

const straight = (pose: Pose) => g.makeStraight(pose);
const left = (pose: Pose) => g.makeLeftCurve(pose);
const oval = () => chain([straight, ...repeat(4, left), straight, ...repeat(4, left)]);

let store: ReturnType<typeof useGameStore>;
beforeEach(() => {
  setActivePinia(createPinia());
  store = useGameStore();
});

describe("周回の完成", () => {
  it("canRunTrain は判定だけで、ロックもモードの切り替えもしない", () => {
    store.rails = oval();
    expect(store.canRunTrain).toBe(true);
    expect(store.isRailsLocked).toBe(false);
    expect(store.gameMode).toBe("build");
  });

  it("isLoopComplete は、完成していればロックして運転モードにする", () => {
    store.rails = oval().slice(0, -1);
    expect(store.isLoopComplete()).toBe(false);
    expect(store.gameMode).toBe("build");

    store.rails = oval();
    expect(store.isLoopComplete()).toBe(true);
    expect(store.isRailsLocked).toBe(true);
    expect(store.gameMode).toBe("run");
  });

  it("ロックした後に配置モードへ戻しても、運転モードに引き戻さない", () => {
    store.rails = oval();
    store.isLoopComplete();
    store.gameMode = "build";
    store.isLoopComplete();
    expect(store.gameMode).toBe("build");
  });
});

describe("プリセット", () => {
  const names = [
    "createOvalPreset",
    "createSCurvePreset",
    "createSlopeUpDownCurvesPreset",
    "createJunctionStationPreset",
    "createDoubleTrackPreset",
    "loadCurveSlopePreset",
    "loadNightCityPreset",
  ] as const;

  it.each(names)("%s は、運転できてエリアに収まる", async (name) => {
    await usePresets()[name]();
    expect(store.canRunTrain).toBe(true);
    expect(store.isRailsLocked).toBe(true);
    expect(store.rails.every((r) => g.canPlaceRail(r))).toBe(true);
  });

  it.each(names)("%s は、先に置いた木・ビル・橋脚・街灯・観覧車も置き換え、元に戻すと戻る", async (name) => {
    store.trees = [{ position: [20, 0, 20] }];
    store.buildings = [{ position: [21, 0, 20] }];
    store.piers = [{ position: [22, 0, 20] }];
    store.lamps = [{ position: [23, 0, 20] }];
    store.ferrisWheels = [{ position: [24, 0, 20] }];
    await usePresets()[name]();
    expect(store.gameMode).toBe("run");
    for (const item of [...store.trees, ...store.buildings, ...store.lamps, ...store.ferrisWheels, ...store.piers])
      expect(item.position[2]).not.toBe(20);

    store.gameMode = "build";
    useUndoRedo().handleUndo();
    expect(store.rails).toHaveLength(0);
    expect(store.trees).toEqual([{ position: [20, 0, 20] }]);
    expect(store.buildings).toEqual([{ position: [21, 0, 20] }]);
    expect(store.piers).toEqual([{ position: [22, 0, 20] }]);
    expect(store.lamps).toEqual([{ position: [23, 0, 20] }]);
    expect(store.ferrisWheels).toEqual([{ position: [24, 0, 20] }]);
  });

  it("曲線スロープを編集してから読み込み直しても、元の線路になる", async () => {
    const { loadCurveSlopePreset } = usePresets();
    await loadCurveSlopePreset();
    const count = store.rails.length;
    store.rails.splice(0, 1);
    store.rails = [];
    await loadCurveSlopePreset();
    expect(store.rails).toHaveLength(count);
  });
});

describe("レールの削除", () => {
  it("線路が2つに分かれるレールは消せない", () => {
    store.rails = chain(repeat(3, straight));
    expect(store.rails.map((r) => store.canRemoveRail(r.id))).toEqual([true, false, true]);
  });

  it("輪の中なら、どのレールでも消せる", () => {
    store.rails = oval();
    expect(store.rails.every((r) => store.canRemoveRail(r.id))).toBe(true);
  });
});

describe("間を詰める削除", () => {
  const removal = (id: string) => {
    const plan = store.planRemoval(id);
    if ("error" in plan) throw new Error(plan.error);
    return plan;
  };

  it("レールの少ない側と、その下の橋脚をずらしてつなぐ", () => {
    store.rails = chain(repeat(5, straight)); // つなぎ目は x = 2, 4, 6, 8
    store.piers = [{ position: [2, 0, 0] }, { position: [10, 0, 0] }];
    const plan = removal(store.rails[3].id);
    expect(plan.moved.map((r) => r.id)).toEqual([store.rails[4].id]);
    expect(plan.rails.map((r) => r.connections.end[0])).toEqual([2, 4, 6, 8]);
    expect(plan.piers.map((p) => p.position[0])).toEqual([2, 8]);
    expect(g.analyzeTrack(plan.rails).openPorts).toHaveLength(2);
  });

  it("start 側のレールが少なければ、start 側をずらす", () => {
    store.rails = chain(repeat(5, straight));
    const plan = removal(store.rails[1].id);
    expect(plan.moved.map((r) => r.id)).toEqual([store.rails[0].id]);
    expect(plan.moved[0].connections.start[0]).toBeCloseTo(2);
  });

  it("詰めたつなぎ目に橋脚が重ならない", () => {
    store.rails = chain(repeat(5, straight));
    store.piers = [{ position: [6, 0, 0] }, { position: [8, 0, 0] }];
    expect(removal(store.rails[3].id).piers.map((p) => p.position[0])).toEqual([6]);
  });

  it("駅も、短い直線も詰められる", () => {
    const half = (pose: Pose) => g.makeStraight(pose, 1);
    store.rails = chain([left, g.makeStation, half, left]);
    for (const rail of store.rails.slice(1, 3)) {
      expect(g.analyzeTrack(removal(rail.id).rails).openPorts).toHaveLength(2);
    }
  });

  it("線路の途中のカーブは消せない", () => {
    store.rails = chain([straight, left, straight]);
    expect(store.planRemoval(store.rails[1].id)).toHaveProperty("error");
  });

  it("端と輪の中のレールは、ほかのレールを動かさずに消す", () => {
    store.rails = chain(repeat(3, straight));
    expect(removal(store.rails[0].id).moved).toEqual([]);
    store.rails = oval();
    const plan = removal(store.rails[0].id);
    expect(plan.moved).toEqual([]);
    expect(plan.rails).toHaveLength(9);
  });

  it("両端で折り返す周回は、間の直線を詰めても周回のまま", () => {
    const loopAt = (pose: Pose) => chain([(p) => g.makeSwitch(p, "double-left"), (p) => g.makeUTurn(p, "left")], pose);
    const middle = chain(repeat(3, straight));
    store.rails = [
      ...middle,
      ...loopAt({ point: [6, 0, 0], theta: 0 }),
      ...loopAt({ point: [0, 0, 0], theta: Math.PI }),
    ];
    expect(store.canRunTrain).toBe(true);
    const plan = removal(middle[1].id);
    expect(plan.moved).toHaveLength(3);
    expect(g.analyzeTrack(plan.rails).complete).toBe(true);
  });

  it("プレビューは、削除ツールで指しているときだけ出す", () => {
    store.rails = chain(repeat(3, straight));
    store.hoveredRailId = store.rails[1].id;
    expect(store.ghostClosedRails).toEqual([]);
    store.selectedTool = "delete";
    expect(store.ghostClosedRails).toHaveLength(1);
    expect(store.removalPreview.id).toBe(store.rails[1].id);
  });
});

describe("分岐を含む線路", () => {
  it("分岐の根元は消せず、枝の先は消せる", () => {
    const y = g.makeSwitch({ point: [0, 0, 0], theta: 0 }, "y");
    const tips = g.railPorts(y).map((p) => g.makeStraight({ point: p.point, theta: p.heading }));
    store.rails = [y, ...tips];
    expect(store.rails.map((r) => store.canRemoveRail(r.id))).toEqual([false, true, true, true]);
  });

  it("1本だけなら消せる", () => {
    store.rails = chain([straight]);
    expect(store.canRemoveRail(store.rails[0].id)).toBe(true);
  });
});

describe("直線の挿入", () => {
  it("カーソルに近いつなぎ目に入れ、レールの少ない側と、その下の橋脚をずらす", () => {
    store.rails = chain(repeat(4, straight)); // つなぎ目は x = 2, 4, 6
    store.piers = [{ position: [8, 0, 0] }, { position: [2, 0, 0] }];
    const plan = store.planStraightInsertion(5.8, 0.3);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.inserted.connections.start[0]).toBeCloseTo(6);
    expect(plan.moved.map((r) => r.id)).toEqual([store.rails[3].id]);
    expect(plan.moved[0].connections.end[0]).toBeCloseTo(10);
    expect(plan.piers.map((p) => p.position[0])).toEqual([10, 2]);
  });

  it("輪の中には入れられない", () => {
    store.rails = oval();
    expect(store.planStraightInsertion(2, 0)).toHaveProperty("error");
  });
});

describe("駅・踏切への変換", () => {
  it("同じ種類でもう一度変えると直線に戻り、つながりは変わらない", () => {
    store.rails = oval();
    const id = store.rails[0].id;
    store.convertRail(id, "station");
    expect(store.rails[0].type).toBe("station");
    expect(store.canRunTrain).toBe(true);
    store.convertRail(id, "station");
    expect(store.rails[0].type).toBe("straight");
  });

  it("カーブは変えられない", () => {
    store.rails = oval();
    store.convertRail(store.rails[1].id, "station");
    expect(store.rails[1].type).toBe("curve");
  });
});

describe("元に戻す・やり直す", () => {
  it("操作の前後を行き来できる", () => {
    const { handleUndo, handleRedo } = useUndoRedo();
    const [first, second] = chain([straight, straight]);
    store.rails = [first];
    store.saveToHistory();
    store.rails = [first, second];

    handleUndo();
    expect(store.rails.map((r) => r.id)).toEqual([first.id]);
    handleRedo();
    expect(store.rails.map((r) => r.id)).toEqual([first.id, second.id]);
  });

  it("カメラを動かさない", () => {
    const { handleUndo, handleRedo } = useUndoRedo();
    // 値が同じでも代入し直すと、描画側のカメラが最初の位置に戻るため、参照で比べる
    const { cameraPosition, cameraRotation } = store;
    store.saveToHistory();

    handleUndo();
    expect(store.cameraPosition).toBe(cameraPosition);
    expect(store.cameraRotation).toBe(cameraRotation);
    handleRedo();
    expect(store.cameraPosition).toBe(cameraPosition);
    expect(store.cameraRotation).toBe(cameraRotation);
  });

  it("運転モードでは何もしない", () => {
    const { handleUndo } = useUndoRedo();
    store.saveToHistory();
    store.rails = oval();
    store.gameMode = "run";
    handleUndo();
    expect(store.rails).toHaveLength(10);
  });

  it("履歴は50件まで", () => {
    for (let i = 0; i < 60; i++) store.saveToHistory();
    let count = 0;
    while (store.undo()) count++;
    expect(count).toBe(50);
  });
});

describe("時間帯", () => {
  it("選んだ時間帯は運転モードだけに効き、ほかのモードでは昼にする", () => {
    store.timeOfDay = "night";
    expect(store.sceneTime).toBe("day");
    store.gameMode = "run";
    expect(store.sceneTime).toBe("night");
    store.gameMode = "customize";
    expect(store.sceneTime).toBe("day");
  });
});
