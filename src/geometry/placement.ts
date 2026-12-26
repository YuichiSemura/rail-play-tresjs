// レールを置ける範囲の判定
import { AREA_LIMIT } from "../constants/area";
import { MAX_RAIL_HEIGHT, RAIL_SLOPE_RISE, RAIL_SLOPE_RUN } from "../constants/rail";
import type { Pose, Vec3 } from "../types/common";
import type { Rail } from "../types/rail";
import { pathPose } from "./railPath";

/**
 * スロープ配置の妥当性をチェック
 *
 * @param pose 配置起点と向き
 * @param ascending 上り坂かどうか
 * @param height 上り下りする高さ（デフォルト: スロープ。曲線スロープは RAIL_CURVE_SLOPE_RISE）
 * @returns 配置可能かどうか
 *
 * 【チェック項目】
 * 1. 地面レベル（Y=0）より下に潜らないか
 * 2. 最大高度制限を超えないか
 *
 * 【注意点】
 * - 浮動小数点演算の誤差を考慮してEPSILONを使用
 * - 下り坂の場合、終点が地下に潜る可能性がある
 */
export const canPlaceSlope = (pose: Pose, ascending = true, height = RAIL_SLOPE_RISE): boolean => {
  const start = pose.point;
  const dirx = Math.cos(pose.theta);
  const dirz = Math.sin(pose.theta);
  const rise = ascending ? height : -height;
  const EPSILON = 1e-10; // 浮動小数点誤差対策
  const end: Vec3 = [start[0] + dirx * RAIL_SLOPE_RUN, start[1] + rise, start[2] + dirz * RAIL_SLOPE_RUN];

  // 地面レベル（Y=0）より下がるかチェック
  if (start[1] < -EPSILON || end[1] < -EPSILON) return false;

  // 最大高さ制限チェック
  if (start[1] > MAX_RAIL_HEIGHT || end[1] > MAX_RAIL_HEIGHT) return false;

  return true;
};

// 指定エリア内に点があるかチェックする関数
const isWithinArea = (point: Vec3): boolean => {
  return Math.abs(point[0]) <= AREA_LIMIT && Math.abs(point[2]) <= AREA_LIMIT;
};

// レールが配置可能かチェックする関数
export const canPlaceRail = (rail: Rail): boolean => {
  // 分岐レールは3つ目の端もチェック
  if (rail.type === "switch") {
    const branch = rail.connections.branch;
    if (!isWithinArea(branch) || branch[1] > MAX_RAIL_HEIGHT || branch[1] < -1e-10) return false;
  }

  // Uターンレールは出入口から大きくふくらむので、途中の点もチェック
  if (rail.type === "u-turn") {
    for (let i = 1; i < 32; i++) {
      if (!isWithinArea(pathPose(rail, i / 32).point)) return false;
    }
  }

  // エリア内チェック
  const startInArea = isWithinArea(rail.connections.start);
  const endInArea = isWithinArea(rail.connections.end);
  const positionInArea = isWithinArea(rail.position);

  // 高さ制限チェック（最大高度）
  const startHeightOk = rail.connections.start[1] <= MAX_RAIL_HEIGHT;
  const endHeightOk = rail.connections.end[1] <= MAX_RAIL_HEIGHT;
  const positionHeightOk = rail.position[1] <= MAX_RAIL_HEIGHT;

  // 床の下チェック（最小高度）
  const EPSILON = 1e-10; // 浮動小数点誤差対策
  const startAboveGround = rail.connections.start[1] >= -EPSILON;
  const endAboveGround = rail.connections.end[1] >= -EPSILON;
  const positionAboveGround = rail.position[1] >= -EPSILON;

  return (
    startInArea &&
    endInArea &&
    positionInArea &&
    startHeightOk &&
    endHeightOk &&
    positionHeightOk &&
    startAboveGround &&
    endAboveGround &&
    positionAboveGround
  );
};
