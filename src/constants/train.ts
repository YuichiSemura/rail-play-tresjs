// 列車描画・移動用の共有定数
import type { TrainCustomization } from "../types/gameObjects";

export const TRAIN_SCALE = 0.3; // モデルのスケール
const BASE_HEIGHT_OFFSET = 1.03; // 元モデルの床から中心までの高さ
export const HEIGHT_OFFSET = BASE_HEIGHT_OFFSET * TRAIN_SCALE; // ワールドでの高さ補正
export const WHEEL_BASE = 1.6 * TRAIN_SCALE; // 前後の車輪の間隔（Train.vue の車輪は z = ±0.8）

export const DEFAULT_CAR_COUNT = 3; // 1編成の車両数（初期値）
export const MIN_CAR_COUNT = 2;
export const MAX_CAR_COUNT = 8;
export const CAR_LENGTH_WORLD = 2.3 * TRAIN_SCALE; // 両端の車両の、鼻や前面を含めた長さ
export const CAR_BODY_LENGTH = 2.2 * TRAIN_SCALE; // 連結側の端までの車体の長さ
export const CAR_BODY_WIDTH = 0.8 * TRAIN_SCALE;
// 連結部の車体どうしのすき間。いちばん急なカーブ（Uターンレール）で角が当たらない範囲で詰めてある
export const CAR_BODY_GAP = 0.075;
export const CAR_SPACING = CAR_BODY_LENGTH + CAR_BODY_GAP; // 各車中心間距離
/** 先頭車両の中心から最後尾の車両の中心まで */
export const trainLength = (cars: number) => (cars - 1) * CAR_SPACING;
export const TRAIN_OVERHANG = CAR_LENGTH_WORLD / 2; // 両端の車両の中心から、編成の端まで

export const TRAIN_GAP = 0.3; // 列車どうし（待つ列車と分岐レール）の間にあける距離
export const MAX_TRAINS = 6; // 編成数の上限（描画の重さから）
export const TRACK_LENGTH_PER_TRAIN = 5; // 1編成あたりに必要な線路の長さ

/** 通勤電車の色のプリセット（関西の電車風）。列車を足すときは、使っていないラインカラーを上から順に使う */
export const TRAIN_COLOR_PRESETS = [
  {
    key: "loop",
    label: "環状線オレンジ",
    button: "#D9541A",
    colors: {
      bodyColor: "#EDF0F2",
      roofColor: "#B0B8BE",
      stripeColor: "#FF7A1A",
      faceColor: "#1E2329",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "loop-classic",
    label: "全面オレンジ",
    button: "#D9541A",
    colors: {
      bodyColor: "#FF7A1A",
      roofColor: "#B0B8BE",
      stripeColor: "#FF7A1A",
      faceColor: "#FF7A1A",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "skyblue",
    label: "スカイブルー",
    button: "#0277BD",
    colors: {
      bodyColor: "#EDF0F2",
      roofColor: "#B0B8BE",
      stripeColor: "#22AEEF",
      faceColor: "#1E2329",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "green",
    label: "ウグイス",
    button: "#558B2F",
    colors: {
      bodyColor: "#EDF0F2",
      roofColor: "#B0B8BE",
      stripeColor: "#9CCB2B",
      faceColor: "#1E2329",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "yellow",
    label: "カナリア",
    button: "#F9A825",
    colors: {
      bodyColor: "#EDF0F2",
      roofColor: "#B0B8BE",
      stripeColor: "#FFD21A",
      faceColor: "#1E2329",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "maroon",
    label: "マルーン",
    button: "#5E1F27",
    colors: {
      bodyColor: "#8A2D38",
      roofColor: "#E6DCC6",
      stripeColor: "#8A2D38",
      faceColor: "#8A2D38",
      windowColor: "#4C6272",
      frontWindowColor: "#FFF1C2",
      wheelColor: "#2C2C2C",
    },
  },
] as const;

/** 新幹線の配色のプリセット（上部・帯・下部の3層）。1つ目は、かたちを新幹線に変えたときの色 */
export const SHINKANSEN_COLOR_PRESETS = [
  {
    key: "green-pink",
    label: "緑×ピンク",
    button: "#00796B",
    colors: {
      bodyColor: "#F4F6F5",
      roofColor: "#0E9670",
      stripeColor: "#E5398D",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "red-silver",
    label: "赤×銀",
    button: "#C62828",
    colors: {
      bodyColor: "#F4F6F5",
      roofColor: "#C4161C",
      stripeColor: "#AEB6BF",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "blue-copper",
    label: "青×銅",
    button: "#1565C0",
    colors: {
      bodyColor: "#F7F3E8",
      roofColor: "#2270C4",
      stripeColor: "#D08A45",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "purple-yellow",
    label: "紫×黄",
    button: "#6A1B9A",
    colors: {
      bodyColor: "#F6F4EE",
      roofColor: "#8250BE",
      stripeColor: "#F5B21A",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "white-blue",
    label: "白×青",
    button: "#546E7A",
    colors: {
      bodyColor: "#F5F7F8",
      roofColor: "#F5F7F8",
      stripeColor: "#1557B0",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "white-red",
    label: "白×赤",
    button: "#D32F2F",
    colors: {
      bodyColor: "#D0021B",
      roofColor: "#F8F8F6",
      stripeColor: "#C9A24B",
      windowColor: "#8FB4CC",
      frontWindowColor: "#FFF4C2",
      wheelColor: "#2C2C2C",
    },
  },
] as const;

/** 足す列車の色: 今ある列車が使っていないラインカラーのプリセット（使い切っていれば順に繰り返す） */
export const nextTrainCustomization = (used: TrainCustomization[]): TrainCustomization => {
  const preset =
    TRAIN_COLOR_PRESETS.find((p) => !used.some((c) => c.stripeColor === p.colors.stripeColor)) ??
    TRAIN_COLOR_PRESETS[used.length % TRAIN_COLOR_PRESETS.length];
  return { model: "commuter", ...preset.colors };
};

/** 列車の一覧で、どの列車かを示す色見本（CSS の background） */
export const trainSwatch = ({ model, bodyColor, roofColor, stripeColor }: TrainCustomization) =>
  model === "shinkansen"
    ? `linear-gradient(${roofColor} 40%, ${stripeColor} 40% 60%, ${bodyColor} 60%)`
    : `linear-gradient(${bodyColor} 25%, ${stripeColor} 25% 75%, ${bodyColor} 75%)`;
