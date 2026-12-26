// 共通レール定数定義
// どのコンポーネントからも import して使用してください。

// 1本の直線レールの中心から端までの長さ（片側）
export const RAIL_STRAIGHT_HALF_LENGTH = 1; // => フル長さ 2
export const RAIL_STRAIGHT_FULL_LENGTH = RAIL_STRAIGHT_HALF_LENGTH * 2;
export const RAIL_THICKNESS = 0.4; // 以前: 内1.8, 外2.2 -> 差 0.4

// 直線レールのジオメトリ寸法 (length, height, width)
export const RAIL_STRAIGHT_GEOMETRY: [number, number, number] = [RAIL_STRAIGHT_FULL_LENGTH, 0.2, RAIL_THICKNESS];

// カーブ 1 セグメント角度（8 本で一周）
export const CURVE_SEGMENT_ANGLE = Math.PI / 4; // 45°

// カーブ半径（中心からレール中心線まで）
export const RAIL_CURVE_RADIUS = 2;

// カーブレールの太さ（外径 - 内径）
export const RAIL_CURVE_INNER_RADIUS = RAIL_CURVE_RADIUS - RAIL_THICKNESS / 2; // 1.8
export const RAIL_CURVE_OUTER_RADIUS = RAIL_CURVE_RADIUS + RAIL_THICKNESS / 2; // 2.2

// 複線の線路間隔（プラレールの複線幅 60mm を、直線 216mm = 2 として換算）
export const RAIL_DOUBLE_TRACK_SPACING = RAIL_STRAIGHT_FULL_LENGTH * (60 / 216); // ≈ 0.556
// 複線外側曲線の半径（通常のカーブと並べると、線路間隔のまま曲がる）
export const RAIL_DOUBLE_CURVE_RADIUS = RAIL_CURVE_RADIUS + RAIL_DOUBLE_TRACK_SPACING; // ≈ 2.556

// 駅のホーム（線路の中心からホームの中心までの距離と幅）
export const STATION_PLATFORM_OFFSET = 0.4;
export const STATION_PLATFORM_WIDTH = 0.4;
// 踏切の柱・遮断機から、いちばん近い線路の中心までの距離
export const CROSSING_POLE_OFFSET = 0.85 * (2 / 3); // ≈ 0.567

// Uターンレールの外形（プラレール R-10 の実測値: 全長 422mm・幅 306mm。複線と同じく直線 216mm = 2 として換算）
export const RAIL_U_TURN_LENGTH = RAIL_STRAIGHT_FULL_LENGTH * (422 / 216); // ≈ 3.907
export const RAIL_U_TURN_WIDTH = RAIL_STRAIGHT_FULL_LENGTH * (306 / 216); // ≈ 2.833

// カーブレールの垂直方向の厚み（Extrude depth）
export const RAIL_HEIGHT = 0.1;

// スロープ（ランプ）設定
// 直線の二倍（長さ4）の間に高さ1上がる
export const RAIL_SLOPE_RUN = RAIL_STRAIGHT_FULL_LENGTH * 2; // 4
export const RAIL_SLOPE_RISE = 0.7; // +0.7 上昇
export const RAIL_CURVE_SLOPE_RISE = RAIL_SLOPE_RISE / 4; // 曲線スロープの上昇 = 0.175
export const RAIL_SLOPE_PITCH = Math.atan(RAIL_SLOPE_RISE / RAIL_SLOPE_RUN); // 傾斜角 ≈ 14°
export const RAIL_SLOPE_LENGTH_3D = Math.sqrt(RAIL_SLOPE_RUN ** 2 + RAIL_SLOPE_RISE ** 2);

// 高さ制限
export const MAX_RAIL_HEIGHT = 6 * RAIL_SLOPE_RISE; // 6個分の高さまで
export const MIN_PIER_HEIGHT = RAIL_SLOPE_RISE; // 1個分以上の高さが必要

// 便利まとめ
export const RAIL_CURVE_RING_ARGS: [number, number, number, number, number, number] = [
  RAIL_CURVE_INNER_RADIUS,
  RAIL_CURVE_OUTER_RADIUS,
  32, // segments
  1,
  Math.PI / 4,
  CURVE_SEGMENT_ANGLE,
];
