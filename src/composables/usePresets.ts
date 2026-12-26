import { useGameStore } from "../stores/game";
import { countObjects } from "../stores/storage";
import {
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
  type RailPort,
} from "../geometry";
import { RAIL_DOUBLE_CURVE_RADIUS } from "../constants/rail";
import { BUILDING_KINDS } from "../constants/scenery";
import { DEFAULT_CAR_COUNT, nextTrainCustomization } from "../constants/train";
import type { Rail, Pose } from "../types/rail";
import type { Vec3 } from "../types/common";
import type { TreeData, BuildingData, BuildingKind, FerrisWheelData, LampData, PierData } from "../types/gameObjects";

type RailMaker = (pose: Pose) => Rail;

const up: RailMaker = (pose) => makeSlope(pose, true);
const down: RailMaker = (pose) => makeSlope(pose, false);
const left: RailMaker = (pose) => makeLeftCurve(pose);
const right: RailMaker = (pose) => makeRightCurve(pose);
const straight: RailMaker = (pose) => makeStraight(pose);
const station: RailMaker = (pose) => makeStation(pose);
const crossing: RailMaker = (pose) => makeCrossing(pose);
const outerLeft: RailMaker = (pose) => makeLeftCurve(pose, RAIL_DOUBLE_CURVE_RADIUS);
const uTurn: RailMaker = (pose) => makeUTurn(pose, "left");

/** start から順にレールをつないでいく */
const layTrack = (start: Pose = { point: [0, 0, 0], theta: 0 }) => {
  const rails: Rail[] = [];
  let pose = start;
  const add = (...makers: RailMaker[]) => {
    for (const make of makers) {
      const rail = make(pose);
      rails.push(rail);
      pose = poseFromRailEnd(rail);
    }
  };
  const portPose = (rail: Rail, side: "start" | "branch"): Pose => {
    const port = railPorts(rail).find((p) => p.side === side) as RailPort;
    return { point: port.point, theta: port.heading };
  };
  /**
   * 分岐 diverge で2線に分かれ、分岐 merge で1線に戻る区間を足す
   * end 側の線（main）→ branch 側の線（side）の順に置き、main の終わりに merge をつなぐ
   */
  const addPassing = (diverge: RailMaker, main: RailMaker[], side: RailMaker[], merge: RailMaker) => {
    const switchRail = diverge(pose);
    rails.push(switchRail);
    pose = poseFromRailEnd(switchRail);
    add(...main);
    const mergePose = pose;
    pose = portPose(switchRail, "branch");
    add(...side);
    const mergeRail = merge(mergePose);
    rails.push(mergeRail);
    pose = portPose(mergeRail, "start");
  };
  return { rails, add, addPassing };
};

/** プリセットに置くビル。高さと色は、その種類のものを順に使う */
const presetBuilding = (kind: BuildingKind, i: number) => {
  const { heights, colors } = BUILDING_KINDS[kind];
  return { kind, height: heights[i % heights.length], color: colors[i % colors.length] };
};

/**
 * プリセット線路生成composable
 */
export function usePresets() {
  const store = useGameStore();

  /** 今の線路・木・ビル・街灯・観覧車・橋脚をプリセットのものに置き換え、運転モードにする（「元に戻す」で戻せる） */
  const applyPreset = (preset: {
    rails: Rail[];
    trees?: TreeData[];
    buildings?: BuildingData[];
    lamps?: LampData[];
    ferrisWheels?: FerrisWheelData[];
    piers?: PierData[];
  }) => {
    store.saveToHistory();
    store.rails = preset.rails;
    store.trees = preset.trees ?? [];
    store.buildings = preset.buildings ?? [];
    store.lamps = preset.lamps ?? [];
    store.ferrisWheels = preset.ferrisWheels ?? [];
    store.piers = preset.piers ?? [];
    store.isRailsLocked = true;
    store.gameMode = "run";
  };

  // オーバル（1直線 + 左半円 + 1直線 + 左半円 = 計10本）
  const createOvalPreset = () => {
    const { rails, add } = layTrack();
    add(straight, left, left, left, left);
    add(straight, left, left, left, left);
    applyPreset({ rails });
  };

  // 左→右の S 字を往復につないだループ
  const createSCurvePreset = () => {
    const { rails, add } = layTrack();
    add(left, right, left, right, left, right, left, right, right, right);
    add(straight, straight, straight, right);
    add(right, left, right, left, right, left, right, left, right, right, right);
    add(straight, straight, straight, right, right);

    // 線路の周りにオブジェクトを配置
    const placeAround = (count: number, distance: number) => {
      const rnd = (min: number, max: number) => Math.random() * (max - min) + min;
      return Array.from({ length: count }, (): Vec3 => {
        const rail = rails[Math.floor(Math.random() * rails.length)];
        const angle = rnd(0, Math.PI * 2);
        const dx = Math.cos(angle) * distance + rnd(-0.8, 0.8);
        const dz = Math.sin(angle) * distance + rnd(-0.8, 0.8);
        return [rail.position[0] + dx, 0, rail.position[2] + dz];
      });
    };
    applyPreset({
      rails,
      trees: placeAround(5, 3.0).map((position) => ({ position })),
      buildings: placeAround(5, 4.5).map((position, i) => ({
        position,
        ...presetBuilding((["office", "apartment", "shop"] as const)[i % 3], i),
      })),
    });
  };

  // 坂上り→坂下り→カーブx4→坂上り→坂下り→カーブx4（ループ）
  const createSlopeUpDownCurvesPreset = () => {
    const { rails, add } = layTrack();
    const elevatedStation = [up, up, straight, station, straight, down, down];
    add(...elevatedStation, left, left, station, left, left);
    add(...elevatedStation, left, left, crossing, left, left);
    applyPreset({ rails });
  };

  // Y字分岐で2線に分かれる駅（駅2本の連結）→ 踏切 → 坂を上って高架 → 坂を下りる（ループ）+ 街並み
  const createJunctionStationPreset = () => {
    const { rails, add, addPassing } = layTrack({ point: [-11.83, 0, 3], theta: 0 });
    add(straight, straight, straight);
    addPassing(
      (pose) => makeSwitch(pose, "y"),
      [right, station, station, right],
      [left, station, station, left],
      // 左右対称なので、branch 側を end 側の線につなぐと反対側も閉じる
      (pose) => makeSwitch(pose, "y", "branch"),
    );
    add(straight, crossing, straight, straight, left, left, straight, left, left);
    // 外へふくらんで坂を上り、高架を渡って下りる
    add(right, left, up, up, straight, down, down, left, right);
    add(left, left, straight, left, left);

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
    // 初期カメラから駅が隠れないよう、街並みは高架の奥に置く
    const buildingSpecs: [number, number, BuildingKind][] = [
      [-6, -8, "apartment"],
      [-4, -7, "office"],
      [-2, -8, "tower"],
      [0, -7, "office"],
      [2, -8, "apartment"],
      [4, -7, "office"],
      [-4, -1, "shop"],
      [4, -1, "shop"],
    ];
    // 駅の両脇・踏切の手前・商店の前。腕は線路や店の前の道の側へ向ける
    const lampSpecs: [number, number, number][] = [
      [-5, 5, Math.PI],
      [-1, 5, Math.PI],
      [4, 4, Math.PI],
      [8, 4, Math.PI],
      [-3, 1, 0],
      [2, 1, 0],
      [-4, 0, 0],
      [4, 0, 0],
    ];
    applyPreset({
      rails,
      trees: treePositions.map(([x, z]) => ({ position: [x, 0, z] })),
      buildings: buildingSpecs.map(([x, z, kind], i) => ({
        position: [x, 0, z],
        ...presetBuilding(kind, i),
      })),
      lamps: lampSpecs.map(([x, z, yaw]) => ({ position: [x, 0, z], rotation: [0, yaw, 0] })),
      ferrisWheels: [{ position: [0, 0, -2] }],
      piers: generatePierCandidates(rails).map((c) => ({
        position: c.position,
        height: c.railHeight,
        rotation: [0, c.rotation, 0],
      })),
    });
  };

  // 複線の両端をUターンで折り返す（ループ）。両方の線が単線・複線ポイントで待避線に分かれ、4線の駅になる。複線の踏切つき。列車2編成
  const createDoubleTrackPreset = () => {
    // Uターンまで含めて原点のまわりに収まる位置から始める
    const { rails, add, addPassing } = layTrack({ point: [-11.3, 0, 1.6], theta: 0 });
    // 待避線つきの駅（進行方向の右 = 複線の外側へ分かれ、駅2本の後で戻る）
    const addPassingStation = () =>
      addPassing(
        (pose) => makeSwitch(pose, "double-right"),
        [station, station],
        [station, station],
        (pose) => makeSwitch(pose, "double-left", "end"),
      );

    // 手前の線（東へ）。左へ曲がるところは外側なので複線外側曲線
    add(straight, crossing, straight, outerLeft, straight, right, straight);
    addPassingStation();
    add(straight, uTurn);
    // 奥の線（西へ）。手前の線を逆にたどり、手前が内側だったカーブは複線外側曲線にする
    add(straight);
    addPassingStation();
    add(straight, outerLeft, straight, right, straight, crossing, straight, uTurn);
    applyPreset({ rails });

    // 2編成目（色は1編成目と違うもの）
    if (store.trains.length < 2) {
      store.addTrain(nextTrainCustomization(store.trains.map((t) => t.customization)), DEFAULT_CAR_COUNT);
    }
  };

  /** JSONファイル（保存データと同じ形）のプリセットを読み込む */
  const loadJsonPreset = async (name: string, load: () => Promise<{ default: unknown }>) => {
    try {
      const { default: data } = await load();
      // 読み込んだデータは使い回されるので、編集で書き換わらないように複製する
      const preset = structuredClone(data) as Parameters<typeof applyPreset>[0];
      applyPreset(preset);
      store.showNotification(`${name}プリセットを読み込みました（${countObjects(store)}個のオブジェクト）`, "success");
    } catch (error) {
      console.error("プリセット読み込みエラー:", error);
      store.showNotification("プリセットの読み込みに失敗しました", "error");
    }
  };

  const loadCurveSlopePreset = () => loadJsonPreset("曲線スロープ", () => import("../data/curve_slope_preset.json"));

  // 曲線スロープを広げた線路と、夜に光る街並み
  const loadNightCityPreset = () =>
    loadJsonPreset("夜景の街", () => import("../data/curve_slope_extended_preset.json"));

  return {
    createOvalPreset,
    createSCurvePreset,
    createSlopeUpDownCurvesPreset,
    createJunctionStationPreset,
    createDoubleTrackPreset,
    loadCurveSlopePreset,
    loadNightCityPreset,
  };
}
