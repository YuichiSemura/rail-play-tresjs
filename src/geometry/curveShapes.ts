// S 字・Uターンレールの形（円弧の組み合わせ）
import {
  RAIL_DOUBLE_TRACK_SPACING,
  RAIL_STRAIGHT_FULL_LENGTH,
  RAIL_THICKNESS,
  RAIL_U_TURN_LENGTH,
  RAIL_U_TURN_WIDTH,
} from "../constants/rail";
import type { Pose } from "../types/common";
import type { SCurveRail, UTurnRail } from "../types/rail";

// S 字: 直線1本分進む間に複線の間隔だけずれる（逆向きの円弧2つ。前進 2r·sinα、横 2r(1 - cosα)）
// 片方の円弧の角度 α ≈ 31°
const S_CURVE_ANGLE = 2 * Math.atan(RAIL_DOUBLE_TRACK_SPACING / RAIL_STRAIGHT_FULL_LENGTH);
const S_CURVE_RADIUS = RAIL_STRAIGHT_FULL_LENGTH / (2 * Math.sin(S_CURVE_ANGLE)); // ≈ 1.94

/** S 字の弧長 */
export const S_CURVE_ARC_LENGTH = 2 * S_CURVE_RADIUS * S_CURVE_ANGLE;

// Uターンレール: 外へ開く円弧 → 奥を大きく回る円弧 → 戻る円弧、の3つがなめらかにつながるしずく形
// 出入口の間隔と、外形の全長・幅（レールの太さを含む）から、円弧の半径と角度を決める
const U_TURN_LOOP_RADIUS = (RAIL_U_TURN_WIDTH - RAIL_THICKNESS) / 2; // 奥の円弧の半径 ≈ 1.22
const U_TURN_LOOP_CENTER = RAIL_U_TURN_LENGTH - RAIL_THICKNESS / 2 - U_TURN_LOOP_RADIUS; // 出入口から奥の円の中心まで ≈ 2.49
// 2つの円が接する条件 (R + r)² = d² + (R + w/2)² を R について解く（R ≈ 2.56）
const U_TURN_FLARE_RADIUS =
  (U_TURN_LOOP_CENTER ** 2 + (RAIL_DOUBLE_TRACK_SPACING / 2) ** 2 - U_TURN_LOOP_RADIUS ** 2) /
  (2 * U_TURN_LOOP_RADIUS - RAIL_DOUBLE_TRACK_SPACING);
const U_TURN_FLARE_ANGLE = Math.asin(U_TURN_LOOP_CENTER / (U_TURN_FLARE_RADIUS + U_TURN_LOOP_RADIUS)); // ≈ 41°
export const U_TURN_ARC_LENGTH =
  2 * U_TURN_FLARE_RADIUS * U_TURN_FLARE_ANGLE + U_TURN_LOOP_RADIUS * (Math.PI + 2 * U_TURN_FLARE_ANGLE); // ≈ 9.26

/** pose から前へ f・direction の側へ l 進み、その側へ turn だけ向きを変えた点と向き */
export const offsetPose = (pose: Pose, direction: "left" | "right", f: number, l: number, turn: number): Pose => {
  const sgn = direction === "left" ? 1 : -1;
  const theta = pose.theta;
  const [sx, sy, sz] = pose.point;
  const x = sx + f * Math.cos(theta) - sgn * l * Math.sin(theta);
  const z = sz - f * Math.sin(theta) - sgn * l * Math.cos(theta);
  return { point: [x, sy, z], theta: theta + sgn * turn };
};

/**
 * S 字の上の点と向き
 *
 * @param pose S 字の start と、そこでの向き
 * @param t 0（start）〜 1（end）。2つの円弧は同じ半径なので、t は弧長に比例する
 */
export const sCurvePose = (pose: Pose, direction: SCurveRail["direction"], t: number): Pose => {
  const phi = 2 * S_CURVE_ANGLE * t;
  // 後半は終点から見て前半と点対称
  const back = phi > S_CURVE_ANGLE;
  const turn = back ? 2 * S_CURVE_ANGLE - phi : phi;
  // 円弧を turn だけ曲がった点の、前への進み f と横へのずれ l
  const f = S_CURVE_RADIUS * Math.sin(turn);
  const l = S_CURVE_RADIUS * (1 - Math.cos(turn));
  return back
    ? offsetPose(pose, direction, RAIL_STRAIGHT_FULL_LENGTH - f, RAIL_DOUBLE_TRACK_SPACING - l, turn)
    : offsetPose(pose, direction, f, l, turn);
};

/**
 * Uターンレールの上の点と向き
 *
 * @param pose start と、そこから入る向き
 * @param t 0（start）〜 1（end）。弧長に比例する
 */
export const uTurnPose = (pose: Pose, direction: UTurnRail["direction"], t: number): Pose => {
  const s = U_TURN_ARC_LENGTH * t;
  const flare = U_TURN_FLARE_RADIUS * U_TURN_FLARE_ANGLE;
  // 出入口の円弧: end とは反対の側へ開く。出ていく側は、入る側を鏡に映した形
  if (s < flare || s > U_TURN_ARC_LENGTH - flare) {
    const exiting = s >= flare;
    const phi = (exiting ? U_TURN_ARC_LENGTH - s : s) / U_TURN_FLARE_RADIUS;
    const f = U_TURN_FLARE_RADIUS * Math.sin(phi);
    const l = U_TURN_FLARE_RADIUS * (1 - Math.cos(phi));
    return exiting
      ? offsetPose(pose, direction, f, RAIL_DOUBLE_TRACK_SPACING + l, Math.PI + phi)
      : offsetPose(pose, direction, f, -l, -phi);
  }
  // 奥の大きな円弧: 向きが -U_TURN_FLARE_ANGLE から π + U_TURN_FLARE_ANGLE まで変わる
  const turn = (s - flare) / U_TURN_LOOP_RADIUS - U_TURN_FLARE_ANGLE;
  const f = U_TURN_LOOP_CENTER + U_TURN_LOOP_RADIUS * Math.sin(turn);
  const l = RAIL_DOUBLE_TRACK_SPACING / 2 - U_TURN_LOOP_RADIUS * Math.cos(turn);
  return offsetPose(pose, direction, f, l, turn);
};
