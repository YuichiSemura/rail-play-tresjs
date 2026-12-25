import { watch, onUnmounted } from "vue";
import { useGameStore, type CarPose } from "../stores/game";
import { useRailsGeometry } from "./useRailsGeometry";
import {
  CAR_SPACING,
  CAR_COUNT,
  HEIGHT_OFFSET,
  WHEEL_BASE,
} from "../constants/train";
import {
  CURVE_SEGMENT_ANGLE as CURVE_ANGLE,
  RAIL_CURVE_RADIUS,
  RAIL_HEIGHT,
  RAIL_STRAIGHT_FULL_LENGTH,
} from "../constants/rail";
import type { Rail } from "../types/rail";
import type { PortSide, RouteStep } from "./useRailsGeometry";

/** 走行中の区間。entry / exit は store.trackGraph のポートの添字 */
type RunStep = RouteStep & { length: number; entry: number; exit: number };

/**
 * 電車の運行制御とアニメーション管理
 *
 * 【前提知識】
 * - 電車は複数車両（CAR_COUNT台）で構成され、各車両は一定間隔（CAR_SPACING）で配置
 * - 先頭車両は線路のつながり（store.trackGraph）をたどって進む。分岐レールには start 側から入ると
 *   store.switchStates の向きへ進み、end / branch 側から入るとそのまま合流する（スプリングポイント）
 * - 後続車両は、先頭車両が通ってきた区間の履歴をたどって位置を決める（分岐を切り替えても編成がちぎれない）
 * - 曲線では円弧に沿って移動し、スロープでは高度変化をease-in-outカーブで滑らかに補間
 * - カメラ追従のため、先頭車両の位置・回転情報をリアルタイムで配信
 *
 * 【座標系と回転の扱い】
 * - position: [x, y, z] 世界座標
 * - rotation: [pitch, yaw, roll] ピッチ（上下）、ヨー（左右回転）、ロール（横転）
 * - yaw角度: 0 = Z軸負方向、π/2 = X軸正方向
 */
export function useTrainRunner() {
  const store = useGameStore();
  const { segmentLength, switchPath, curveRadius, sCurvePose } = useRailsGeometry();

  // Internal state
  const initialPose: CarPose[] = Array.from({ length: CAR_COUNT }, (_, i) => ({
    position: [-(i * CAR_SPACING), HEIGHT_OFFSET, 0] as [number, number, number],
    rotation: [0, Math.PI / 2, 0] as [number, number, number],
  }));

  // 60fps 時の従来の進行量（trainSpeed * 0.008 * 平均レール長 / フレーム）を秒速に換算
  const SPEED_PER_SEC = 0.008 * 60;
  // 加減速: 最高速度からの停止を最大 BRAKE_TIME 秒・最大 BRAKE_DISTANCE の距離に収める
  const BRAKE_TIME = 2.5;
  const BRAKE_DISTANCE = 4;
  const STATION_DWELL_SEC = 3;
  const STOP_EPS = 1e-3;
  // タブ復帰時などの大きなフレーム間隔で瞬間移動しないための上限
  const MAX_DT = 0.1;

  const TRAIN_LENGTH = (CAR_COUNT - 1) * CAR_SPACING;
  // 後続車両（最後尾の後ろの車輪まで）の位置を決めるのに必要な履歴の長さ
  const HISTORY_LENGTH = TRAIN_LENGTH + WHEEL_BASE / 2;
  // 車輪の下端から車体の中心までの高さ（平らな所では、レールの上面から HEIGHT_OFFSET - RAIL_HEIGHT 上が中心）
  const WHEEL_TO_CENTER = HEIGHT_OFFSET - RAIL_HEIGHT;

  // 先頭車両が通ってきた区間（最後が今いる区間）と、その区間の中での進行距離。空なら次のフレームで初期位置に置く
  let steps: RunStep[] = [];
  let leadDist = 0;
  let currentSpeed = 0;
  let dwellRemaining = 0;
  let lastTime: number | null = null;
  let animId: number | null = null;

  /** 同じレールのうち、指定した側のポート */
  const siblingPort = (q: number, side: PortSide): number => {
    const { ports } = store.trackGraph;
    for (let i = Math.max(0, q - 2); i <= Math.min(ports.length - 1, q + 2); i++) {
      if (ports[i].rail === ports[q].rail && ports[i].side === side) return i;
    }
    return -1;
  };

  /**
   * ポート q から入ったときに出ていく側
   * （出ていったポートから逆算すると、入ってきた側になる。start 側から出た分岐レールには、今の向きの側から入ってきたとみなす）
   */
  const passSide = (q: number): PortSide => {
    const { rail, side } = store.trackGraph.ports[q];
    if (side !== "start") return "start";
    return rail.type === "switch" ? (store.switchStates[rail.id] ?? "end") : "end";
  };

  const makeStep = (entry: number, exit: number): RunStep => {
    const { ports } = store.trackGraph;
    const rail = ports[entry].rail;
    let step: RouteStep;
    if (rail.type === "switch") {
      const reversed = ports[entry].side !== "start";
      const to = (reversed ? ports[entry].side : ports[exit].side) as "end" | "branch";
      step = { rail: switchPath(rail, to), reversed };
    } else {
      step = { rail, reversed: ports[entry].side === "end" };
    }
    return { ...step, length: segmentLength(step.rail), entry, exit };
  };

  /** 次に通る区間（行き止まりなら null） */
  const nextStep = (step: RunStep): RunStep | null => {
    const q = store.trackGraph.partner[step.exit];
    return q === -1 ? null : makeStep(q, siblingPort(q, passSide(q)));
  };

  /** 手前の区間（行き止まりなら null） */
  const prevStep = (step: RunStep): RunStep | null => {
    const p = store.trackGraph.partner[step.entry];
    return p === -1 ? null : makeStep(siblingPort(p, passSide(p)), p);
  };

  /** 初期位置: 先頭車両を rails[0] の start に置き、後続車両の分の履歴を手前にさかのぼって作る */
  const initSteps = () => {
    steps = [makeStep(0, siblingPort(0, passSide(0)))];
    leadDist = 0;
    let behind = 0;
    while (behind < HISTORY_LENGTH) {
      const prev = prevStep(steps[0]);
      if (!prev) break;
      steps.unshift(prev);
      behind += prev.length;
    }
  };

  /** 先頭車両を dist だけ進め、後続車両に要らなくなった履歴を捨てる */
  const moveLead = (dist: number) => {
    leadDist += dist;
    let current = steps[steps.length - 1];
    while (leadDist > current.length) {
      const next = nextStep(current);
      if (!next) {
        leadDist = current.length;
        break;
      }
      leadDist -= current.length;
      steps.push(next);
      current = next;
    }
    let keep = steps.length - 1;
    let behind = leadDist;
    while (keep > 0 && behind < HISTORY_LENGTH) {
      keep--;
      behind += steps[keep].length;
    }
    if (keep > 0) steps.splice(0, keep);
  };

  /** 先頭車両から back だけ後ろの区間と進行度 t（履歴をたどる） */
  const locateBehind = (back: number): { step: RunStep; t: number } => {
    let i = steps.length - 1;
    let d = leadDist - back;
    while (d < 0 && i > 0) {
      i--;
      d += steps[i].length;
    }
    const step = steps[i];
    return { step, t: Math.max(0, Math.min(1, d / (step.length || 1))) };
  };

  /** 先頭車両から ahead だけ先の区間と進行度 t（今の分岐の向きでたどる） */
  const locateAhead = (ahead: number): { step: RunStep; t: number } => {
    let step = steps[steps.length - 1];
    let d = leadDist + ahead;
    while (d > step.length) {
      const next = nextStep(step);
      if (!next) {
        d = step.length;
        break;
      }
      d -= step.length;
      step = next;
    }
    return { step, t: Math.max(0, Math.min(1, d / (step.length || 1))) };
  };

  /**
   * 次の駅停車点までの距離（BRAKE_DISTANCE 以内に駅がなければ null。それより遠ければ減速の必要はない）
   * 停車点 = 編成の中央が駅の中心に来るときの先頭車両の位置。今の分岐の向きでたどる
   * 駅レールが連結していれば1つの駅とみなし、その全体の中央で1回だけ止まる
   * 停車直後の駅は距離 0 になるため除外する
   */
  const distanceToNextStop = (): number | null => {
    const trainHalf = TRAIN_LENGTH / 2;
    // 駅だけで輪になっていても止まるよう、たどる本数に上限を設ける
    const maxSteps = store.rails.length;
    let step: RunStep | null = steps[steps.length - 1];
    let acc = -leadDist; // 先頭車両から step の入口までの距離
    // 連結した駅の途中にいるなら、その先頭の駅までさかのぼる
    if (step.rail.type === "station") {
      for (let i = 0; i < maxSteps; i++) {
        const prev = prevStep(step);
        if (prev?.rail.type !== "station") break;
        step = prev;
        acc -= prev.length;
      }
    }
    while (step && acc < BRAKE_DISTANCE) {
      if (step.rail.type !== "station") {
        acc += step.length;
        step = nextStep(step);
        continue;
      }
      let stationLength = 0;
      for (let i = 0; step?.rail.type === "station" && i < maxSteps; i++) {
        stationLength += step.length;
        step = nextStep(step);
      }
      const d = acc + stationLength / 2 + trainHalf;
      if (d >= STOP_EPS) return d;
      acc += stationLength;
    }
    return null;
  };

  /**
   * 速度を更新して進行距離を進める（駅では減速・停車・発車）
   */
  const advance = (dt: number) => {
    // 基準は直線1本分の長さ（短い直線を多く使っても遅くならないよう、レールの平均の長さには比例させない）
    const maxSpeed = store.trainSpeed * SPEED_PER_SEC * RAIL_STRAIGHT_FULL_LENGTH;
    const accel = Math.max(maxSpeed / BRAKE_TIME, (maxSpeed * maxSpeed) / (2 * BRAKE_DISTANCE));

    if (dwellRemaining > 0) {
      if (store.stopAtStations) {
        dwellRemaining = Math.max(0, dwellRemaining - dt);
        return;
      }
      dwellRemaining = 0;
    }

    const stopDist = store.stopAtStations ? distanceToNextStop() : null;
    // 停車点までに止まれる速度 v = √(2ad) を上限にする
    const target = stopDist === null ? maxSpeed : Math.min(maxSpeed, Math.sqrt(2 * accel * stopDist));
    currentSpeed = Math.min(target, currentSpeed + accel * dt);

    const step = currentSpeed * dt;
    if (stopDist !== null && step >= stopDist - STOP_EPS) {
      moveLead(stopDist);
      currentSpeed = 0;
      dwellRemaining = STATION_DWELL_SEC;
      return;
    }
    moveLead(step);
  };

  /**
   * スロープ用のease-in-outイージング関数
   * RailSegment.vueのレール描画と同じアルゴリズムを使用
   */
  const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  // 線形寄りにするためのブレンド: 0 = 元の easeInOut, 1 = 完全線形
  const SLOPE_EASE_LINEAR_BLEND = 0.65;
  const blendedEase = (t: number) => {
    const e = easeInOutQuad(t);
    return e * (1 - SLOPE_EASE_LINEAR_BLEND) + t * SLOPE_EASE_LINEAR_BLEND;
  };

  /**
   * 指定したレールと進行度から車両の位置・回転を計算
   */
  const getPoseOnRail = (r: Rail, t: number): CarPose => {
    if (r.type === "straight" || r.type === "station" || r.type === "crossing") {
      const sx = r.connections.start[0];
      const sy = r.connections.start[1];
      const sz = r.connections.start[2];
      const ex = r.connections.end[0];
      const ey = r.connections.end[1];
      const ez = r.connections.end[2];
      const dx = ex - sx;
      const dz = ez - sz;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;

      const x = sx + nx * len * t;
      const z = sz + nz * len * t;
      const y = sy + (ey - sy) * t + HEIGHT_OFFSET;

      const yaw = Math.atan2(nx, nz);
      const pitch = Math.atan2(ey - sy, len);
      return { position: [x, y, z], rotation: [-pitch, yaw, 0] };
    }
    if (r.type === "slope") {
      const sx = r.connections.start[0];
      const sy = r.connections.start[1];
      const sz = r.connections.start[2];
      const ex = r.connections.end[0];
      const ey = r.connections.end[1];
      const ez = r.connections.end[2];
      const dx = ex - sx;
      const dz = ez - sz;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;

      const x = sx + nx * len * t;
      const z = sz + nz * len * t;

      const totalRise = ey - sy;
      const easedT = easeInOutQuad(t);
      const y = sy + totalRise * easedT + HEIGHT_OFFSET;

      const yaw = Math.atan2(nx, nz);

      const deltaT = 0.001;
      const easedT1 = easeInOutQuad(Math.max(0, t - deltaT));
      const easedT2 = easeInOutQuad(Math.min(1, t + deltaT));
      const dydt = ((easedT2 - easedT1) / (2 * deltaT)) * totalRise;
      const dxdt = len;
      const pitch = Math.atan2(dydt, dxdt);

      return { position: [x, y, z], rotation: [-pitch, yaw, 0] };
    }
    if (r.type === "curve-slope") {
      const cx = r.position[0];
      const cz = r.position[2];
      const theta = r.rotation[1];
      const sgn = r.direction === "right" ? -1 : 1;

      const phi = -(theta - sgn * (Math.PI / 2) + sgn * CURVE_ANGLE * t);
      const x = cx + Math.cos(phi) * RAIL_CURVE_RADIUS;
      const z = cz + Math.sin(phi) * RAIL_CURVE_RADIUS;

      const tx = -Math.sin(phi) * sgn;
      const tz = Math.cos(phi) * sgn;
      const yaw = Math.atan2(tx, -tz);

      const startY = r.connections.start[1];
      const endY = r.connections.end[1];
      const totalRise = endY - startY;
      const easedT = blendedEase(t);
      const y = startY + totalRise * easedT + HEIGHT_OFFSET;

      const deltaT = 0.001;
      const easedT1 = blendedEase(Math.max(0, t - deltaT));
      const easedT2 = blendedEase(Math.min(1, t + deltaT));
      const dydt = ((easedT2 - easedT1) / (2 * deltaT)) * totalRise;
      const arcLength = RAIL_CURVE_RADIUS * CURVE_ANGLE;
      const dxdt = arcLength;
      const pitch = Math.atan2(dydt, dxdt);

      return { position: [x, y, z], rotation: [-pitch, -yaw, 0] };
    }
    // 分岐レールは区間を作るときに直線・カーブ・S 字へ置き換えるので、ここには来ない
    if (r.type === "switch") return getPoseOnRail(switchPath(r, "end"), t);
    if (r.type === "s-curve") {
      const { point, theta } = sCurvePose({ point: r.connections.start, theta: r.rotation[1] }, r.direction, t);
      // 直線と同じく、進行方向 (cos θ, -sin θ) から yaw を求める
      const yaw = Math.atan2(Math.cos(theta), -Math.sin(theta));
      return { position: [point[0], point[1] + HEIGHT_OFFSET, point[2]], rotation: [0, yaw, 0] };
    }
    // curve（通常のカーブ・複線外側曲線、高度変化なし）
    const cx = r.position[0];
    const cz = r.position[2];
    const theta = r.rotation[1];
    const sgn = r.direction === "right" ? -1 : 1;
    const radius = curveRadius(r);

    const phi = -(theta - sgn * (Math.PI / 2) + sgn * CURVE_ANGLE * t);
    const x = cx + Math.cos(phi) * radius;
    const z = cz + Math.sin(phi) * radius;

    const tx = -sgn * Math.sin(phi);
    const tz = sgn * Math.cos(phi);
    const yaw = -Math.atan2(tx, -tz);

    const y = r.connections.start[1] + HEIGHT_OFFSET;
    return { position: [x, y, z], rotation: [0, yaw, 0] };
  };

  /**
   * 経路の区間と進行度から車両の位置・回転を計算（逆向きに通る区間は向きとピッチを反転）
   */
  const getPoseOnStep = (step: RouteStep, t: number): CarPose => {
    if (!step.reversed) return getPoseOnRail(step.rail, t);
    const pose = getPoseOnRail(step.rail, 1 - t);
    return { position: pose.position, rotation: [-pose.rotation[0], pose.rotation[1] + Math.PI, pose.rotation[2]] };
  };

  // Emit for train pose updates (for camera following)
  const trainPoseCallbacks: Array<
    (pose: {
      position: [number, number, number];
      rotation: [number, number, number];
      railType?: string;
      curveDirection?: string;
      secondCarPosition?: [number, number, number];
      lookAheadYaw?: number;
      frontCameraPosition?: [number, number, number];
    }) => void
  > = [];

  const onTrainPose = (
    callback: (pose: {
      position: [number, number, number];
      rotation: [number, number, number];
      railType?: string;
      curveDirection?: string;
      secondCarPosition?: [number, number, number];
      lookAheadYaw?: number;
      frontCameraPosition?: [number, number, number];
    }) => void
  ) => {
    trainPoseCallbacks.push(callback);
    return () => {
      const index = trainPoseCallbacks.indexOf(callback);
      if (index > -1) trainPoseCallbacks.splice(index, 1);
    };
  };

  const emitTrainPose = (pose: {
    position: [number, number, number];
    rotation: [number, number, number];
    railType?: string;
    curveDirection?: string;
    secondCarPosition?: [number, number, number];
    lookAheadYaw?: number;
    frontCameraPosition?: [number, number, number];
  }) => {
    trainPoseCallbacks.forEach((callback) => {
      callback(pose);
    });
  };

  /** 先頭車両から back だけ後ろ（負なら前）の線路上の姿勢 */
  const poseAt = (back: number): CarPose => {
    const { step, t } = back < 0 ? locateAhead(-back) : locateBehind(back);
    return getPoseOnStep(step, t);
  };

  /**
   * 電車を1ステップ進行させ、全車両の位置・回転を更新
   */
  const stepTrain = (dt: number) => {
    if (store.correctedRails.length === 0) return;
    if (steps.length === 0) initSteps();
    advance(dt);

    const currentStep = steps[steps.length - 1];
    const lead = getPoseOnStep(currentStep, Math.min(1, leadDist / (currentStep.length || 1)));

    // 後続車両の位置計算（先頭から順番に、通ってきた区間をさかのぼる）
    const poses: CarPose[] = [];
    for (let i = 0; i < CAR_COUNT; i++) {
      const pose = poseAt(i * CAR_SPACING);

      // 前後の車輪をそれぞれ線路上に置き、その2点から車体の傾きと高さを決める
      // （車体の中心の1点だけで決めると、坂の途中や坂の出入口で車輪が浮いたり沈んだりする）
      const front = poseAt(i * CAR_SPACING - WHEEL_BASE / 2).position;
      const rear = poseAt(i * CAR_SPACING + WHEEL_BASE / 2).position;
      const pitch = Math.atan2(
        front[1] - rear[1],
        Math.hypot(front[0] - rear[0], front[2] - rear[2]),
      );
      // 傾いた車体は、車輪を結ぶ線から垂直に WHEEL_TO_CENTER 離れた所に中心が来る
      const y =
        (front[1] + rear[1]) / 2 + WHEEL_TO_CENTER * (1 / Math.cos(pitch) - 1);
      poses.push({
        position: [pose.position[0], y, pose.position[2]],
        rotation: [-pitch, pose.rotation[1], pose.rotation[2]],
      });
    }
    store.carTransforms = poses;

    // カメラ追従用に先頭車両の位置・回転を配信
    const currentRail = currentStep.rail;
    const secondCarPosition = poses.length >= 2 ? poses[1].position : undefined;

    // 距離ベース先読み: 先頭車両から LOOK_AHEAD_DIST 先の接線方向を取得
    const LOOK_AHEAD_DIST = 1.5;
    let lookAheadYaw: number | undefined;
    {
      const { step: laStep, t: lt } = locateAhead(LOOK_AHEAD_DIST);
      const laPose = getPoseOnStep(laStep, lt);
      lookAheadYaw = laPose.rotation[1] - Math.PI;
    }

    // フロントカメラの位置: 先頭車両から FRONT_CAMERA_AHEAD 先の線路上の点
    // （接線方向へ直線で伸ばすと、カーブでは外側へ膨らむ）
    const FRONT_CAMERA_AHEAD = 0.85;
    const { step: fcStep, t: fcT } = locateAhead(FRONT_CAMERA_AHEAD);
    const frontCameraPosition = getPoseOnStep(fcStep, fcT).position;

    emitTrainPose({
      position: lead.position,
      rotation: [lead.rotation[0], lead.rotation[1] - Math.PI, lead.rotation[2]],
      railType: currentRail?.type,
      // 逆向きに通るカーブは、進行方向から見て左右が入れ替わる
      curveDirection:
        "direction" in currentRail
          ? currentStep.reversed !== (currentRail.direction === "left") ? "left" : "right"
          : undefined,
      secondCarPosition,
      lookAheadYaw,
      frontCameraPosition,
    });
  };

  // Animation loop
  const loop = (time: number) => {
    const dt = lastTime === null ? 0 : Math.min(MAX_DT, (time - lastTime) / 1000);
    lastTime = time;
    if (store.trainRunning && store.canRunTrain) {
      stepTrain(dt);
    }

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
    store.carTransforms = [...initialPose];
    steps = [];
    currentSpeed = 0;
    dwellRemaining = 0;
  };

  // Watch trainKey for reset (replaces resetTrain callback)
  watch(() => store.trainKey, () => {
    reset();
  });

  // 線路が変わったら、履歴のポートの添字が使えなくなるので初期位置からやり直す
  watch(() => store.trackGraph, () => {
    steps = [];
  });

  // Auto-start if window is available
  start();

  // Cleanup on unmount
  onUnmounted(stop);

  return {
    onTrainPose,
    start,
    stop,
    reset,
  };
}
