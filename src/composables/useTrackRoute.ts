import { computed } from "vue";
import { useGameStore } from "../stores/game";
import { useRailsGeometry } from "./useRailsGeometry";
import { CAR_SPACING, HEIGHT_OFFSET, TRAIN_OVERHANG, WHEEL_BASE, trainLength } from "../constants/train";
import { CURVE_SEGMENT_ANGLE as CURVE_ANGLE, RAIL_CURVE_RADIUS, RAIL_HEIGHT } from "../constants/rail";
import type { CarPose } from "../types/common";
import type { Rail } from "../types/rail";
import type { PortSide, RouteStep } from "./useRailsGeometry";

/** 走行中の区間。entry / exit は store.trackGraph のポートの添字 */
export type RunStep = RouteStep & {
  length: number;
  entry: number;
  exit: number;
  entrySide: PortSide;
  exitSide: PortSide;
  /** 分岐レールの区間（rail は switchPath で直線・カーブ・S 字に置き換わっている） */
  isSwitch: boolean;
};

/**
 * 1編成の線路上の位置。先頭車両の中心は steps[index] を dist だけ進んだ所にある
 * steps には、編成の最後尾の端から先頭の端までがまたがる区間が順に入る
 * （またがっている間に分岐を切り替えても、向きを変えても、編成がちぎれないように決めておく）
 * cars は車両数
 */
export type Route = { steps: RunStep[]; index: number; dist: number; cars: number };

/** 編成が使っているレールの範囲（from / to は start からの距離） */
export type Occupancy = { railId: string; isSwitch: boolean; from: number; to: number; reversed: boolean };

/** 列車を置く場所を選ぶための、線路の上の点 */
export type TrackSample = { entry: number; exit: number; dist: number; pose: CarPose };

/**
 * 線路のつながり（store.trackGraph）の上での、列車の経路と姿勢の計算
 *
 * 分岐レールには start 側から入ると store.switchStates の向きへ進み、end / branch 側から入るとそのまま合流する
 *
 * 【座標系と回転の扱い】
 * - position: [x, y, z] 世界座標
 * - rotation: [pitch, yaw, roll]。yaw 0 = Z軸正方向、π/2 = X軸正方向
 */
export function useTrackRoute() {
  const store = useGameStore();
  const { segmentLength, switchPath, curveRadius, pathPose } = useRailsGeometry();

  // 車輪の下端から車体の中心までの高さ（平らな所では、レールの上面から HEIGHT_OFFSET - RAIL_HEIGHT 上が中心）
  const WHEEL_TO_CENTER = HEIGHT_OFFSET - RAIL_HEIGHT;
  // 列車を置ける点の間隔
  const SAMPLE_STEP = 0.05;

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
    const entrySide = ports[entry].side;
    const exitSide = ports[exit].side;
    const reversed = entrySide !== "start";
    const isSwitch = rail.type === "switch";
    const path = isSwitch ? switchPath(rail, (reversed ? entrySide : exitSide) as "end" | "branch") : rail;
    return { rail: path, reversed, length: segmentLength(path), entry, exit, entrySide, exitSide, isSwitch };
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

  /** 先頭車両のいる区間から先へ順にたどる（start は先頭車両から区間の入口までの距離）。輪では終わらないので、呼ぶ側で打ち切る */
  function* stepsAhead(route: Route): Generator<{ step: RunStep; start: number }> {
    let i = route.index;
    let step: RunStep | null = route.steps[i];
    let start = -route.dist;
    while (step) {
      yield { step, start };
      start += step.length;
      i++;
      step = route.steps[i] ?? nextStep(step);
    }
  }

  /** 先頭車両のいる区間から手前へ順にたどる（start の意味は stepsAhead と同じ） */
  function* stepsBehind(route: Route): Generator<{ step: RunStep; start: number }> {
    let i = route.index;
    let step: RunStep | null = route.steps[i];
    let start = -route.dist;
    while (step) {
      yield { step, start };
      i--;
      step = route.steps[i] ?? prevStep(step);
      if (step) start -= step.length;
    }
  }

  /** 先頭車両から offset だけ先（負なら後ろ）の区間と進行度 t */
  const locate = (route: Route, offset: number): { step: RunStep; t: number } => {
    let last = route.steps[route.index];
    let d = 0;
    for (const { step, start } of offset > -route.dist ? stepsAhead(route) : stepsBehind(route)) {
      last = step;
      d = offset - start;
      if (d >= 0 && d <= step.length) break;
    }
    return { step: last, t: Math.max(0, Math.min(1, d / (last.length || 1))) };
  };

  /** 編成がまたがる区間を steps に入れ、後ろの要らなくなった区間を捨てる */
  const fitRoute = (route: Route) => {
    const length = trainLength(route.cars);
    let ahead = route.steps.slice(route.index).reduce((sum, s) => sum + s.length, 0) - route.dist;
    while (ahead < TRAIN_OVERHANG) {
      const next = nextStep(route.steps[route.steps.length - 1]);
      if (!next) break;
      route.steps.push(next);
      ahead += next.length;
    }
    let behind = route.steps.slice(0, route.index).reduce((sum, s) => sum + s.length, 0) + route.dist;
    while (behind < length + TRAIN_OVERHANG) {
      const prev = prevStep(route.steps[0]);
      if (!prev) break;
      route.steps.unshift(prev);
      route.index++;
      behind += prev.length;
    }
    while (route.index > 0 && behind - route.steps[0].length >= length + TRAIN_OVERHANG) {
      behind -= route.steps[0].length;
      route.steps.shift();
      route.index--;
    }
  };

  /** 編成を dist だけ進める */
  const moveRoute = (route: Route, dist: number) => {
    route.dist += dist;
    while (route.dist > route.steps[route.index].length) {
      const current = route.steps[route.index];
      if (route.index === route.steps.length - 1) {
        const next = nextStep(current);
        if (!next) {
          route.dist = current.length;
          break;
        }
        route.steps.push(next);
      }
      route.dist -= current.length;
      route.index++;
    }
    fitRoute(route);
  };

  /** 今の場所のまま向きを変える（最後尾だった車両が先頭になる）。またがっている区間は来た道を戻る */
  const reverseRoute = (route: Route): Route => {
    let i = route.index;
    let d = route.dist - trainLength(route.cars);
    while (d < 0 && i > 0) {
      i--;
      d += route.steps[i].length;
    }
    const steps = route.steps
      .map((s) => ({
        ...s,
        reversed: !s.reversed,
        entry: s.exit,
        exit: s.entry,
        entrySide: s.exitSide,
        exitSide: s.entrySide,
      }))
      .reverse();
    const reversed = {
      steps,
      index: steps.length - 1 - i,
      dist: route.steps[i].length - Math.max(0, d),
      cars: route.cars,
    };
    fitRoute(reversed);
    return reversed;
  };

  /** ポート entry から入って exit へ抜けるレールの、入口から dist の所に先頭車両を置いた経路 */
  const makeRoute = (entry: number, exit: number, dist: number, cars: number): Route => {
    const route = { steps: [makeStep(entry, exit)], index: 0, dist, cars };
    fitRoute(route);
    return route;
  };

  /** 最初の列車の初期位置: 先頭車両を rails[0] の start に置く */
  const makeInitialRoute = (cars: number): Route => makeRoute(0, siblingPort(0, passSide(0)), 0, cars);

  /** 編成の中央が sample に来るように置いた経路。flipped なら逆向き */
  const makeRouteAt = (sample: TrackSample, flipped: boolean, cars: number): Route => {
    const step = makeStep(sample.entry, sample.exit);
    const route = flipped
      ? { steps: [makeStep(sample.exit, sample.entry)], index: 0, dist: step.length - sample.dist, cars }
      : { steps: [step], index: 0, dist: sample.dist, cars };
    fitRoute(route);
    moveRoute(route, trainLength(cars) / 2);
    return route;
  };

  /** 車両数を変えた経路（先頭車両はそのままで、後ろが伸び縮みする） */
  const resizeRoute = (route: Route, cars: number): Route => {
    const resized = { steps: [...route.steps], index: route.index, dist: route.dist, cars };
    fitRoute(resized);
    return resized;
  };

  /**
   * 線路のデータが変わった後、同じレールの同じ場所に経路を作り直す（ポートの添字が変わるため）
   * 編成がまたがっているレールがなくなったか、つながりが変わっていれば null
   */
  const remapRoute = (route: Route): Route | null => {
    const { ports, partner } = store.trackGraph;
    const find = (railId: string, side: PortSide) => ports.findIndex((p) => p.rail.id === railId && p.side === side);
    const steps: RunStep[] = [];
    for (const old of route.steps) {
      const entry = find(old.rail.id, old.entrySide);
      const exit = find(old.rail.id, old.exitSide);
      if (entry === -1 || exit === -1) return null;
      if (steps.length > 0 && partner[steps[steps.length - 1].exit] !== entry) return null;
      steps.push(makeStep(entry, exit));
    }
    return { steps, index: route.index, dist: Math.min(route.dist, steps[route.index].length), cars: route.cars };
  };

  /** 編成が使っているレールの範囲（両端を margin だけ延ばして求める） */
  const occupiedRails = (route: Route, margin = 0): Occupancy[] => {
    const front = TRAIN_OVERHANG + margin;
    const rear = -(trainLength(route.cars) + TRAIN_OVERHANG + margin);
    const result: Occupancy[] = [];
    const add = (step: RunStep, start: number) => {
      const a = Math.max(0, rear - start);
      const b = Math.min(step.length, front - start);
      if (b <= a) return;
      const [from, to] = step.reversed ? [step.length - b, step.length - a] : [a, b];
      result.push({ railId: step.rail.id, isSwitch: step.isSwitch, from, to, reversed: step.reversed });
    };
    for (const { step, start } of stepsAhead(route)) {
      if (start >= front) break;
      add(step, start);
    }
    for (const { step, start } of stepsBehind(route)) {
      if (step !== route.steps[route.index]) add(step, start);
      if (start <= rear) break;
    }
    return result;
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
    if (r.type === "s-curve" || r.type === "u-turn") {
      const { point, theta } = pathPose(r, t);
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

  /** 先頭車両から offset だけ先（負なら後ろ）の線路上の姿勢 */
  const poseAt = (route: Route, offset: number): CarPose => {
    const { step, t } = locate(route, offset);
    return getPoseOnStep(step, t);
  };

  /** 全車両の姿勢（先頭から順） */
  const carPoses = (route: Route): CarPose[] =>
    Array.from({ length: route.cars }, (_, i) => {
      const center = -i * CAR_SPACING;
      const pose = poseAt(route, center);

      // 前後の車輪をそれぞれ線路上に置き、その2点から車体の傾きと高さを決める
      // （車体の中心の1点だけで決めると、坂の途中や坂の出入口で車輪が浮いたり沈んだりする）
      const front = poseAt(route, center + WHEEL_BASE / 2).position;
      const rear = poseAt(route, center - WHEEL_BASE / 2).position;
      const pitch = Math.atan2(front[1] - rear[1], Math.hypot(front[0] - rear[0], front[2] - rear[2]));
      // 傾いた車体は、車輪を結ぶ線から垂直に WHEEL_TO_CENTER 離れた所に中心が来る
      const y = (front[1] + rear[1]) / 2 + WHEEL_TO_CENTER * (1 / Math.cos(pitch) - 1);
      return {
        position: [pose.position[0], y, pose.position[2]],
        rotation: [-pitch, pose.rotation[1], pose.rotation[2]],
      };
    });

  /** 線路全体の点（分岐レールは両方の通り道） */
  const trackSamples = computed<TrackSample[]>(() =>
    store.trackGraph.ports.flatMap((port, exit) => {
      if (port.side === "start") return [];
      const step = makeStep(siblingPort(exit, "start"), exit);
      const n = Math.max(1, Math.round(step.length / SAMPLE_STEP));
      return Array.from({ length: n }, (_, i) => {
        const t = (i + 0.5) / n;
        return { entry: step.entry, exit, dist: t * step.length, pose: getPoseOnStep(step, t) };
      });
    }),
  );

  return {
    stepsAhead,
    stepsBehind,
    locate,
    moveRoute,
    reverseRoute,
    makeInitialRoute,
    makeRouteAt,
    resizeRoute,
    remapRoute,
    occupiedRails,
    getPoseOnStep,
    poseAt,
    carPoses,
    trackSamples,
  };
}
