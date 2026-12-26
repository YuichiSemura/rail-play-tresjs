import { useGameStore } from "../stores/game";
import { useRailsGeometry, type RailPort } from "./useRailsGeometry";
import { RAIL_DOUBLE_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";
import { DEFAULT_CAR_COUNT, TRAIN_COLOR_PRESETS } from "../constants/train";
import type { Rail, Pose } from "../types/rail";
import type { GameMode } from "../types/common";
import type { TreeData, BuildingData, PierData } from "../types/gameObjects";

/**
 * プリセット線路生成composable
 */
export function usePresets() {
  const store = useGameStore();
  const {
    makeStraight,
    makeSlope,
    makeLeftCurve,
    makeRightCurve,
    makeStation,
    makeCrossing,
    makeSwitch,
    makeUTurn,
    railPorts,
    poseFromRailEnd,
    generatePierCandidates,
  } = useRailsGeometry();

  // オーバル（1直線 + 左半円 + 1直線 + 左半円 = 計10本）
  const createOvalPreset = (straightLength?: number) => {
    store.saveToHistory();
    store.rails = [];
    store.isRailsLocked = false;
    store.gameMode = "build";

    const straightL =
      typeof straightLength === "number" && !Number.isNaN(straightLength) ? straightLength : RAIL_STRAIGHT_FULL_LENGTH;
    let theta = 0;
    let current: [number, number, number] = [0, 0, 0];

    const addStraightOne = () => {
      const rail = makeStraight({ point: current, theta }, straightL);
      store.rails.push(rail);
      const pose = poseFromRailEnd(rail);
      current = pose.point;
      theta = pose.theta;
    };

    const addLeftCurve = () => {
      const rail = makeLeftCurve({ point: current, theta });
      store.rails.push(rail);
      const pose = poseFromRailEnd(rail);
      current = pose.point;
      theta = pose.theta;
    };

    addStraightOne();
    for (let i = 0; i < 4; i++) addLeftCurve();
    addStraightOne();
    for (let i = 0; i < 4; i++) addLeftCurve();

    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // 左→右の S 字を往復につないだループ
  const createSCurvePreset = () => {
    store.saveToHistory();
    store.rails = [];
    store.trees = [];
    store.buildings = [];
    store.isRailsLocked = false;
    store.gameMode = "build";

    let theta = 0;
    let current: [number, number, number] = [0, 0, 0];

    const addLeftCurveS = () => {
      const rail = makeLeftCurve({ point: current, theta });
      store.rails.push(rail);
      const pose = poseFromRailEnd(rail);
      current = pose.point;
      theta = pose.theta;
    };

    const addRightCurveS = () => {
      const rail = makeRightCurve({ point: current, theta });
      store.rails.push(rail);
      const pose = poseFromRailEnd(rail);
      current = pose.point;
      theta = pose.theta;
    };

    const addStraightOne = () => {
      const rail = makeStraight({ point: current, theta });
      store.rails.push(rail);
      const pose = poseFromRailEnd(rail);
      current = pose.point;
      theta = pose.theta;
    };

    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addRightCurveS();
    addRightCurveS();
    addStraightOne();
    addStraightOne();
    addStraightOne();
    addRightCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addLeftCurveS();
    addRightCurveS();
    addRightCurveS();
    addRightCurveS();
    addStraightOne();
    addStraightOne();
    addStraightOne();
    addRightCurveS();
    addRightCurveS();

    // 線路の周りにオブジェクトを配置
    const placeAround = (count: number, distance: number, y: number) => {
      const items: [number, number, number][] = [];
      const rnd = (min: number, max: number) => Math.random() * (max - min) + min;
      for (let i = 0; i < count; i++) {
        const rail = store.rails[Math.floor(Math.random() * store.rails.length)];
        if (!rail) continue;
        const angle = rnd(0, Math.PI * 2);
        const dx = Math.cos(angle) * distance + rnd(-0.8, 0.8);
        const dz = Math.sin(angle) * distance + rnd(-0.8, 0.8);
        const px = rail.position[0] + dx;
        const pz = rail.position[2] + dz;
        items.push([px, y, pz]);
      }
      return items;
    };

    const treePos = placeAround(5, 3.0, 0);
    const bldPos = placeAround(5, 4.5, 0);
    store.trees = treePos.map((p) => ({ position: p }));
    const colors = ["#7FB3D5", "#85C1E9", "#5DADE2", "#A9CCE3", "#5499C7"];
    store.buildings = bldPos.map((p, idx) => ({
      position: p,
      height: 1.5 + (idx % 3) * 0.6,
      color: colors[idx % colors.length],
    }));

    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // 坂上り→坂下り→カーブx4→坂上り→坂下り→カーブx4（ループ）
  const createSlopeUpDownCurvesPreset = () => {
    store.saveToHistory();
    store.rails = [];
    store.isRailsLocked = false;
    store.gameMode = "build";

    let pose: Pose = { point: [0, 0, 0], theta: 0 };

    const add = (r: Rail) => {
      store.rails.push(r);
      pose = poseFromRailEnd(r);
    };

    add(makeSlope(pose, true));
    add(makeSlope(pose, true));
    add(makeStraight(pose));
    add(makeStation(pose));
    add(makeStraight(pose));
    add(makeSlope(pose, false));
    add(makeSlope(pose, false));
    for (let i = 0; i < 2; i++) add(makeLeftCurve(pose));
    add(makeStation(pose));
    for (let i = 0; i < 2; i++) add(makeLeftCurve(pose));
    add(makeSlope(pose, true));
    add(makeSlope(pose, true));
    add(makeStraight(pose));
    add(makeStation(pose));
    add(makeStraight(pose));
    add(makeSlope(pose, false));
    add(makeSlope(pose, false));
    for (let i = 0; i < 2; i++) add(makeLeftCurve(pose));
    add(makeCrossing(pose));
    for (let i = 0; i < 2; i++) add(makeLeftCurve(pose));

    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // Y字分岐で2線に分かれる駅（駅2本の連結）→ 踏切 → 坂を上って高架 → 坂を下りる（ループ）+ 街並み
  const createJunctionStationPreset = () => {
    store.saveToHistory();
    store.rails = [];
    store.isRailsLocked = false;
    store.gameMode = "build";

    let pose: Pose = { point: [-11.83, 0, 3], theta: 0 };

    const add = (r: Rail) => {
      store.rails.push(r);
      pose = poseFromRailEnd(r);
    };
    const portPose = (r: Rail, side: "start" | "branch"): Pose => {
      const port = railPorts(r).find((p) => p.side === side) as RailPort;
      return { point: port.point, theta: port.heading };
    };

    for (let i = 0; i < 3; i++) add(makeStraight(pose));
    // 分かれる側の分岐（end 側の線 → branch 側の線の順に駅を2本ずつ置く）
    const diverge = makeSwitch(pose, "y");
    add(diverge);
    add(makeRightCurve(pose));
    add(makeStation(pose));
    add(makeStation(pose));
    add(makeRightCurve(pose));
    const mergePose = pose;
    pose = portPose(diverge, "branch");
    add(makeLeftCurve(pose));
    add(makeStation(pose));
    add(makeStation(pose));
    add(makeLeftCurve(pose));
    // 合流する側の分岐（左右対称なので、branch 側を end 側の線につなぐと反対側も閉じる）
    const merge = makeSwitch(mergePose, "y", "branch");
    store.rails.push(merge);
    pose = portPose(merge, "start");

    add(makeStraight(pose));
    add(makeCrossing(pose));
    add(makeStraight(pose));
    add(makeStraight(pose));
    add(makeLeftCurve(pose));
    add(makeLeftCurve(pose));
    add(makeStraight(pose));
    add(makeLeftCurve(pose));
    add(makeLeftCurve(pose));
    // 外へふくらんで坂を上り、高架を渡って下りる
    add(makeRightCurve(pose));
    add(makeLeftCurve(pose));
    add(makeSlope(pose, true));
    add(makeSlope(pose, true));
    add(makeStraight(pose));
    add(makeSlope(pose, false));
    add(makeSlope(pose, false));
    add(makeLeftCurve(pose));
    add(makeRightCurve(pose));
    add(makeLeftCurve(pose));
    add(makeLeftCurve(pose));
    add(makeStraight(pose));
    add(makeLeftCurve(pose));
    add(makeLeftCurve(pose));

    store.piers = generatePierCandidates(store.rails).map((c) => ({
      position: c.position,
      height: c.railHeight,
      rotation: [0, c.rotation, 0],
    }));
    const treePositions: [number, number][] = [
      [-6, 7],
      [-3, 6],
      [0, 7],
      [3, 6],
      [6, 7],
      [-12, 0],
      [12, 0],
      [-9, 6],
      [9, 6],
      [11, 5],
      [-7, -1],
      [7, -1],
    ];
    store.trees = treePositions.map(([x, z]) => ({ position: [x, 0, z] }));
    // 初期カメラから駅が隠れないよう、街並みは高架の奥に置く
    const buildingSpecs: [number, number, number][] = [
      [-6, -8, 1.5],
      [-4, -7, 2.1],
      [-2, -8, 2.7],
      [0, -7, 1.5],
      [2, -8, 2.1],
      [4, -7, 2.7],
      [-4, -1, 1.5],
      [4, -1, 2.1],
    ];
    const colors = ["#7FB3D5", "#85C1E9", "#5DADE2", "#A9CCE3", "#5499C7"];
    store.buildings = buildingSpecs.map(([x, z, height], idx) => ({
      position: [x, 0, z],
      height,
      color: colors[idx % colors.length],
    }));

    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // 複線の両端をUターンで折り返す（ループ）。両方の線が単線・複線ポイントで待避線に分かれ、4線の駅になる。複線の踏切つき。列車2編成
  const createDoubleTrackPreset = () => {
    store.saveToHistory();
    store.rails = [];
    store.isRailsLocked = false;
    store.gameMode = "build";

    // Uターンまで含めて原点のまわりに収まる位置から始める
    let pose: Pose = { point: [-11.3, 0, 1.6], theta: 0 };

    const add = (r: Rail) => {
      store.rails.push(r);
      pose = poseFromRailEnd(r);
    };
    const portPose = (r: Rail, side: "start" | "branch"): Pose => {
      const port = railPorts(r).find((p) => p.side === side) as RailPort;
      return { point: port.point, theta: port.heading };
    };
    // 待避線つきの駅（進行方向の右 = 複線の外側へ分かれ、駅2本の後で戻る）
    const addPassingLoop = () => {
      const diverge = makeSwitch(pose, "double-right");
      add(diverge);
      add(makeStation(pose));
      add(makeStation(pose));
      const mergePose = pose;
      pose = portPose(diverge, "branch");
      add(makeStation(pose));
      add(makeStation(pose));
      const merge = makeSwitch(mergePose, "double-left", "end");
      store.rails.push(merge);
      pose = portPose(merge, "start");
    };

    // 手前の線（東へ）。左へ曲がるところは外側なので複線外側曲線
    add(makeStraight(pose));
    add(makeCrossing(pose));
    add(makeStraight(pose));
    add(makeLeftCurve(pose, RAIL_DOUBLE_CURVE_RADIUS));
    add(makeStraight(pose));
    add(makeRightCurve(pose));
    add(makeStraight(pose));
    addPassingLoop();
    add(makeStraight(pose));
    add(makeUTurn(pose, "left"));
    // 奥の線（西へ）。手前の線を逆にたどり、手前が内側だったカーブは複線外側曲線にする
    add(makeStraight(pose));
    addPassingLoop();
    add(makeStraight(pose));
    add(makeLeftCurve(pose, RAIL_DOUBLE_CURVE_RADIUS));
    add(makeStraight(pose));
    add(makeRightCurve(pose));
    add(makeStraight(pose));
    add(makeCrossing(pose));
    add(makeStraight(pose));
    add(makeUTurn(pose, "left"));

    // 2編成目（色は1編成目と違うもの）
    if (store.trains.length < 2) {
      const used = store.trains.map((t) => t.customization.bodyColor);
      const preset = TRAIN_COLOR_PRESETS.find((p) => !used.includes(p.colors.bodyColor)) ?? TRAIN_COLOR_PRESETS[1];
      store.addTrain({ model: "commuter", ...preset.colors }, DEFAULT_CAR_COUNT);
    }

    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // JSONファイルからプリセットデータをロード
  const loadCurveSlopePreset = async () => {
    try {
      const presetModule = await import("../data/curve_slope_preset.json");
      const presetData = presetModule.default;

      store.rails = [];
      store.trees = [];
      store.buildings = [];
      store.piers = [];
      store.isRailsLocked = false;
      store.gameMode = "build";

      if (presetData.rails && Array.isArray(presetData.rails)) {
        store.rails = presetData.rails as Rail[];
      }
      if (presetData.trees && Array.isArray(presetData.trees)) {
        store.trees = presetData.trees as TreeData[];
      }
      if (presetData.buildings && Array.isArray(presetData.buildings)) {
        store.buildings = presetData.buildings as BuildingData[];
      }
      if (presetData.piers && Array.isArray(presetData.piers)) {
        store.piers = presetData.piers as PierData[];
      }
      if (presetData.isRailsLocked) {
        store.isRailsLocked = presetData.isRailsLocked;
      }
      if (presetData.gameMode) {
        store.gameMode = presetData.gameMode as GameMode;
      }

      store.resetGhosts();
      store.resetToOrbit();
      store.incrementTrainKey();

      const totalItems = store.rails.length + store.trees.length + store.buildings.length + store.piers.length;
      store.showNotification(`曲線スローププリセットを読み込みました（${totalItems}個のオブジェクト）`, "success");
      store.clearHistory();
    } catch (error) {
      console.error("プリセット読み込みエラー:", error);
      store.showNotification("プリセットの読み込みに失敗しました", "error");
    }
  };

  return {
    createOvalPreset,
    createSCurvePreset,
    createSlopeUpDownCurvesPreset,
    createJunctionStationPreset,
    createDoubleTrackPreset,
    loadCurveSlopePreset,
  };
}
