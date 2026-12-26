// レールの通り道（長さ・途中の点・終端の向き）
import { CURVE_SEGMENT_ANGLE as CURVE_ANGLE, RAIL_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";
import type { Pose } from "../types/common";
import type {
  CrossingRail,
  CurveSlopeRail,
  Rail,
  SCurveRail,
  SlopeRail,
  StationRail,
  StraightRail,
  SwitchRail,
  UTurnRail,
} from "../types/rail";
import { S_CURVE_ARC_LENGTH, U_TURN_ARC_LENGTH, offsetPose, sCurvePose, uTurnPose } from "./curveShapes";
import { makeSwitchPath } from "./makeRail";

/** カーブの半径（複線外側曲線以外は RAIL_CURVE_RADIUS） */
export const curveRadius = (r: Rail): number => (r.type === "curve" && r.radius) || RAIL_CURVE_RADIUS;

/**
 * レールセグメントの長さを計算
 *
 * @param r レールオブジェクト
 * @returns セグメントの長さ
 *
 * 【計算方法】
 * - 直線系（直線、スロープ、駅、踏切）: start-end間の直線距離
 * - 曲線系（カーブ、カーブスロープ）: 弧長 = 半径 × 角度
 * - S 字・Uターン: 円弧2つ分・3つ分の弧長
 */
export const segmentLength = (r: Rail): number =>
  r.type === "switch"
    ? segmentLength(switchPath(r, "end"))
    : r.type === "straight" || r.type === "slope" || r.type === "station" || r.type === "crossing"
      ? Math.hypot(r.connections.end[0] - r.connections.start[0], r.connections.end[2] - r.connections.start[2])
      : r.type === "s-curve"
        ? S_CURVE_ARC_LENGTH
        : r.type === "u-turn"
          ? U_TURN_ARC_LENGTH
          : curveRadius(r) * CURVE_ANGLE;

/** 駅・踏切に変えられる（または、そこから直線に戻せる）レールか。どれも直線1本分の同じ形 */
export const isFullStraight = (r: Rail): r is StraightRail | StationRail | CrossingRail =>
  r.type === "station" ||
  r.type === "crossing" ||
  (r.type === "straight" && Math.abs(segmentLength(r) - RAIL_STRAIGHT_FULL_LENGTH) < 1e-3);

/**
 * 分岐レールのうち、start と to の間を通る部分を、直線・カーブ・S 字のレールとして返す（id は分岐レールと同じ）
 * 描画と走行は、この直線・カーブ・S 字をそのまま使う
 */
export const switchPath = (rail: SwitchRail, to: "end" | "branch"): Rail => {
  const pose: Pose = { point: rail.connections.start, theta: rail.rotation[1] };
  return { ...makeSwitchPath(pose, rail.variant, to), id: rail.id };
};

/** S 字・Uターンレールの上の点と向き（t は弧長に比例する）。描画と走行の両方で使う */
export const pathPose = (rail: SCurveRail | UTurnRail, t: number): Pose => {
  const pose: Pose = { point: rail.connections.start, theta: rail.rotation[1] };
  return rail.type === "u-turn" ? uTurnPose(pose, rail.direction, t) : sCurvePose(pose, rail.direction, t);
};

const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
// 曲線スロープを線形寄りにするためのブレンド: 0 = 元の easeInOut, 1 = 完全線形
const CURVE_SLOPE_LINEAR_BLEND = 0.65;

/** 坂の進行度 t（0 = start 〜 1 = end）での、start からの高さの差。描画と走行の両方で使う */
export const slopeRise = (rail: SlopeRail | CurveSlopeRail, t: number): number => {
  const eased = easeInOutQuad(t);
  const ratio = rail.type === "slope" ? eased : eased * (1 - CURVE_SLOPE_LINEAR_BLEND) + t * CURVE_SLOPE_LINEAR_BLEND;
  return (rail.connections.end[1] - rail.connections.start[1]) * ratio;
};

/** レールの上の点と向き（t は 0 = start 〜 1 = end）。坂の高さは直線で近似する。分岐レールは switchPath で分けてから渡す */
export const railPose = (rail: Rail, t: number): Pose => {
  if (rail.type === "s-curve" || rail.type === "u-turn") return pathPose(rail, t);
  const { start, end } = rail.connections;
  const theta = rail.rotation[1];
  const y = start[1] + (end[1] - start[1]) * t;
  if (rail.type === "curve" || rail.type === "curve-slope") {
    const turn = CURVE_ANGLE * t;
    const r = curveRadius(rail);
    const pose = offsetPose(
      { point: start, theta },
      rail.direction,
      r * Math.sin(turn),
      r * (1 - Math.cos(turn)),
      turn,
    );
    return { point: [pose.point[0], y, pose.point[2]], theta: pose.theta };
  }
  return { point: [start[0] + (end[0] - start[0]) * t, y, start[2] + (end[2] - start[2]) * t], theta };
};

/**
 * レール終端でのPose（位置と向き）を計算
 *
 * @param rail レールオブジェクト
 * @returns 終端での位置と向き
 *
 * 【用途】
 * 次のレールを連続配置する際の起点として使用
 *
 * 【計算方法】
 * - 直線系・S 字: レールの回転角度をそのまま使用
 * - カーブ系: 終端での接線方向を計算
 *   - 右カーブ: 開始角度 - カーブ角度
 *   - 左カーブ: 開始角度 + カーブ角度
 *
 * 【注意】
 * rotation[1] は Three.js の Y軸回転で、数学的な角度と符号が逆のため -rail.rotation[1] を使用
 */
export const poseFromRailEnd = (rail: Rail): Pose => {
  const end = rail.connections.end;
  if (rail.type === "switch") return poseFromRailEnd(switchPath(rail, "end"));
  if (
    rail.type === "straight" ||
    rail.type === "slope" ||
    rail.type === "station" ||
    rail.type === "crossing" ||
    rail.type === "s-curve"
  ) {
    const theta = rail.rotation[1];
    return { point: end, theta };
  }
  if (rail.type === "u-turn") return { point: end, theta: rail.rotation[1] + Math.PI };
  // curve or curve-slope
  const base = rail.rotation[1];
  const theta = rail.direction === "right" ? base - CURVE_ANGLE : base + CURVE_ANGLE;
  return { point: end, theta };
};
