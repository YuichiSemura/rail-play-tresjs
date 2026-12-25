import type { Vec3, Euler, Pose } from "./common";

export type RailBase = {
  id: string;
  position: Vec3;
  rotation: Euler;
  connections: { start: Vec3; end: Vec3 };
};

export type StraightRail = RailBase & { type: "straight" };
export type SlopeRail = RailBase & { type: "slope" };
/** radius を省略したものは通常のカーブ（RAIL_CURVE_RADIUS）。複線外側曲線は RAIL_DOUBLE_CURVE_RADIUS */
export type CurveRail = RailBase & { type: "curve"; direction: "left" | "right"; radius?: number };
export type CurveSlopeRail = RailBase & { type: "curve-slope"; direction: "left" | "right" };
export type StationRail = RailBase & { type: "station" };
export type CrossingRail = RailBase & { type: "crossing" };
/**
 * 分岐レール。position は start（分岐の根元）、rotation は start での向き
 * - y: end = 左カーブの終点、branch = 右カーブの終点
 * - left / right: end = 直線の終点、branch = 左 / 右カーブの終点
 * - double-left / double-right（単線・複線ポイント）: end = 直線の終点、branch = 左 / 右へ複線の間隔だけずれる S 字の終点
 */
export type SwitchRail = RailBase & {
  type: "switch";
  variant: "y" | "left" | "right" | "double-left" | "double-right";
  connections: { start: Vec3; end: Vec3; branch: Vec3 };
};
/**
 * S 字（単線・複線ポイントの分岐側の通り道。保存はされず switchPath だけが作る）
 * 直線1本分進む間に、direction の側へ複線の間隔だけずれる。逆向きの同じ半径の円弧2つでできている
 */
export type SCurveRail = RailBase & { type: "s-curve"; direction: "left" | "right" };

export type Rail =
  | StraightRail
  | SlopeRail
  | CurveRail
  | CurveSlopeRail
  | StationRail
  | CrossingRail
  | SwitchRail
  | SCurveRail;

export type { Pose };
