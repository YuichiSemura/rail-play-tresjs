import { ref, computed, shallowRef } from "vue";
import { defineStore } from "pinia";
import type { Rail } from "../types/rail";
import type { CarPose, GameMode, Vec3 } from "../types/common";
import type { TreeData, BuildingData, PierData, ToolType, HistoryState } from "../types/gameObjects";
import type { GhostTrain, Train, TrainPlacement } from "../types/train";
import {
  CAR_SPACING,
  DEFAULT_CAR_COUNT,
  HEIGHT_OFFSET,
  MAX_TRAINS,
  TRACK_LENGTH_PER_TRAIN,
  TRAIN_COLOR_PRESETS,
} from "../constants/train";
import { uid } from "../utils/id";
import { useRailsGeometry, type TracksideLayout } from "../composables/useRailsGeometry";
import { RAIL_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";

export type CameraMode = "orbit" | "front" | "follow";

const ORBIT_INITIAL_POSITION: [number, number, number] = [15, 8, 15];
const ORBIT_INITIAL_ROTATION: [number, number, number] = [0, 0, 0];

const MAX_HISTORY_SIZE = 50;

// 駅・踏切に変えるレールを、床の上の点から選べる距離
const CONVERT_REACH = 0.6;

/** 線路がまだないときの、最初の列車の姿勢 */
const makeInitialCarPoses = (cars: number): CarPose[] =>
  Array.from({ length: cars }, (_, i) => ({
    position: [-(i * CAR_SPACING), HEIGHT_OFFSET, 0] as [number, number, number],
    rotation: [0, Math.PI / 2, 0] as [number, number, number],
  }));

/**
 * 中央ゲームストア
 * 全ゲーム状態を集約し、composable とコンポーネントが直接参照する single source of truth
 */
export const useGameStore = defineStore("game", () => {
  const {
    analyzeTrack,
    makeStraight,
    transformRail,
    railPorts,
    canPlaceRail,
    isFullStraight,
    crossingGroup,
    tracksideLayout,
    segmentLength,
  } = useRailsGeometry();

  // ============================
  // ゲームオブジェクト
  // ============================
  const rails = ref<Rail[]>([]);
  const trees = ref<TreeData[]>([]);
  const buildings = ref<BuildingData[]>([]);
  const piers = ref<PierData[]>([]);

  // ============================
  // ゲーム制御
  // ============================
  const gameMode = ref<GameMode>("build");
  const selectedTool = ref<ToolType>("none");
  const isRailsLocked = ref(false);
  const currentTitle = ref("");
  const isRestoring = ref(false);
  const helpDialog = ref(false);

  // ============================
  // 列車
  // ============================
  const makeTrain = (number: number, customization: Train["customization"], cars = DEFAULT_CAR_COUNT): Train => ({
    id: uid("train"),
    number,
    customization: { ...customization },
    cars,
    speed: 1,
    stopAtStations: true,
    running: false,
    reversing: false,
    status: "stopped",
  });
  const trains = ref<Train[]>([makeTrain(1, { model: "commuter", ...TRAIN_COLOR_PRESETS[0].colors })]);
  /** 操作とカメラの対象の列車 */
  const selectedTrainId = ref(trains.value[0].id);
  const selectedTrain = computed(() => trains.value.find((t) => t.id === selectedTrainId.value) ?? trains.value[0]);
  /** 列車ごとの全車両の姿勢（先頭から順）。毎フレーム丸ごと差し替える。線路に置かれていない列車は入らない */
  const trainPoses = shallowRef<Record<string, CarPose[]>>({
    [trains.value[0].id]: makeInitialCarPoses(trains.value[0].cars),
  });
  /** 増やすと、すべての列車を置き直す */
  const trainKey = ref(0);
  /** 分岐レールごとに、start から入ったときに進む側（未設定は end）。保存しない */
  const switchStates = ref<Record<string, "end" | "branch">>({});
  /** 列車を線路に置く操作の途中なら、その内容 */
  const trainPlacement = ref<TrainPlacement | null>(null);
  const ghostTrain = shallowRef<GhostTrain | null>(null);
  /** 停止中の列車を押している（ドラッグで視点が動かないようにする） */
  const trainGrabbed = ref(false);

  // ============================
  // カメラ
  // ============================
  const cameraMode = ref<CameraMode>("orbit");
  const cameraPosition = ref<[number, number, number]>([...ORBIT_INITIAL_POSITION]);
  const cameraRotation = ref<[number, number, number]>([...ORBIT_INITIAL_ROTATION]);
  const followTarget = ref<[number, number, number]>([0, 0, 0]);

  // ============================
  // ゴーストプレビュー
  // ============================
  const lastPointer = ref<{ x: number; z: number } | null>(null);
  const placementYaw = ref(0);
  /** 分岐レールの置き方（diverge: 端から分かれる / merge: 端に向かって合流する） */
  const switchFacing = ref<"diverge" | "merge">("diverge");
  /** 直線レールの長さ（1 / ½ / ¼ 本分） */
  const straightLength = ref(RAIL_STRAIGHT_FULL_LENGTH);
  /** 直線レールの置き方（extend: 空いている端につなぐ / insert: つなぎ目に挿入する） */
  const straightPlacement = ref<"extend" | "insert">("extend");
  /** カーブの半径（通常 / 複線外側曲線） */
  const curveRadius = ref(RAIL_CURVE_RADIUS);
  /** カーソルが指しているレール（駅・踏切ツールで変える対象） */
  const hoveredRailId = ref<string | null>(null);
  const ghostRail = ref<Rail | null>(null);
  /** 挿入でずれる側のレール（移動後の位置） */
  const ghostMovedRails = ref<Rail[]>([]);
  const ghostTree = ref<{ position: [number, number, number]; rotation?: [number, number, number] } | null>(null);
  const ghostBuilding = ref<{
    position: [number, number, number];
    height?: number;
    color?: string;
    rotation?: [number, number, number];
  } | null>(null);
  const ghostPier = ref<{
    position: [number, number, number];
    height?: number;
    rotation?: [number, number, number];
  } | null>(null);
  const pierCandidates = ref<
    Array<{
      position: [number, number, number];
      height: number;
      rotation: [number, number, number];
    }>
  >([]);

  // ============================
  // 通知（旧 useNotification）
  // ============================
  const snackbar = ref(false);
  const snackbarText = ref("");
  const snackbarColor = ref("success");
  const confirmDialog = ref(false);
  const confirmTitle = ref("");
  const confirmMessage = ref("");
  const confirmAction = ref<(() => void) | null>(null);

  const showNotification = (message: string, color: "success" | "error" | "warning" = "success") => {
    snackbarText.value = message;
    snackbarColor.value = color;
    snackbar.value = true;
  };

  const showConfirmDialog = (title: string, message: string, action: () => void) => {
    confirmTitle.value = title;
    confirmMessage.value = message;
    confirmAction.value = action;
    confirmDialog.value = true;
  };

  const executeConfirmAction = () => {
    if (confirmAction.value) {
      confirmAction.value();
    }
    confirmDialog.value = false;
    confirmAction.value = null;
  };

  // ============================
  // 履歴（旧 useHistory）
  // ============================
  const undoStack = ref<HistoryState[]>([]);
  const redoStack = ref<HistoryState[]>([]);
  const canUndo = computed(() => undoStack.value.length > 0);
  const canRedo = computed(() => redoStack.value.length > 0);

  const captureState = (state: HistoryState): HistoryState => JSON.parse(JSON.stringify(state)) as HistoryState;

  const pushHistory = (currentState: HistoryState) => {
    const snapshot = captureState(currentState);
    undoStack.value.push(snapshot);
    if (undoStack.value.length > MAX_HISTORY_SIZE) {
      undoStack.value.shift();
    }
    redoStack.value = [];
  };

  const undo = (): HistoryState | null => {
    if (!canUndo.value) return null;
    return undoStack.value.pop() ?? null;
  };

  const redo = (): HistoryState | null => {
    if (!canRedo.value) return null;
    return redoStack.value.pop() ?? null;
  };

  const saveCurrentForRedo = (currentState: HistoryState) => {
    redoStack.value.push(captureState(currentState));
  };

  const saveCurrentForUndo = (currentState: HistoryState) => {
    undoStack.value.push(captureState(currentState));
  };

  const clearHistory = () => {
    undoStack.value = [];
    redoStack.value = [];
  };

  /** 現在の状態スナップショットを取得 */
  const getCurrentState = (): HistoryState => ({
    rails: rails.value,
    trees: trees.value,
    buildings: buildings.value,
    piers: piers.value,
    gameMode: gameMode.value,
    isRailsLocked: isRailsLocked.value,
    currentTitle: currentTitle.value,
  });

  /** 現在の状態を履歴に保存 */
  const saveToHistory = () => {
    pushHistory(getCurrentState());
  };

  /** 履歴状態を復元 */
  const restoreState = (historyState: HistoryState) => {
    rails.value = historyState.rails;
    trees.value = historyState.trees;
    buildings.value = historyState.buildings;
    piers.value = historyState.piers;
    gameMode.value = historyState.gameMode;
    isRailsLocked.value = historyState.isRailsLocked;
    currentTitle.value = historyState.currentTitle;
  };

  // ============================
  // セーブ情報
  // ============================
  const saveDataInfo = ref<{
    timestamp: number;
    title?: string;
    railsCount: number;
    treesCount: number;
    buildingsCount: number;
    piersCount: number;
  } | null>(null);

  // ============================
  // アクション
  // ============================
  const incrementTrainKey = () => {
    trainKey.value++;
  };

  const cancelTrainPlacement = () => {
    trainPlacement.value = null;
    ghostTrain.value = null;
  };

  const setTrainRunning = (train: Train, running: boolean) => {
    if (running && trainPlacement.value?.trainId === train.id) cancelTrainPlacement();
    train.running = running;
    if (!running) train.reversing = false;
  };
  const setAllTrainsRunning = (running: boolean) => {
    for (const train of trains.value) setTrainRunning(train, running);
  };

  /** 逆向きにする（走行中なら、止まってから向きを変えて発車する）。止まる前にもう一度呼ぶと取り消す */
  const toggleReverse = (train: Train) => {
    train.reversing = !train.reversing;
  };

  /** 線路の長さで決まる編成数の上限 */
  const maxTrains = computed(() => {
    const length = trackAnalysis.value.rails.reduce((sum, r) => sum + segmentLength(r), 0);
    return Math.max(1, Math.min(MAX_TRAINS, Math.floor(length / TRACK_LENGTH_PER_TRAIN)));
  });

  /** 停止中の列車を持ち上げる。できなければ理由を知らせて false を返す */
  const liftTrain = (train: Train): boolean => {
    if (train.status !== "stopped" || train.running) {
      showNotification("走っている列車は持ち上げられません。先に「停止」で止めてください", "warning");
      return false;
    }
    selectedTrainId.value = train.id;
    ghostTrain.value = null;
    trainPlacement.value = { trainId: train.id, customization: train.customization, cars: train.cars };
    return true;
  };

  /** 列車を足す操作を始める（線路に置くまでは足さない） */
  const startAddTrain = () => {
    if (trains.value.length >= maxTrains.value) return;
    const used = trains.value.map((t) => t.customization.bodyColor);
    const preset =
      TRAIN_COLOR_PRESETS.find((p) => !used.includes(p.colors.bodyColor)) ??
      TRAIN_COLOR_PRESETS[trains.value.length % TRAIN_COLOR_PRESETS.length];
    ghostTrain.value = null;
    trainPlacement.value = {
      trainId: null,
      customization: { model: "commuter", ...preset.colors },
      cars: DEFAULT_CAR_COUNT,
    };
  };

  /** 停止中の列車を1編成足して選ぶ */
  const addTrain = (customization: Train["customization"], cars: number): Train => {
    let number = 1;
    while (trains.value.some((t) => t.number === number)) number++;
    const train = makeTrain(number, customization, cars);
    trains.value.push(train);
    selectedTrainId.value = train.id;
    return train;
  };

  /** 列車を外す（最後の1編成は残す） */
  const removeTrain = (id: string) => {
    if (trains.value.length <= 1) return;
    if (trainPlacement.value?.trainId === id) cancelTrainPlacement();
    trains.value = trains.value.filter((t) => t.id !== id);
    if (selectedTrainId.value === id) selectedTrainId.value = trains.value[0].id;
  };

  /** 列車を最初の1編成だけに戻す */
  const resetTrains = () => {
    cancelTrainPlacement();
    trains.value = [trains.value[0]];
    selectedTrainId.value = trains.value[0].id;
    setAllTrainsRunning(false);
  };

  /** 線路に置かれていないときの表示に戻す */
  const resetTrainPoses = () => {
    trainPoses.value = { [trains.value[0].id]: makeInitialCarPoses(trains.value[0].cars) };
  };

  const resetGhosts = () => {
    hoveredRailId.value = null;
    ghostRail.value = null;
    ghostMovedRails.value = [];
    ghostTree.value = null;
    ghostBuilding.value = null;
    ghostPier.value = null;
    pierCandidates.value = [];
    lastPointer.value = null;
  };

  const resetToOrbit = () => {
    cameraMode.value = "orbit";
    cameraPosition.value = [...ORBIT_INITIAL_POSITION];
    cameraRotation.value = [...ORBIT_INITIAL_ROTATION];
  };

  /** 線路全体のつながりと、結合部のあそびで輪を閉じた結果。保存データ自体は変えない */
  const trackAnalysis = computed(() => analyzeTrack(rails.value));

  /** 描画用のレール列（並びは保存データと同じ。完成時は補正後、それ以外は保存データそのもの） */
  const correctedRails = computed(() => trackAnalysis.value.rails);

  /** 列車が走る線路のつながり（ポートは correctedRails のもの） */
  const trackGraph = computed(() => trackAnalysis.value.graph);

  /** どのレールともつながっていない端（次のレールを置ける場所） */
  const openPorts = computed(() => trackAnalysis.value.openPorts);

  /** 端どうしが近くまで来ているのにつながらない理由（該当しなければ null） */
  const loopCloseIssue = computed(() => {
    const issue = trackAnalysis.value.issue;
    if (!issue) return null;
    switch (issue.reason) {
      case "height":
        return "つなぐ先の端と高さが合っていないため、周回線路になりません";
      case "heading":
        return `つなぐ先の端と向きが${Math.round(Math.abs((issue.headingDiff * 180) / Math.PI))}°ずれているため、周回線路になりません`;
      case "play":
        return "つなぐ先の端との位置のずれが大きすぎるため、周回線路になりません";
    }
  });

  /** ループにならない理由があれば通知（レール配置直後に呼ぶ） */
  const notifyLoopCloseIssue = () => {
    if (loopCloseIssue.value) {
      showNotification(loopCloseIssue.value, "warning");
    }
  };

  /** 周回判定（すべての端がつながり、行き止まりがない）+ 自動モード切替 */
  const isLoopComplete = (): boolean => {
    const isConnected = trackAnalysis.value.complete;
    if (isConnected && !isRailsLocked.value) {
      isRailsLocked.value = true;
      gameMode.value = "run";
    }
    return isConnected;
  };

  const canRunTrain = computed(() => isLoopComplete());

  /** レールを取り除いても、残りが1つにつながったままか（線路が2つに分かれないようにする） */
  const canRemoveRail = (id: string): boolean => {
    const { ports, partner } = trackGraph.value;
    const neighbors = new Map<string, string[]>();
    ports.forEach((port, i) => {
      const list = neighbors.get(port.rail.id) ?? [];
      if (partner[i] !== -1) list.push(ports[partner[i]].rail.id);
      neighbors.set(port.rail.id, list);
    });
    neighbors.delete(id);
    const first = neighbors.keys().next();
    if (first.done) return true;
    const seen = new Set([first.value]);
    const queue = [first.value];
    while (queue.length > 0) {
      for (const next of neighbors.get(queue.pop() as string) ?? []) {
        if (next === id || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen.size === neighbors.size;
  };

  /**
   * カーソルに最も近いつなぎ目に直線レールを挿入したときの線路（保存データは変えない）
   * つなぎ目で線路を2つに切り、レールの少ない側を、挿入するレールの長さだけ平行移動する
   * つなぎ目が輪の一部（切っても線路が分かれない）のときは挿入できない
   */
  const planStraightInsertion = (
    x: number,
    z: number,
  ): { inserted: Rail; moved: Rail[]; piers: PierData[] } | { error: string } => {
    const { ports, partner } = trackGraph.value;
    let joint = -1;
    let minDistance = Number.POSITIVE_INFINITY;
    ports.forEach((port, i) => {
      if (partner[i] < i) return; // 未接続と、ペアの2つ目は除く
      const distance = Math.hypot(port.point[0] - x, port.point[2] - z);
      if (distance < minDistance) {
        minDistance = distance;
        joint = i;
      }
    });
    if (joint === -1) return { error: "レールを挿入できるつなぎ目がありません" };

    // つなぎ目を切ったときに、片側から届くレール
    const cut = [joint, partner[joint]];
    const neighbors = new Map<string, string[]>();
    ports.forEach((port, i) => {
      const list = neighbors.get(port.rail.id) ?? [];
      if (partner[i] !== -1 && !cut.includes(i)) list.push(ports[partner[i]].rail.id);
      neighbors.set(port.rail.id, list);
    });
    const far = new Set([ports[cut[1]].rail.id]);
    const queue = [ports[cut[1]].rail.id];
    while (queue.length > 0) {
      for (const next of neighbors.get(queue.pop() as string) ?? []) {
        if (far.has(next)) continue;
        far.add(next);
        queue.push(next);
      }
    }
    if (far.has(ports[cut[0]].rail.id)) return { error: "輪になっている部分には挿入できません" };

    // レールの少ない側を動かす。動かさない側の端から、挿入するレールを延ばす
    const moveFar = far.size * 2 <= neighbors.size;
    const fixed = ports[moveFar ? cut[0] : cut[1]];
    const movedSource = rails.value.filter((r) => far.has(r.id) === moveFar);
    const inserted = makeStraight({ point: fixed.point, theta: fixed.heading }, straightLength.value);
    const to = inserted.connections.end;
    const moved = movedSource.map((r) => transformRail(r, fixed.point, to, 0));
    if (![inserted, ...moved].every(canPlaceRail)) return { error: "線路がエリア外に出るため挿入できません" };

    // 動く側のレールの端の真下にある橋脚も一緒に動かす（切ったつなぎ目の橋脚は残す）
    const near = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.1;
    const movedPoints = movedSource.flatMap(railPorts).map((p) => p.point);
    const dx = to[0] - fixed.point[0];
    const dz = to[2] - fixed.point[2];
    const movedPiers = piers.value.map((pier) =>
      !near(pier.position, fixed.point) && movedPoints.some((q) => near(pier.position, q))
        ? { ...pier, position: [pier.position[0] + dx, pier.position[1], pier.position[2] + dz] as Vec3 }
        : pier,
    );
    return { inserted, moved, piers: movedPiers };
  };

  /** 駅・踏切ツールの選択中に、変えられるレール（それ以外のときは空） */
  const convertibleRails = computed(() =>
    gameMode.value === "build" && (selectedTool.value === "station" || selectedTool.value === "crossing")
      ? correctedRails.value.filter(isFullStraight)
      : [],
  );
  const convertibleRailIds = computed(() => new Set(convertibleRails.value.map((r) => r.id)));

  /** 床の上の点に最も近い、変えられるレール。細いレールを外しても選べるよう、近く（CONVERT_REACH 以内）なら選ぶ */
  const nearestConvertibleRail = (x: number, z: number): Rail | null => {
    let nearest: Rail | null = null;
    let minDistance = CONVERT_REACH;
    for (const rail of convertibleRails.value) {
      const { start, end } = rail.connections;
      if (start[1] > 1e-3) continue; // 高架は床の上の点と見た目の位置がずれるので、レールを直接指したときだけ選ぶ
      const dx = end[0] - start[0];
      const dz = end[2] - start[2];
      const t = Math.max(0, Math.min(1, ((x - start[0]) * dx + (z - start[2]) * dz) / (dx * dx + dz * dz)));
      const distance = Math.hypot(start[0] + dx * t - x, start[2] + dz * t - z);
      if (distance < minDistance) {
        minDistance = distance;
        nearest = rail;
      }
    }
    return nearest;
  };

  /** 駅・踏切の両側の形（レール id ごと）。保存せず、隣の線路の位置から求める */
  const layoutTrackside = (list: Rail[]) => {
    const layouts = new Map<string, TracksideLayout>();
    for (const rail of list) {
      if (rail.type === "station" || rail.type === "crossing") layouts.set(rail.id, tracksideLayout(rail, list));
    }
    return layouts;
  };
  const tracksideLayouts = computed(() => layoutTrackside(correctedRails.value));

  /** id のレールを変えるとき、一緒に変わるレール。駅は1本ずつ、踏切は複線の隣も一緒 */
  const conversionIds = (id: string, type: "station" | "crossing"): Set<string> => {
    const rail = correctedRails.value.find((r) => r.id === id);
    if (!rail || !isFullStraight(rail)) return new Set();
    return new Set(type === "crossing" ? crossingGroup(rail, correctedRails.value).map((r) => r.id) : [id]);
  };

  /** ids のレールの種類を変えたレール列。形とつながりは変わらない */
  const withType = (list: Rail[], ids: Set<string>, type: "straight" | "station" | "crossing") =>
    list.map((r) => (ids.has(r.id) && isFullStraight(r) ? { ...r, type } : r));

  /** 駅・踏切ツールの選択中に、クリックすると変わるレール（カーソルが指しているレールと、一緒に変わるレール） */
  const hoveredConversionIds = computed(() => {
    const type = selectedTool.value;
    const id = hoveredRailId.value;
    if (id === null || !convertibleRailIds.value.has(id) || (type !== "station" && type !== "crossing")) {
      return new Set<string>();
    }
    return conversionIds(id, type);
  });

  /** 駅・踏切に変えたときのプレビュー（すでに同じ種類なら、直線に戻るので出さない） */
  const ghostConversion = computed(() => {
    const type = selectedTool.value;
    const ids = hoveredConversionIds.value;
    if (ids.size === 0 || (type !== "station" && type !== "crossing")) return [];
    if (correctedRails.value.find((r) => r.id === hoveredRailId.value)?.type === type) return [];
    const converted = withType(correctedRails.value, ids, type);
    const layouts = layoutTrackside(converted);
    // 複線の片方だけがすでに踏切なら、残りの分だけを出す
    const current = new Map(correctedRails.value.map((r) => [r.id, r.type]));
    return converted
      .filter((r) => ids.has(r.id) && current.get(r.id) !== type)
      .map((rail) => ({ rail, layout: layouts.get(rail.id) }));
  });

  /** 直線レールを駅・踏切に変える（同じ種類なら直線に戻す） */
  const convertRail = (id: string, type: "station" | "crossing") => {
    const revert = rails.value.find((r) => r.id === id)?.type === type;
    rails.value = withType(rails.value, conversionIds(id, type), revert ? "straight" : type);
  };

  /** 分岐レールの進む側を切り替える */
  const toggleSwitch = (id: string) => {
    switchStates.value[id] = switchStates.value[id] === "branch" ? "end" : "branch";
  };

  return {
    // ゲームオブジェクト
    rails,
    trees,
    buildings,
    piers,
    // ゲーム制御
    gameMode,
    selectedTool,
    isRailsLocked,
    currentTitle,
    isRestoring,
    helpDialog,
    // 列車
    trains,
    selectedTrainId,
    selectedTrain,
    trainPoses,
    trainKey,
    switchStates,
    trainPlacement,
    ghostTrain,
    trainGrabbed,
    maxTrains,
    // カメラ
    cameraMode,
    cameraPosition,
    cameraRotation,
    followTarget,
    // ゴーストプレビュー
    lastPointer,
    placementYaw,
    switchFacing,
    straightLength,
    straightPlacement,
    curveRadius,
    hoveredRailId,
    convertibleRailIds,
    hoveredConversionIds,
    ghostConversion,
    tracksideLayouts,
    ghostRail,
    ghostMovedRails,
    ghostTree,
    ghostBuilding,
    ghostPier,
    pierCandidates,
    // 通知
    snackbar,
    snackbarText,
    snackbarColor,
    confirmDialog,
    confirmTitle,
    confirmMessage,
    showNotification,
    showConfirmDialog,
    executeConfirmAction,
    // 履歴
    canUndo,
    canRedo,
    pushHistory,
    undo,
    redo,
    saveCurrentForRedo,
    saveCurrentForUndo,
    clearHistory,
    getCurrentState,
    saveToHistory,
    restoreState,
    // セーブ情報
    saveDataInfo,
    // アクション
    cancelTrainPlacement,
    setTrainRunning,
    setAllTrainsRunning,
    toggleReverse,
    liftTrain,
    startAddTrain,
    addTrain,
    removeTrain,
    resetTrains,
    resetTrainPoses,
    incrementTrainKey,
    resetGhosts,
    resetToOrbit,
    correctedRails,
    trackGraph,
    openPorts,
    notifyLoopCloseIssue,
    isLoopComplete,
    canRunTrain,
    canRemoveRail,
    planStraightInsertion,
    nearestConvertibleRail,
    convertRail,
    toggleSwitch,
  };
});
