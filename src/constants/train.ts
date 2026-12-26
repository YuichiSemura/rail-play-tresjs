// 列車描画・移動用の共有定数
import type { TrainCustomization } from "../types/gameObjects";

export const TRAIN_SCALE = 0.3; // モデルのスケール
const BASE_HEIGHT_OFFSET = 1.03; // 元モデルの床から中心までの高さ
export const HEIGHT_OFFSET = BASE_HEIGHT_OFFSET * TRAIN_SCALE; // ワールドでの高さ補正
export const WHEEL_BASE = 1.6 * TRAIN_SCALE; // 前後の車輪の間隔（Train.vue の車輪は z = ±0.8）

export const DEFAULT_CAR_COUNT = 3; // 1編成の車両数（初期値）
export const MIN_CAR_COUNT = 2;
export const MAX_CAR_COUNT = 8;
export const CAR_LENGTH_WORLD = 2.3 * TRAIN_SCALE; // 屋根長から近似
export const COUPLER_GAP = 0.16; // 連結余裕
export const CAR_SPACING = CAR_LENGTH_WORLD + COUPLER_GAP; // 各車中心間距離
/** 先頭車両の中心から最後尾の車両の中心まで */
export const trainLength = (cars: number) => (cars - 1) * CAR_SPACING;
export const TRAIN_OVERHANG = CAR_LENGTH_WORLD / 2; // 両端の車両の中心から、編成の端まで

export const TRAIN_GAP = 0.3; // 列車どうし（待つ列車と分岐レール）の間にあける距離
export const MAX_TRAINS = 6; // 編成数の上限（描画の重さから）
export const TRACK_LENGTH_PER_TRAIN = 5; // 1編成あたりに必要な線路の長さ

/** 通勤電車の色のプリセット。列車を足すときは、使っていない色を上から順に使う */
export const TRAIN_COLOR_PRESETS = [
  {
    key: "default",
    label: "デフォルト",
    button: "primary",
    colors: {
      bodyColor: "#2E86C1",
      roofColor: "#1B4F72",
      windowColor: "#85C1E9",
      frontWindowColor: "#F7DC6F",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "red",
    label: "赤い電車",
    button: "#C62828",
    colors: {
      bodyColor: "#E74C3C",
      roofColor: "#B71C1C",
      windowColor: "#FFCDD2",
      frontWindowColor: "#FAD7A0",
      wheelColor: "#424242",
    },
  },
  {
    key: "green",
    label: "緑の電車",
    button: "success",
    colors: {
      bodyColor: "#27AE60",
      roofColor: "#1B5E20",
      windowColor: "#C8E6C9",
      frontWindowColor: "#D5F5E3",
      wheelColor: "#2E2E2E",
    },
  },
  {
    key: "yellow",
    label: "黄色い電車",
    button: "#F9A825",
    colors: {
      bodyColor: "#F4C20D",
      roofColor: "#8D6E00",
      windowColor: "#FFF3C4",
      frontWindowColor: "#D6EAF8",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "purple",
    label: "紫の電車",
    button: "#6A1B9A",
    colors: {
      bodyColor: "#8E44AD",
      roofColor: "#4A235A",
      windowColor: "#E8DAEF",
      frontWindowColor: "#F7DC6F",
      wheelColor: "#2C2C2C",
    },
  },
  {
    key: "white",
    label: "白い電車",
    button: "#546E7A",
    colors: {
      bodyColor: "#ECF0F1",
      roofColor: "#7F8C8D",
      windowColor: "#AED6F1",
      frontWindowColor: "#5DADE2",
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

/** 列車の一覧で、どの列車かを示す色見本（CSS の background） */
export const trainSwatch = ({ model, bodyColor, roofColor, stripeColor }: TrainCustomization) =>
  model === "shinkansen" ? `linear-gradient(${roofColor} 40%, ${stripeColor} 40% 60%, ${bodyColor} 60%)` : bodyColor;
