import type { TimeOfDay } from "../types/common";

export const TIMES_OF_DAY: { value: TimeOfDay; label: string; icon: string }[] = [
  { value: "day", label: "昼", icon: "mdi-white-balance-sunny" },
  { value: "evening", label: "夕方", icon: "mdi-weather-sunset" },
  { value: "night", label: "夜", icon: "mdi-weather-night" },
];

/** 時間帯ごとの、シーン全体の明るさと床の色 */
export const SCENE_LIGHTING: Record<
  TimeOfDay,
  {
    ambient: { color: string; intensity: number };
    /** 太陽（夜は月） */
    sun: { color: string; intensity: number };
    floor: string;
    /** グリッドの線の色に掛ける色（白なら元の色のまま） */
    gridTint: string;
  }
> = {
  day: {
    ambient: { color: "#ffffff", intensity: 0.5 },
    sun: { color: "#ffffff", intensity: 1 },
    floor: "#90EE90",
    gridTint: "#ffffff",
  },
  evening: {
    ambient: { color: "#d8c0d8", intensity: 0.8 },
    sun: { color: "#ffb27a", intensity: 1 },
    floor: "#90dc90",
    gridTint: "#8a7f8c",
  },
  night: {
    ambient: { color: "#93a6e0", intensity: 0.75 },
    sun: { color: "#b4c8ff", intensity: 0.45 },
    floor: "#6fb088",
    gridTint: "#20283c",
  },
};

export type TrainLights = {
  /** 窓明かり（0 なら消灯） */
  window: number;
  /** 前照灯・行先表示 */
  lamp: number;
  /** 最後尾の赤い尾灯（0 なら、前照灯と同じ色のまま）。強くするとオレンジに見える */
  tail: number;
  /** 前方を照らす光（0 なら出さない） */
  beam: number;
};

/** 時間帯ごとの、列車の明かりの強さ */
export const TRAIN_LIGHTS: Record<TimeOfDay, TrainLights> = {
  day: { window: 0, lamp: 0.6, tail: 0, beam: 0 },
  evening: { window: 0.7, lamp: 1.5, tail: 0.6, beam: 0.5 },
  night: { window: 1.1, lamp: 2, tail: 0.6, beam: 1 },
};

export const WINDOW_LIGHT_COLOR = "#FFD58A";
export const TAIL_LIGHT_COLOR = "#FF0000";

/** 時間帯ごとの、ビルの明かりの強さ（0 なら消灯） */
export const BUILDING_LIGHTS: Record<TimeOfDay, { window: number; sign: number; beacon: number }> = {
  day: { window: 0, sign: 0, beacon: 0 },
  evening: { window: 0.6, sign: 0.5, beacon: 0.6 },
  night: { window: 0.9, sign: 0.9, beacon: 0.9 },
};

/** 時間帯ごとの、駅の明かりの強さ（0 なら消灯）。platform はホームの床 */
export const STATION_LIGHTS: Record<TimeOfDay, { sign: number; lamp: number; platform: number }> = {
  day: { sign: 0, lamp: 0, platform: 0 },
  evening: { sign: 0.5, lamp: 1, platform: 0.12 },
  night: { sign: 0.9, lamp: 1.5, platform: 0.28 },
};

/** 時間帯ごとの、街灯の明かりの強さ（0 なら消灯）。pool は足元の明かり */
export const STREET_LIGHTS: Record<TimeOfDay, { bulb: number; pool: number }> = {
  day: { bulb: 0, pool: 0 },
  evening: { bulb: 1.2, pool: 0.25 },
  night: { bulb: 2, pool: 0.6 },
};

/** 時間帯ごとの、観覧車の明かりの強さ（0 なら消灯）。frame は輪とスポーク、pool は足元の明かり */
export const FERRIS_WHEEL_LIGHTS: Record<TimeOfDay, { frame: number; window: number; pool: number }> = {
  day: { frame: 0, window: 0, pool: 0 },
  evening: { frame: 0.5, window: 0.6, pool: 0.12 },
  night: { frame: 0.9, window: 1, pool: 0.35 },
};

/** 夜の光のにじみ。明るさ（0〜1）が threshold を超えた所からにじみ始め、softness だけ上で最大になる */
export const BLOOM = { strength: 0.4, radius: 0.5, threshold: 0.66, softness: 0.25 };
