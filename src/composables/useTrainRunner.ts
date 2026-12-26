import { watch, onUnmounted } from "vue";
import { useGameStore } from "../stores/game";
import { useTrackRoute, type Occupancy, type Route } from "./useTrackRoute";
import { TRAIN_GAP, TRAIN_OVERHANG, trainLength } from "../constants/train";
import { RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";
import type { CarPose, Vec3 } from "../types/common";
import type { Train, TrainStatus } from "../types/train";

/** 1編成の、毎フレーム変わる状態 */
type Motion = { route: Route; speed: number; occupancy: Occupancy[] };

/** 先頭のカメラに渡す、選んでいる列車の姿勢 */
export type TrainPosePayload = {
  rotation: Vec3;
  leadCarPosition: Vec3;
  lookAheadYaw?: number;
  frontCameraPosition?: Vec3;
  /** 前のフレームから続いていない（向きを変えた・別の列車を選んだ・置き直した） */
  cut: boolean;
  /** 前のフレームからの秒数 */
  dt: number;
};

/**
 * 列車の運行制御とアニメーション管理
 *
 * - 列車の状態（store.trains）のうち、毎フレーム変わる速度と線路上の位置は、ここが編成ごとに持つ（リアクティブにしない）
 * - 線路上の位置の計算は useTrackRoute にまかせる
 *
 * 【列車どうしの間隔】
 * - 各列車は、進む先の線路をたどり、ほかの列車の TRAIN_GAP 手前で止まれる速度までしか出さない。
 *   線路のつながりでたどるので、隣の複線の列車には反応しない
 * - 分岐レールは1編成ずつ使う。ほかの列車がいるか、先に予約していれば手前で待つ。
 *   予約は、止まるのに要る距離まで近づいた順（同じフレームなら store.trains の順）で、手前で止まる列車は予約しない
 */
export function useTrainRunner() {
  const store = useGameStore();
  const track = useTrackRoute();

  // 60fps 時の従来の進行量（speed * 0.008 * 平均レール長 / フレーム）を秒速に換算
  const SPEED_PER_SEC = 0.008 * 60;
  // 加減速: 最高速度からの停止を最大 BRAKE_TIME 秒・最大 BRAKE_DISTANCE の距離に収める
  const BRAKE_TIME = 2.5;
  const BRAKE_DISTANCE = 4;
  const STOP_EPS = 1e-3;
  // ほかの列車まであとこれだけの所で、これより遅ければ「待っている」とみなす（遅い列車の後ろを走っている間は含めない）
  const WAITING_DISTANCE = 0.02;
  const WAITING_SPEED = 0.01;
  // ほかの列車を探す距離。向かってくる列車は、互いの制動距離を足した分だけ手前で見つける
  const TRAFFIC_HORIZON = 2 * BRAKE_DISTANCE + TRAIN_GAP;
  // タブ復帰時などの大きなフレーム間隔で瞬間移動しないための上限
  const MAX_DT = 0.1;
  // 踏切の赤色灯: 列車が着く CROSSING_WARNING_TIME 秒前（遅くても CROSSING_WARNING_DISTANCE 手前）から点滅する
  const CROSSING_WARNING_TIME = 3;
  const CROSSING_WARNING_DISTANCE = 2;
  const CROSSING_BLINK_INTERVAL = 0.45;

  const motions = new Map<string, Motion>();
  /** 分岐レールの id → 予約した列車の id */
  const reservations = new Map<string, string>();
  let lastTime: number | null = null;
  let animId: number | null = null;
  // カメラが前のフレームから続かないとき true
  let cameraCut = false;
  let lastEmittedId = "";
  // 赤色灯が今の側で光っている秒数
  let blinkTime = 0;

  /** 編成の姿勢を画面に反映する */
  const publish = (id: string, motion: Motion) => {
    store.trainPoses = { ...store.trainPoses, [id]: track.carPoses(motion.route) };
  };

  const setStatus = (train: Train, status: TrainStatus) => {
    if (train.status !== status) train.status = status;
  };

  /**
   * 「とまれ」の駅の停車点までの距離（BRAKE_DISTANCE 以内になければ null。それより遠ければ減速の必要はない）
   * 停車点 = 編成の中央が駅の中心に来るときの先頭車両の位置。今の分岐の向きでたどる
   * 駅レールが連結していれば1つの駅とみなし、その全体の中央で止まる
   * 停車点にいるか、停車点を過ぎても編成の中央が駅の中で止まっているなら 0（「すすめ」になるまで発車しない）
   */
  const distanceToStationStop = ({ route, speed }: Motion): number | null => {
    if (store.stopRailIds.size === 0) return null;
    const half = trainLength(route.cars) / 2;
    // 駅だけで輪になっていても終わるよう、たどる本数に上限を設ける
    const maxSteps = store.rails.length;
    // 長い編成では先頭が駅を出てから中央が駅に来るので、編成の中央のある駅の入口までさかのぼる
    const sections: { stop: boolean; start: number }[] = [];
    for (const { step, start } of track.stepsBehind(route)) {
      const stop = store.stopRailIds.has(step.rail.id) && sections.length <= maxSteps;
      sections.unshift({ stop, start });
      if (start <= -half && !stop) break;
    }
    let count = 0;
    for (const { step, start } of track.stepsAhead(route)) {
      if (count > 0) sections.push({ stop: store.stopRailIds.has(step.rail.id) && count <= maxSteps, start });
      if (count++ > 0 && start >= BRAKE_DISTANCE && !sections[sections.length - 1].stop) break;
    }

    let stationStart: number | null = null;
    for (const { stop, start } of sections) {
      if (stop) {
        stationStart ??= start;
        continue;
      }
      if (stationStart === null) continue;
      const d = (stationStart + start) / 2 + half;
      if (d >= -STOP_EPS || (speed === 0 && start >= -half)) return Math.max(0, d);
      stationStart = null;
    }
    return null;
  };

  /**
   * ほかの列車にぶつからずに進める距離
   *
   * @param reach 先頭車両が、駅や停止の操作で止まるまでに進む距離。この手前にある分岐だけを予約する
   */
  const distanceToTraffic = (id: string, motion: Motion, reach: number): number => {
    for (const [railId, holder] of reservations) {
      if (holder === id) reservations.delete(railId);
    }
    const own = new Set(motion.occupancy.map((o) => o.railId));
    const others = [...motions].filter(([otherId]) => otherId !== id).map(([, other]) => other);
    if (others.length === 0) return Number.POSITIVE_INFINITY;

    for (const { step, start } of track.stepsAhead(motion.route)) {
      const entry = start - TRAIN_OVERHANG; // 編成の先頭の端から区間の入口まで
      if (entry > TRAFFIC_HORIZON) break;
      const railId = step.rail.id;
      if (step.isSwitch) {
        if (own.has(railId)) continue;
        const holder = reservations.get(railId);
        const used = others.some((o) => o.occupancy.some((occ) => occ.railId === railId));
        if (used || (holder !== undefined && holder !== id)) return Math.max(0, entry - TRAIN_GAP);
        if (entry <= BRAKE_DISTANCE + TRAIN_GAP && reach > entry) reservations.set(railId, id);
        continue;
      }
      let limit = Number.POSITIVE_INFINITY;
      for (const other of others) {
        for (const occ of other.occupancy) {
          if (occ.railId !== railId) continue;
          const near = start + (step.reversed ? step.length - occ.to : occ.from);
          const far = start + (step.reversed ? step.length - occ.from : occ.to);
          if (near + far < 0) continue; // 自分より後ろ
          const gap = Math.max(0, near - TRAIN_OVERHANG - TRAIN_GAP);
          // 向かってくる列車とは、空いている距離を半分ずつ使う
          const approaching = occ.reversed !== step.reversed && other.speed > 0;
          limit = Math.min(limit, approaching ? gap / 2 : gap);
        }
      }
      if (limit !== Number.POSITIVE_INFINITY) return limit;
    }
    return Number.POSITIVE_INFINITY;
  };

  const move = (motion: Motion, dist: number) => {
    if (dist <= 0) return false;
    track.moveRoute(motion.route, dist);
    motion.occupancy = track.occupiedRails(motion.route);
    return true;
  };

  /**
   * 1編成の速度を更新して進める（停止・逆向き・駅・ほかの列車に合わせて減速する）
   *
   * @returns 位置か向きが変わったか
   */
  const advance = (train: Train, motion: Motion, dt: number): boolean => {
    let turned = false;
    if (train.reversing && motion.speed === 0) {
      motion.route = track.reverseRoute(motion.route);
      motion.occupancy = track.occupiedRails(motion.route);
      train.reversing = false;
      turned = true;
      if (train.id === store.selectedTrain.id) cameraCut = true;
    }

    // 基準は直線1本分の長さ（短い直線を多く使っても遅くならないよう、レールの平均の長さには比例させない）
    const maxSpeed = train.speed * SPEED_PER_SEC * RAIL_STRAIGHT_FULL_LENGTH;
    const going = train.running && !train.reversing;
    // 止まる途中で速度の設定を下げても、減速が弱くならないようにする
    const base = Math.max(maxSpeed, motion.speed);
    const accel = Math.max(base / BRAKE_TIME, (base * base) / (2 * BRAKE_DISTANCE));

    const stopDist = distanceToStationStop(motion);
    const brakingDist = (motion.speed * motion.speed) / (2 * accel);
    const reach = Math.min(going ? Number.POSITIVE_INFINITY : brakingDist, stopDist ?? Number.POSITIVE_INFINITY);
    const trafficDist = distanceToTraffic(train.id, motion, reach);
    const limit = Math.min(trafficDist, stopDist ?? Number.POSITIVE_INFINITY);

    motion.speed = going ? Math.min(maxSpeed, motion.speed + accel * dt) : Math.max(0, motion.speed - accel * dt);
    // 止まる点までに止まれる速度 v = √(2ad) を上限にする
    motion.speed = Math.min(motion.speed, Math.sqrt(2 * accel * limit));

    const step = motion.speed * dt;
    const waiting = trafficDist < WAITING_DISTANCE && Math.min(step, limit) <= WAITING_SPEED * dt;
    let moved: boolean;
    if (motion.speed > 0 && step >= limit - STOP_EPS) {
      moved = move(motion, limit);
      motion.speed = 0;
    } else {
      moved = move(motion, step);
    }

    if (train.reversing) setStatus(train, "reversing");
    else if (!train.running) setStatus(train, motion.speed > 0 ? "stopping" : "stopped");
    else if (motion.speed === 0 && limit === stopDist) setStatus(train, "station");
    else setStatus(train, waiting ? "waiting" : "running");
    return moved || turned;
  };

  /** 経路の場所に列車を置けるか（ほかの列車と TRAIN_GAP 以上あき、分岐レールを一緒に使わない） */
  const canPlace = (route: Route, exceptId: string | null): boolean => {
    const wanted = track.occupiedRails(route, TRAIN_GAP);
    for (const [id, other] of motions) {
      if (id === exceptId) continue;
      for (const a of wanted) {
        for (const b of other.occupancy) {
          if (a.railId === b.railId && (a.isSwitch || (a.from < b.to && b.from < a.to))) return false;
        }
      }
    }
    return true;
  };

  /** 列車を経路の場所に、止まった状態で置く */
  const placeTrain = (id: string, route: Route) => {
    const motion: Motion = { route, speed: 0, occupancy: track.occupiedRails(route) };
    motions.set(id, motion);
    if (id === store.selectedTrain.id) cameraCut = true;
    publish(id, motion);
  };

  /** 外した列車を片付け、線路に置かれていない列車を空いている場所に置く */
  const syncTrains = () => {
    for (const id of motions.keys()) {
      if (store.trains.some((t) => t.id === id)) continue;
      motions.delete(id);
      const { [id]: _, ...rest } = store.trainPoses;
      store.trainPoses = rest;
    }
    for (const [railId, holder] of reservations) {
      if (!motions.has(holder)) reservations.delete(railId);
    }
    if (motions.size === store.trains.length) return;

    // 保存データの列車は、保存したときの場所に置く
    for (const train of store.trains) {
      const saved = store.savedTrainRoutes[train.id];
      if (!saved || motions.has(train.id)) continue;
      const route = track.restoreRoute(saved, train.cars);
      if (route) placeTrain(train.id, route);
    }
    store.savedTrainRoutes = {};

    const failed: Train[] = [];
    for (const train of store.trains) {
      if (motions.has(train.id)) continue;
      const initial = track.makeInitialRoute(train.cars);
      const route = canPlace(initial, null) ? initial : findFreeRoute(train.cars);
      if (route) placeTrain(train.id, route);
      else failed.push(train);
    }
    if (failed.length > 0) {
      for (const train of failed) store.removeTrain(train.id);
      store.showNotification(`線路に空きがないため、列車を${failed.length}編成外しました`, "warning");
    }
  };

  const findFreeRoute = (cars: number): Route | null => {
    const INTERVAL = 10; // 点を飛ばす間隔（0.5 ごとに調べる）
    const samples = track.trackSamples.value;
    for (let i = 0; i < samples.length; i += INTERVAL) {
      const route = track.makeRouteAt(samples[i], false, cars);
      if (canPlace(route, null)) return route;
    }
    return null;
  };

  /** 車両数を変えた列車の編成を伸び縮みさせる（先頭はそのまま）。後ろのほかの列車にぶつかるなら元に戻す */
  const resizeTrains = () => {
    for (const train of store.trains) {
      const motion = motions.get(train.id);
      if (!motion || motion.route.cars === train.cars) continue;
      const route = track.resizeRoute(motion.route, train.cars);
      if (train.cars > motion.route.cars && !canPlace(route, train.id)) {
        train.cars = motion.route.cars;
        store.showNotification("後ろのほかの列車に近すぎるため、車両を増やせません", "warning");
        continue;
      }
      motion.route = route;
      motion.occupancy = track.occupiedRails(route);
      publish(train.id, motion);
    }
  };

  // カメラ追従のコールバック
  const trainPoseCallbacks: Array<(pose: TrainPosePayload) => void> = [];

  const onTrainPose = (callback: (pose: TrainPosePayload) => void) => {
    trainPoseCallbacks.push(callback);
    return () => {
      const index = trainPoseCallbacks.indexOf(callback);
      if (index > -1) trainPoseCallbacks.splice(index, 1);
    };
  };

  /** カメラ追従用に、選んでいる列車の先頭車両の位置・回転を配信 */
  const emitTrainPose = (dt: number) => {
    const id = store.selectedTrain.id;
    const motion = motions.get(id);
    const poses: CarPose[] | undefined = store.trainPoses[id];
    if (!motion || !poses) return;
    const { route } = motion;
    const lead = track.poseAt(route, 0);

    // 距離ベース先読み: 先頭車両から LOOK_AHEAD_DIST 先の接線方向を取得
    const LOOK_AHEAD_DIST = 1.5;
    // フロントカメラの位置: 先頭車両から FRONT_CAMERA_AHEAD 先の線路上の点
    // （接線方向へ直線で伸ばすと、カーブでは外側へ膨らむ）
    const FRONT_CAMERA_AHEAD = 0.85;

    const pose: TrainPosePayload = {
      rotation: [lead.rotation[0], lead.rotation[1] - Math.PI, lead.rotation[2]],
      leadCarPosition: poses[0].position,
      lookAheadYaw: track.poseAt(route, LOOK_AHEAD_DIST).rotation[1] - Math.PI,
      frontCameraPosition: track.poseAt(route, FRONT_CAMERA_AHEAD).position,
      cut: cameraCut || id !== lastEmittedId,
      dt,
    };
    cameraCut = false;
    lastEmittedId = id;
    for (const callback of trainPoseCallbacks) callback(pose);
  };

  /** 列車が近づいているか通っている踏切を点滅させる。手前で止まっている列車には反応しない */
  const updateCrossings = (dt: number) => {
    const ringing = new Set<string>();
    const ring = (railId: string) => {
      for (const id of store.crossingUnits.get(railId) ?? []) ringing.add(id);
    };
    if (store.crossingUnits.size > 0) {
      for (const { route, speed, occupancy } of motions.values()) {
        for (const { railId } of occupancy) ring(railId);
        if (speed === 0) continue;
        const reach = TRAIN_OVERHANG + Math.max(CROSSING_WARNING_DISTANCE, speed * CROSSING_WARNING_TIME);
        for (const { step, start } of track.stepsAhead(route)) {
          if (start > reach) break;
          ring(step.rail.id);
        }
      }
    }
    const current = store.ringingCrossingIds;
    if (ringing.size !== current.size || [...ringing].some((id) => !current.has(id))) {
      store.ringingCrossingIds = ringing;
    }
    if (ringing.size === 0) return;
    blinkTime += dt;
    if (blinkTime < CROSSING_BLINK_INTERVAL) return;
    blinkTime = 0;
    store.crossingPhase = store.crossingPhase === 0 ? 1 : 0;
  };

  const stopCrossings = () => {
    if (store.ringingCrossingIds.size > 0) store.ringingCrossingIds = new Set();
  };

  /** すべての列車を dt 秒だけ進める */
  const tick = (dt: number) => {
    if (store.correctedRails.length === 0 || !store.canRunTrain) return stopCrossings();
    syncTrains();
    if (store.gameMode === "build") return stopCrossings();

    const updated: Record<string, CarPose[]> = {};
    for (const train of store.trains) {
      const motion = motions.get(train.id);
      if (motion && advance(train, motion, dt)) updated[train.id] = track.carPoses(motion.route);
    }
    if (Object.keys(updated).length > 0) store.trainPoses = { ...store.trainPoses, ...updated };
    updateCrossings(dt);
    emitTrainPose(dt);
  };

  // Animation loop
  const loop = (time: number) => {
    const dt = lastTime === null ? 0 : Math.min(MAX_DT, (time - lastTime) / 1000);
    lastTime = time;
    tick(dt);
    animId = requestAnimationFrame(loop);
  };

  // Public methods
  const start = () => {
    if (animId === null && typeof window !== "undefined") {
      animId = requestAnimationFrame(loop);
    }
  };

  const stop = () => {
    if (animId !== null) {
      cancelAnimationFrame(animId);
      animId = null;
    }
    lastTime = null;
  };

  const reset = () => {
    motions.clear();
    reservations.clear();
    store.cancelTrainPlacement();
    store.resetTrainPoses();
  };

  store.setTrainRouteSource((id) => {
    const motion = motions.get(id);
    return motion && track.saveRoute(motion.route);
  });

  // Watch trainKey for reset (replaces resetTrain callback)
  watch(() => store.trainKey, reset);

  // 線路が変わったら、経路のポートの添字が使えなくなるので作り直す。同じ場所に残れない列車は、線路が完成した後に置き直す
  watch(
    () => store.trackGraph,
    () => {
      store.cancelTrainPlacement();
      reservations.clear();
      for (const [id, motion] of motions) {
        const route = track.restoreRoute(track.saveRoute(motion.route), motion.route.cars);
        if (route) {
          motion.route = route;
          motion.occupancy = track.occupiedRails(route);
          publish(id, motion);
        } else {
          motions.delete(id);
        }
      }
    },
  );

  watch(() => store.trains.map((t) => t.cars), resizeTrains);

  // 配置モードでは、すべての列車をその場で止める
  watch(
    () => store.gameMode,
    (mode) => {
      if (mode !== "run") store.cancelTrainPlacement();
      if (mode !== "build") return;
      store.setAllTrainsRunning(false);
      for (const train of store.trains) setStatus(train, "stopped");
      for (const motion of motions.values()) {
        motion.speed = 0;
      }
    },
  );

  // Auto-start if window is available
  start();

  // Cleanup on unmount
  onUnmounted(stop);

  return {
    track,
    onTrainPose,
    canPlace,
    placeTrain,
    tick,
    start,
    stop,
    reset,
  };
}
