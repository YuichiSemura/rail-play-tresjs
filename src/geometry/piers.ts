// 橋脚の候補
import { CURVE_SEGMENT_ANGLE as CURVE_ANGLE, MIN_PIER_HEIGHT } from "../constants/rail";
import type { Vec3 } from "../types/common";
import type { Rail } from "../types/rail";
import { railPorts } from "./trackGraph";

// 橋脚候補点の型定義
interface PierCandidate {
  position: Vec3;
  railHeight: number;
  rotation: number;
}

// レールの接続点での回転角度を取得
const getRailRotationAtConnection = (rail: Rail, connectionType: "start" | "end"): number => {
  // 線路の接線方向を取得
  let railDirection: number;
  if (rail.type === "switch") {
    // 外向きの向きに垂直（橋脚は前後対称なので向きの正逆は問わない）
    return railPorts(rail)[connectionType === "start" ? 0 : 1].heading + Math.PI / 2;
  }
  if (rail.type === "curve" || rail.type === "curve-slope") {
    // カーブの場合、接続点での接線方向を計算
    const baseRotation = rail.rotation[1];
    if (connectionType === "start") {
      railDirection = baseRotation;
    } else {
      // 終点の場合は、カーブの終端での方向
      const curveAngle = rail.direction === "right" ? -CURVE_ANGLE : CURVE_ANGLE;
      return baseRotation + curveAngle + Math.PI / 2;
    }
  } else {
    // 直線レール、スロープ、駅、踏切の場合
    return rail.rotation[1] + Math.PI / 2; // 橋脚は線路に垂直
  }
  // カーブ開始点の場合
  return railDirection + Math.PI / 2;
};

// 橋脚配置候補点を生成
export const generatePierCandidates = (rails: Rail[]): PierCandidate[] => {
  const candidates: PierCandidate[] = [];
  const SNAP_THRESHOLD = 0.1; // 重複除去用の閾値

  const findAt = (point: Vec3) =>
    candidates.find((c) => Math.hypot(c.position[0] - point[0], c.position[2] - point[2]) < SNAP_THRESHOLD);

  for (const rail of rails) {
    for (const side of ["start", "end"] as const) {
      const point = rail.connections[side];
      if (point[1] < MIN_PIER_HEIGHT) continue;
      const rotation = getRailRotationAtConnection(rail, side);
      // 同じ位置に複数の候補がある場合は1つにまとめ、より高い線路の高さを採用
      const existing = findAt(point);
      if (!existing) {
        candidates.push({ position: [point[0], 0, point[2]], railHeight: point[1], rotation });
      } else if (existing.railHeight < point[1]) {
        existing.railHeight = point[1];
        existing.rotation = rotation;
      }
    }

    // 分岐レールの分岐先の候補（分岐レールは平坦なので、高さは他の端と同じ）
    if (rail.type === "switch" && rail.connections.branch[1] >= MIN_PIER_HEIGHT) {
      const branch = rail.connections.branch;
      if (!findAt(branch)) {
        candidates.push({
          position: [branch[0], 0, branch[2]],
          railHeight: branch[1],
          rotation: railPorts(rail)[2].heading + Math.PI / 2,
        });
      }
    }
  }

  return candidates;
};

// スマートスナップ: 最も近い橋脚候補を検索
export const findNearestPierCandidate = (clickPos: Vec3, candidates: PierCandidate[]): PierCandidate | null => {
  const SNAP_THRESHOLD = 2.0; // スナップ範囲（2グリッド以内）
  let nearest: PierCandidate | null = null;
  let minDistance = Infinity;

  for (const candidate of candidates) {
    const distance = Math.hypot(clickPos[0] - candidate.position[0], clickPos[2] - candidate.position[2]);

    if (distance < minDistance && distance < SNAP_THRESHOLD) {
      minDistance = distance;
      nearest = candidate;
    }
  }

  return nearest;
};
