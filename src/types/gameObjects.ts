import type { Vec3, GameMode } from "./common";
import type { Rail } from "./rail";

export type TreeData = {
  position: Vec3;
  rotation?: Vec3;
};

/** 街灯 */
export type LampData = {
  position: Vec3;
  rotation?: Vec3;
};

/** 観覧車 */
export type FerrisWheelData = {
  position: Vec3;
  rotation?: Vec3;
};

/** ビルの種類 */
export type BuildingKind = "office" | "apartment" | "shop" | "tower";

export type BuildingData = {
  position: Vec3;
  /** 省略（種類ができる前の保存データ）はオフィス */
  kind?: BuildingKind;
  height?: number;
  color?: string;
  rotation?: Vec3;
};

export type PierData = {
  position: Vec3;
  height?: number;
  rotation?: Vec3;
};

/** 車両の形: 通勤電車 / 新幹線 */
export type TrainModel = "commuter" | "shinkansen";

export type TrainCustomization = {
  model: TrainModel;
  bodyColor: string;
  /** 通勤電車は屋根、新幹線は車体の上部と鼻 */
  roofColor: string;
  /** 新幹線の帯、通勤電車のラインカラー（戸袋・窓の上の帯・前面の縁） */
  stripeColor: string;
  /** 通勤電車の前面（新幹線にはない） */
  faceColor?: string;
  windowColor: string;
  /** 前照灯（通勤電車は行先表示も） */
  frontWindowColor: string;
  wheelColor: string;
};

/** レールを置くツール（駅・踏切は、置いてある直線を変えるツールなので含まない） */
export const RAIL_TOOLS = [
  "straight",
  "curve",
  "slope",
  "curve-slope-up",
  "curve-slope-down",
  "switch",
  "switch-y",
  "switch-double",
  "u-turn",
] as const;

export type RailTool = (typeof RAIL_TOOLS)[number];

export type ToolType =
  "none" | RailTool | "tree" | "building" | "lamp" | "ferris-wheel" | "pier" | "station" | "crossing" | "delete";

export const isRailTool = (tool: ToolType): tool is RailTool => (RAIL_TOOLS as readonly ToolType[]).includes(tool);

/** Undo/Redo 用スナップショット */
export interface HistoryState {
  rails: Rail[];
  trees: TreeData[];
  buildings: BuildingData[];
  lamps: LampData[];
  ferrisWheels: FerrisWheelData[];
  piers: PierData[];
  gameMode: GameMode;
  isRailsLocked: boolean;
  currentTitle: string;
}
