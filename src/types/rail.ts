import type { Vec3, Euler, Pose } from "./common";

export type RailBase = {
  id: string;
  position: Vec3;
  rotation: Euler;
  connections: { start: Vec3; end: Vec3 };
};

export type StraightRail = RailBase & { type: "straight" };
export type SlopeRail = RailBase & { type: "slope" };
export type CurveRail = RailBase & { type: "curve"; direction: "left" | "right" };
export type CurveSlopeRail = RailBase & { type: "curve-slope"; direction: "left" | "right" };
export type StationRail = RailBase & { type: "station" };
export type CrossingRail = RailBase & { type: "crossing" };
/**
 * 分岐レール。position は start（分岐の根元）、rotation は start での向き
 * - y: end = 左カーブの終点、branch = 右カーブの終点
 * - left / right: end = 直線の終点、branch = 左 / 右カーブの終点
 */
export type SwitchRail = RailBase & {
  type: "switch";
  variant: "y" | "left" | "right";
  connections: { start: Vec3; end: Vec3; branch: Vec3 };
};

export type Rail = StraightRail | SlopeRail | CurveRail | CurveSlopeRail | StationRail | CrossingRail | SwitchRail;

export type { Pose };
