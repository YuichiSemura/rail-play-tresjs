import { ref, computed, shallowRef } from "vue";
import { defineStore } from "pinia";
import type { Rail } from "../types/rail";
import type { CarPose, GameMode, TimeOfDay, Vec3 } from "../types/common";
import type {
  TreeData,
  BuildingData,
  BuildingKind,
  FerrisWheelData,
  LampData,
  PierData,
  ToolType,
  HistoryState,
} from "../types/gameObjects";
import type { GhostTrain, SavedRoute, SavedTrain, Train, TrainPlacement } from "../types/train";
import {
  CAR_SPACING,
  DEFAULT_CAR_COUNT,
  HEIGHT_OFFSET,
  MAX_TRAINS,
  TRACK_LENGTH_PER_TRAIN,
  nextTrainCustomization,
} from "../constants/train";
import { pickBuilding } from "../constants/scenery";
import type { FollowPose } from "../utils/followCamera";
import { uid } from "../utils/id";
import {
  analyzeTrack,
  crossingUnits as findCrossingUnits,
  conversionIds,
  isFullStraight,
  layoutTrackside,
  nearestGroundRail,
  planClosing,
  planInsertion,
  segmentLength,
  stationPlatforms as findStationPlatforms,
  staysConnectedWithout,
  withType,
  type StationPlatform,
} from "../geometry";
import { RAIL_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";

export type CameraMode = "orbit" | "front" | "follow";

const ORBIT_INITIAL_POSITION: Vec3 = [15, 8, 15];
const ORBIT_INITIAL_ROTATION: Vec3 = [0, 0, 0];

const MAX_HISTORY_SIZE = 50;

// 駅・踏切に変えるレールを、床の上の点から選べる距離
const CONVERT_REACH = 0.6;

/** 線路がまだないときの、最初の列車の姿勢 */
const makeInitialCarPoses = (cars: number): CarPose[] =>
  Array.from({ length: cars }, (_, i) => ({
    position: [-(i * CAR_SPACING), HEIGHT_OFFSET, 0] as Vec3,
    rotation: [0, Math.PI / 2, 0] as Vec3,
  }));

/**
 * 中央ゲームストア
 * 全ゲーム状態を集約し、composable とコンポーネントが直接参照する single source of truth
 */
export const useGameStore = defineStore("game", () => {
  // ============================
  // ゲームオブジェクト
  // ============================
  const rails = ref<Rail[]>([]);
  const trees = ref<TreeData[]>([]);
  const buildings = ref<BuildingData[]>([]);
  const lamps = ref<LampData[]>([]);
  const ferrisWheels = ref<FerrisWheelData[]>([]);
  const piers = ref<PierData[]>([]);

  // ============================
  // ゲーム制御
  // ============================
  const gameMode = ref<GameMode>("build");
  const selectedTool = ref<ToolType>("none");
  const isRailsLocked = ref(false);
  const currentTitle = ref("");
  const helpDialog = ref(false);
  /** 選んだ時間帯。保存しない */
  const timeOfDay = ref<TimeOfDay>("day");
  /** 夜の光のにじみ。保存しない */
  const bloomEnabled = ref(true);
  /** 描画に使う時間帯。配置とカスタムは、線路や色が見やすいよう常に昼にする */
  const sceneTime = computed<TimeOfDay>(() => (gameMode.value === "run" ? timeOfDay.value : "day"));

  // ============================
  // 列車
  // ============================
  const makeTrain = (number: number, customization: Train["customization"], cars = DEFAULT_CAR_COUNT): Train => ({
    id: uid("train"),
    number,
    customization: { ...customization },
    cars,
    speed: 1,
    running: false,
    reversing: false,
    status: "stopped",
  });
  const trains = ref<Train[]>([makeTrain(1, nextTrainCustomization([]))]);
  /** 操作とカメラの対象の列車 */
  const selectedTrainId = ref(trains.value[0].id);
  const selectedTrain = computed(() => trains.value.find((t) => t.id === selectedTrainId.value) ?? trains.value[0]);
  /** 列車ごとの全車両の姿勢（先頭から順）。毎フレーム丸ごと差し替える。線路に置かれていない列車は入らない */
  const trainPoses = shallowRef<Record<string, CarPose[]>>({
    [trains.value[0].id]: makeInitialCarPoses(trains.value[0].cars),
  });
  /** 保存データから復元した列車の、まだ線路に置いていない場所（置いたら空にする） */
  const savedTrainRoutes = shallowRef<Record<string, SavedRoute>>({});
  /** 列車の今の場所を返す関数。場所は useTrainRunner が持つので、そこから登録する */
  let trainRouteSource: (id: string) => SavedRoute | undefined = () => undefined;
  const setTrainRouteSource = (source: typeof trainRouteSource) => {
    trainRouteSource = source;
  };
  /** 増やすと、すべての列車を置き直す */
  const trainKey = ref(0);
  /** 分岐レールごとに、start から入ったときに進む側（未設定は end）。保存しない */
  const switchStates = ref<Record<string, "end" | "branch">>({});
  /** 「とまれ」にした駅レール（未設定は「すすめ」）。保存しない */
  const stationStops = ref<Record<string, boolean>>({});
  /** 列車が近づいているか通っていて、赤色灯が点滅している踏切レール。保存しない */
  const ringingCrossingIds = shallowRef<ReadonlySet<string>>(new Set());
  /** 赤色灯の2つのうち、今光っているほう */
  const crossingPhase = ref<0 | 1>(0);
  /** 列車を線路に置く操作の途中なら、その内容 */
  const trainPlacement = ref<TrainPlacement | null>(null);
  const ghostTrain = shallowRef<GhostTrain | null>(null);
  /** 停止中の列車を押している（ドラッグで視点が動かないようにする） */
  const trainGrabbed = ref(false);

  // ============================
  // カメラ
  // ============================
  const cameraMode = ref<CameraMode>("orbit");
  const cameraPosition = ref<Vec3>([...ORBIT_INITIAL_POSITION]);
  const cameraRotation = ref<Vec3>([...ORBIT_INITIAL_ROTATION]);
  /** 車両注視カメラが追う点と向き（毎フレーム入れ替える。車両注視でなければ null） */
  const followPose = shallowRef<FollowPose | null>(null);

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
  const ghostTree = ref<{ position: Vec3; rotation?: Vec3 } | null>(null);
  const ghostBuilding = ref<BuildingData | null>(null);
  /** 置くビルの種類（random はおまかせ） */
  const buildingChoice = ref<BuildingKind | "random">("random");
  /** 次に置くビル。プレビューと同じものを置くため、置く前に決めておく */
  const nextBuilding = ref(pickBuilding(buildingChoice.value));
  const rollNextBuilding = () => {
    nextBuilding.value = pickBuilding(buildingChoice.value);
  };
  const ghostLamp = ref<LampData | null>(null);
  const ghostFerrisWheel = ref<FerrisWheelData | null>(null);
  const ghostPier = ref<{
    position: Vec3;
    height?: number;
    rotation?: Vec3;
  } | null>(null);
  const pierCandidates = ref<
    Array<{
      position: Vec3;
      height: number;
      rotation: Vec3;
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
    lamps: lamps.value,
    ferrisWheels: ferrisWheels.value,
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
    lamps.value = historyState.lamps;
    ferrisWheels.value = historyState.ferrisWheels;
    piers.value = historyState.piers;
    gameMode.value = historyState.gameMode;
    isRailsLocked.value = historyState.isRailsLocked;
    currentTitle.value = historyState.currentTitle;
  };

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
    ghostTrain.value = null;
    trainPlacement.value = {
      trainId: null,
      customization: nextTrainCustomization(trains.value.map((t) => t.customization)),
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
    savedTrainRoutes.value = {};
    selectedTrainId.value = trains.value[0].id;
    setAllTrainsRunning(false);
  };

  /** 保存する列車の一覧（場所はリアクティブではない） */
  const captureTrains = (): SavedTrain[] =>
    trains.value.map(({ id, number, customization, cars, speed }) => ({
      number,
      customization,
      cars,
      speed,
      route: trainRouteSource(id) ?? savedTrainRoutes.value[id],
    }));

  /** 保存した列車に入れ替える（止まった状態にする）。線路に置くのは useTrainRunner */
  const restoreTrains = (saved: SavedTrain[]) => {
    cancelTrainPlacement();
    const routes: Record<string, SavedRoute> = {};
    trains.value = saved.map(({ number, customization, cars, speed, route }) => {
      const train = { ...makeTrain(number, customization, cars), speed };
      if (route) routes[train.id] = route;
      return train;
    });
    savedTrainRoutes.value = routes;
    selectedTrainId.value = trains.value[0].id;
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
    ghostLamp.value = null;
    ghostFerrisWheel.value = null;
    ghostPier.value = null;
    pierCandidates.value = [];
    lastPointer.value = null;
  };

  /** 自由視点 → 先頭カメラ → 追いかけるカメラ の順に切り替える */
  const toggleCameraMode = () => {
    const next = { orbit: "front", front: "follow", follow: "orbit" } as const;
    cameraMode.value = next[cameraMode.value];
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

  const canRunTrain = computed(() => trackAnalysis.value.complete);

  /** レールを取り除いても、残りが1つにつながったままか（線路が2つに分かれないようにする） */
  const canRemoveRail = (id: string): boolean => staysConnectedWithout(trackGraph.value, id);

  /** カーソルに最も近いつなぎ目に直線レールを挿入したときの線路（保存データは変えない） */
  const planStraightInsertion = (x: number, z: number) =>
    planInsertion(
      { rails: rails.value, graph: trackGraph.value, piers: piers.value, length: straightLength.value },
      x,
      z,
    );

  /** レールを取り除いたあとの線路（保存データは変えない）。線路が2つに分かれるなら、間を詰める */
  const planRemoval = (id: string): { rails: Rail[]; moved: Rail[]; piers: PierData[] } | { error: string } => {
    const rest = rails.value.filter((r) => r.id !== id);
    if (canRemoveRail(id)) return { rails: rest, moved: [], piers: piers.value };
    const plan = planClosing({ rails: rails.value, graph: trackGraph.value, piers: piers.value }, id);
    if ("error" in plan) return plan;
    const moved = new Map(plan.moved.map((r) => [r.id, r]));
    return { ...plan, rails: rest.map((r) => moved.get(r.id) ?? r) };
  };

  /** 削除ツールの選択中に、クリックすると消えるレール（消せなければ null）と、ずれる線路（移動後の位置） */
  const removalPreview = computed((): { id: string | null; moved: Rail[] } => {
    const none = { id: null, moved: [] };
    const id = hoveredRailId.value;
    if (gameMode.value !== "build" || selectedTool.value !== "delete") return none;
    if (id === null || !rails.value.some((r) => r.id === id)) return none;
    const plan = planRemoval(id);
    return "error" in plan ? none : { id, moved: plan.moved };
  });
  const ghostClosedRails = computed(() => removalPreview.value.moved);
  const closedRailIds = computed(() => new Set(ghostClosedRails.value.map((r) => r.id)));

  /** 駅・踏切ツールの選択中に、変えられるレール（それ以外のときは空） */
  const convertibleRails = computed(() =>
    gameMode.value === "build" && (selectedTool.value === "station" || selectedTool.value === "crossing")
      ? correctedRails.value.filter(isFullStraight)
      : [],
  );
  const convertibleRailIds = computed(() => new Set(convertibleRails.value.map((r) => r.id)));

  /** 床の上の点に最も近い、変えられるレール。細いレールを外しても選べるよう、近く（CONVERT_REACH 以内）なら選ぶ */
  const nearestConvertibleRail = (x: number, z: number): Rail | null =>
    nearestGroundRail(convertibleRails.value, x, z, CONVERT_REACH);

  /** 駅・踏切の両側の形（レール id ごと）。保存せず、隣の線路の位置から求める */
  const tracksideLayouts = computed(() => layoutTrackside(correctedRails.value));

  /** 踏切レールごとの、1つの踏切に見えるレール */
  const crossingUnits = computed(() => findCrossingUnits(correctedRails.value));

  /** 線路ごとのホーム。「とまれ／すすめ」はこの単位で切り替える */
  const stationPlatforms = computed(() => findStationPlatforms(trackGraph.value, tracksideLayouts.value));

  /** 列車が止まる駅レール（「とまれ」のホームの全レール） */
  const stopRailIds = computed(
    () =>
      new Set(
        stationPlatforms.value
          .filter(({ railIds }) => railIds.some((id) => stationStops.value[id]))
          .flatMap(({ railIds }) => railIds),
      ),
  );

  /** ホームの「とまれ／すすめ」を切り替える */
  const toggleStation = ({ railIds }: StationPlatform) => {
    const stop = !stopRailIds.value.has(railIds[0]);
    for (const id of railIds) stationStops.value[id] = stop;
  };

  /** 駅・踏切ツールの選択中に、クリックすると変わるレール（カーソルが指しているレールと、一緒に変わるレール） */
  const hoveredConversionIds = computed(() => {
    const type = selectedTool.value;
    const id = hoveredRailId.value;
    if (id === null || !convertibleRailIds.value.has(id) || (type !== "station" && type !== "crossing")) {
      return new Set<string>();
    }
    return conversionIds(correctedRails.value, id, type);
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
    rails.value = withType(rails.value, conversionIds(correctedRails.value, id, type), revert ? "straight" : type);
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
    lamps,
    ferrisWheels,
    piers,
    // ゲーム制御
    gameMode,
    selectedTool,
    isRailsLocked,
    currentTitle,
    helpDialog,
    timeOfDay,
    sceneTime,
    bloomEnabled,
    // 列車
    trains,
    selectedTrainId,
    selectedTrain,
    trainPoses,
    trainKey,
    savedTrainRoutes,
    switchStates,
    ringingCrossingIds,
    crossingPhase,
    trainPlacement,
    ghostTrain,
    trainGrabbed,
    maxTrains,
    // カメラ
    cameraMode,
    cameraPosition,
    cameraRotation,
    followPose,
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
    stationPlatforms,
    crossingUnits,
    stopRailIds,
    ghostRail,
    ghostMovedRails,
    removalPreview,
    ghostClosedRails,
    closedRailIds,
    ghostTree,
    ghostBuilding,
    ghostLamp,
    ghostFerrisWheel,
    buildingChoice,
    nextBuilding,
    rollNextBuilding,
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
    undo,
    redo,
    saveCurrentForRedo,
    saveCurrentForUndo,
    clearHistory,
    getCurrentState,
    saveToHistory,
    restoreState,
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
    setTrainRouteSource,
    captureTrains,
    restoreTrains,
    resetTrainPoses,
    incrementTrainKey,
    resetGhosts,
    toggleCameraMode,
    resetToOrbit,
    correctedRails,
    trackGraph,
    openPorts,
    notifyLoopCloseIssue,
    isLoopComplete,
    canRunTrain,
    canRemoveRail,
    planStraightInsertion,
    planRemoval,
    nearestConvertibleRail,
    convertRail,
    toggleSwitch,
    toggleStation,
  };
});
