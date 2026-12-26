// レールの生成（分岐レールは makeSwitch.ts）
import {
  CURVE_SEGMENT_ANGLE as CURVE_ANGLE,
  RAIL_CURVE_RADIUS,
  RAIL_CURVE_SLOPE_RISE,
  RAIL_SLOPE_RISE,
  RAIL_SLOPE_RUN,
  RAIL_STRAIGHT_FULL_LENGTH,
} from "../constants/rail";
import type { Euler, Pose, Vec3 } from "../types/common";
import type { Rail, SCurveRail, SwitchRail, UTurnRail } from "../types/rail";
import { sCurvePose, uTurnPose } from "./curveShapes";

/** 直線・駅・踏切（種類のほかは同じ形） */
const makeStraightLike = (type: "straight" | "station" | "crossing", pose: Pose, length: number): Rail => {
  const start = pose.point;
  const end: Vec3 = [start[0] + Math.cos(pose.theta) * length, start[1], start[2] - Math.sin(pose.theta) * length];
  return {
    id: `${type}-${Date.now()}-${Math.random()}`,
    type,
    // 中点（3Dオブジェクトの配置座標）
    position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2],
    rotation: [0, pose.theta, 0],
    connections: { start, end },
  };
};

/** 直線レールを、起点（pose.point）から pose.theta の向きに生成 */
export const makeStraight = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail =>
  makeStraightLike("straight", pose, length);

export const makeStation = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail =>
  makeStraightLike("station", pose, length);

export const makeCrossing = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail =>
  makeStraightLike("crossing", pose, length);

/**
 * スロープレールを生成
 *
 * @param pose 配置起点と向き
 * @param ascending 上り坂かどうか（false = 下り坂）
 * @returns スロープレールオブジェクト
 *
 * 【計算ロジック】
 * 1. 水平距離 RAIL_SLOPE_RUN で指定方向に進む
 * 2. 同時に垂直方向に RAIL_SLOPE_RISE 分だけ上昇/下降
 * 3. 実際の電車移動では、この高度変化はease-in-outカーブで滑らかに補間される
 *    （useTrainRunner の getPoseOnRail で実装）
 */
export const makeSlope = (pose: Pose, ascending = true): Rail => {
  const start = pose.point;
  const dirx = Math.cos(pose.theta);
  const dirz = Math.sin(pose.theta);
  const rise = ascending ? RAIL_SLOPE_RISE : -RAIL_SLOPE_RISE;
  const end: Vec3 = [start[0] + dirx * RAIL_SLOPE_RUN, start[1] + rise, start[2] - dirz * RAIL_SLOPE_RUN];
  const mid: Vec3 = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2];
  return {
    id: `slope-${Date.now()}-${Math.random()}`,
    type: "slope",
    position: mid,
    rotation: [0, pose.theta, 0],
    connections: { start, end },
  };
};

/**
 * カーブの中心（position に使う）と終点（高さは起点と同じ）
 *
 * 中心は、起点から曲がる側へ真横に半径分離れた点。終点は、そのまわりに CURVE_ANGLE 分回った点
 */
const curvePoints = (pose: Pose, direction: "left" | "right", radius: number): { center: Vec3; end: Vec3 } => {
  const sgn = direction === "left" ? 1 : -1;
  const [x, y, z] = pose.point;
  const center: Vec3 = [x - sgn * Math.sin(pose.theta) * radius, y, z - sgn * Math.cos(pose.theta) * radius];
  const endTheta = pose.theta + sgn * CURVE_ANGLE;
  const end: Vec3 = [center[0] + sgn * Math.sin(endTheta) * radius, y, center[2] + sgn * Math.cos(endTheta) * radius];
  return { center, end };
};

const makeCurve = (pose: Pose, direction: "left" | "right", radius: number): Rail => {
  const { center, end } = curvePoints(pose, direction, radius);
  return {
    id: `curve-${direction}-${Date.now()}-${Math.random()}`,
    type: "curve",
    position: center,
    rotation: [0, pose.theta, 0],
    connections: { start: pose.point, end },
    direction,
    ...(radius !== RAIL_CURVE_RADIUS && { radius }),
  };
};

/** 左カーブレールを生成（複線外側曲線は radius に RAIL_DOUBLE_CURVE_RADIUS を渡す） */
export const makeLeftCurve = (pose: Pose, radius = RAIL_CURVE_RADIUS): Rail => makeCurve(pose, "left", radius);

/** 右カーブレールを生成（複線外側曲線は radius に RAIL_DOUBLE_CURVE_RADIUS を渡す） */
export const makeRightCurve = (pose: Pose, radius = RAIL_CURVE_RADIUS): Rail => makeCurve(pose, "right", radius);

const makeCurveSlope = (pose: Pose, direction: "left" | "right", ascending: boolean): Rail => {
  const { center, end } = curvePoints(pose, direction, RAIL_CURVE_RADIUS);
  const rise = ascending ? RAIL_CURVE_SLOPE_RISE : -RAIL_CURVE_SLOPE_RISE;
  return {
    id: `curve-slope-${direction}-${Date.now()}-${Math.random()}`,
    type: "curve-slope",
    position: center,
    rotation: [0, pose.theta, 0],
    connections: { start: pose.point, end: [end[0], end[1] + rise, end[2]] },
    direction,
  };
};

export const makeLeftCurveSlope = (pose: Pose, ascending = true): Rail => makeCurveSlope(pose, "left", ascending);

export const makeRightCurveSlope = (pose: Pose, ascending = true): Rail => makeCurveSlope(pose, "right", ascending);

/** S 字を生成（position は start と end の中点、rotation は start での向き） */
export const makeSCurve = (pose: Pose, direction: SCurveRail["direction"]): Rail => {
  const start = pose.point;
  const end = sCurvePose(pose, direction, 1).point;
  return {
    id: `s-curve-${direction}-${Date.now()}-${Math.random()}`,
    type: "s-curve",
    position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2],
    rotation: [0, pose.theta, 0],
    connections: { start, end },
    direction,
  };
};

/**
 * Uターンレールを生成
 *
 * @param pose 配置起点（start）と、そこから入る向き
 * @param direction 入る向きから見て、もう片方の出入口（end）のある側
 */
export const makeUTurn = (pose: Pose, direction: UTurnRail["direction"]): Rail => {
  const start = pose.point;
  const end = uTurnPose(pose, direction, 1).point;
  return {
    id: `u-turn-${direction}-${Date.now()}-${Math.random()}`,
    type: "u-turn",
    position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2],
    rotation: [0, pose.theta, 0],
    connections: { start, end },
    direction,
  };
};

/** 分岐レールの start から end / branch への通り道を、直線・カーブ・S 字として作る */
export const makeSwitchPath = (pose: Pose, variant: SwitchRail["variant"], to: "end" | "branch"): Rail => {
  if (to === "end") return variant === "y" ? makeLeftCurve(pose) : makeStraight(pose);
  if (variant === "double-left") return makeSCurve(pose, "left");
  if (variant === "double-right") return makeSCurve(pose, "right");
  return variant === "left" ? makeLeftCurve(pose) : makeRightCurve(pose);
};

/**
 * レールを剛体変換する（Y軸回転 + 平行移動）
 *
 * @param rail 元のレール
 * @param from 回転の中心（元の座標系）
 * @param to 回転後に from が移る先
 * @param angle Y軸回転量（rotation[1] と同じ向き）
 *
 * 【注意】
 * 走行では曲線が position/rotation、直線が connections を使うため、すべてを一貫して変換する
 */
export const transformRail = (rail: Rail, from: Vec3, to: Vec3, angle: number): Rail => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const apply = (p: Vec3): Vec3 => {
    const dx = p[0] - from[0];
    const dz = p[2] - from[2];
    return [to[0] + dx * c + dz * s, p[1] + to[1] - from[1], to[2] - dx * s + dz * c];
  };
  const moved = {
    ...rail,
    position: apply(rail.position),
    rotation: [rail.rotation[0], rail.rotation[1] + angle, rail.rotation[2]] as Euler,
    connections: { start: apply(rail.connections.start), end: apply(rail.connections.end) },
  };
  if (rail.type === "switch") {
    return { ...moved, connections: { ...moved.connections, branch: apply(rail.connections.branch) } } as Rail;
  }
  return moved as Rail;
};
