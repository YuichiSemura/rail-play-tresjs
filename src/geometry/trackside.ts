// 駅・踏切の両側の形
import {
  CROSSING_POLE_OFFSET,
  RAIL_DOUBLE_TRACK_SPACING,
  RAIL_STRAIGHT_FULL_LENGTH,
  RAIL_THICKNESS,
  STATION_PLATFORM_OFFSET,
  STATION_PLATFORM_WIDTH,
} from "../constants/rail";
import type { Vec3 } from "../types/common";
import type { CrossingRail, Rail, StationRail } from "../types/rail";
import { isFullStraight, railPose, segmentLength, switchPath } from "./railPath";
import type { TrackGraph } from "./trackGraph";

/** 線路の上の点。lateral 等は基準のレールから見た値（trackPointsBeside が返す） */
type TrackPoint = { along: number; lateral: number; angle: number; rail: Rail };

/**
 * 駅・踏切の、線路の両側の形（隣の線路の有無から毎回求める）。並びは [ローカル -Z 側, +Z 側]
 * - station: その側にホームを出すか
 * - crossing: その側の柱・遮断機を、標準の位置からどれだけ外へずらすか（null なら出さない）
 */
export type TracksideLayout =
  { type: "station"; platforms: [boolean, boolean] } | { type: "crossing"; shifts: [number | null, number | null] };

/** レールのローカル座標（along: 線路方向 = X、lateral: 横方向 = Z）での点の位置 */
const toLocal = (rail: Rail, p: Vec3) => {
  const c = Math.cos(rail.rotation[1]);
  const s = Math.sin(rail.rotation[1]);
  const dx = p[0] - rail.position[0];
  const dz = p[2] - rail.position[2];
  return { along: dx * c - dz * s, lateral: dx * s + dz * c };
};

/** 2つのレールの向きのずれ（逆向きも平行とみなす。0 〜 π/2） */
const angleBetween = (a: number, b: number) => Math.asin(Math.min(1, Math.abs(Math.sin(a - b))));

/** 直線1本分のレールの真横（前後にはみ出さない範囲）を、ほぼ同じ高さで通る線路の点 */
const trackPointsBeside = (rail: Rail, rails: Rail[]): TrackPoint[] => {
  const STEP = 0.05;
  const HEIGHT_CLEARANCE = 0.5; // 列車・看板の高さ。これより上下に離れていればぶつからない
  const points: TrackPoint[] = [];
  for (const other of rails) {
    if (other.id === rail.id) continue;
    const paths = other.type === "switch" ? [switchPath(other, "end"), switchPath(other, "branch")] : [other];
    for (const path of paths) {
      const n = Math.ceil(segmentLength(path) / STEP);
      for (let i = 0; i <= n; i++) {
        const { point, theta } = railPose(path, i / n);
        if (Math.abs(point[1] - rail.position[1]) >= HEIGHT_CLEARANCE) continue;
        const { along, lateral } = toLocal(rail, point);
        // 前後につながるレールの端を含めないよう、わずかに内側だけを見る
        if (Math.abs(along) > RAIL_STRAIGHT_FULL_LENGTH / 2 - 0.01) continue;
        points.push({ along, lateral, angle: angleBetween(theta, rail.rotation[1]), rail: other });
      }
    }
  }
  return points;
};

/** other が、rail と複線の間隔で平行に並ぶ直線か。前後のずれは maxAlong 未満まで認める */
const isDoubleTrackPair = (rail: Rail, other: Rail, maxAlong: number): boolean => {
  if (other.id === rail.id || !isFullStraight(rail) || !isFullStraight(other)) return false;
  const { along, lateral } = toLocal(rail, other.position);
  return (
    Math.abs(other.position[1] - rail.position[1]) < 1e-2 &&
    angleBetween(other.rotation[1], rail.rotation[1]) < 0.1 && // 結合部のあそびによるずれを認める
    Math.abs(Math.abs(lateral) - RAIL_DOUBLE_TRACK_SPACING) < 0.1 &&
    Math.abs(along) < maxAlong
  );
};

/** 前後にずれていても、遮断機どうしが重なる範囲なら1つの踏切にまとめる */
const isCrossingPair = (rail: Rail, other: Rail) => other.type === "crossing" && isDoubleTrackPair(rail, other, 1.25);

/** 踏切のレールごとの、1つの踏切に見えるレールの id（自分を含む） */
export const crossingUnits = (rails: Rail[]): Map<string, string[]> => {
  const units = new Map<string, string[]>();
  for (const first of rails) {
    if (first.type !== "crossing" || units.has(first.id)) continue;
    const unit: Rail[] = [first];
    for (const rail of unit) unit.push(...rails.filter((r) => isCrossingPair(rail, r) && !unit.includes(r)));
    const ids = unit.map((r) => r.id);
    for (const id of ids) units.set(id, ids);
  }
  return units;
};

/** 踏切に変える（戻す）とき一緒に変える、複線の間隔でぴったり並んだレール（rail 自身を含む。3本以上並んでいれば全部） */
export const crossingGroup = (rail: Rail, rails: Rail[]): Rail[] => {
  const group = [rail];
  for (const current of group) {
    for (const other of rails) {
      // 隣の駅は、勝手に踏切に変えない
      if (other.type === "station" || group.some((r) => r.id === other.id)) continue;
      if (isDoubleTrackPair(current, other, 0.1)) group.push(other);
    }
  }
  return group;
};

/**
 * 駅・踏切が隣の線路や列車とぶつからないよう、両側の形を決める
 *
 * - 駅: ホームの場所を線路が通る側には、ホームを出さない
 * - 踏切: 隣も踏切なら、その側の柱・遮断機は隣に任せて出さない（並んだ全体で1つの踏切に見える）。
 *   踏切でない線路が通っていれば、その外側までずらす
 */
export const tracksideLayout = (rail: StationRail | CrossingRail, rails: Rail[]): TracksideLayout => {
  const points = trackPointsBeside(rail, rails);
  const trackHalf = RAIL_THICKNESS / 2;
  const platformEdge = STATION_PLATFORM_OFFSET + STATION_PLATFORM_WIDTH / 2;

  if (rail.type === "station") {
    const hasPlatform = (side: number) =>
      !points.some((p) => p.lateral * side > 0 && p.lateral * side < platformEdge + trackHalf - 1e-3);
    return { type: "station", platforms: [hasPlatform(-1), hasPlatform(1)] };
  }

  const POLE_HALF = 0.11; // 柱の土台の半径
  const pairs = rails.filter((r) => isCrossingPair(rail, r));
  const shift = (side: number): number | null => {
    if (pairs.some((r) => toLocal(rail, r.position).lateral * side > 0)) return null;
    let offset = CROSSING_POLE_OFFSET;
    // 横切る線路はどこまでずらしても避けられないので、平行に近いものだけを見る。内側から順に避けていく
    const beside = points
      .filter((p) => p.angle < Math.PI / 3 && p.lateral * side > 0)
      .sort((a, b) => a.lateral * side - b.lateral * side);
    for (const p of beside) {
      const lateral = p.lateral * side;
      if (Math.abs(lateral - offset) >= trackHalf + POLE_HALF) continue;
      // 隣が駅なら、その外側のホームも避ける
      const platform = p.rail.type === "station" ? platformEdge - trackHalf : 0;
      offset = lateral + platform + CROSSING_POLE_OFFSET;
    }
    return offset - CROSSING_POLE_OFFSET;
  };
  return { type: "crossing", shifts: [shift(-1), shift(1)] };
};

/** ホームのある駅レールがつながった、ひと続きのホーム。leverPosition は「とまれ／すすめ」を出す場所 */
export type StationPlatform = { railIds: string[]; leverPosition: Vec3 };

/** 線路ごとのホーム。両側を線路にはさまれてホームのない駅レール（3本以上並んだ真ん中など）は含めない */
export const stationPlatforms = (
  { ports, partner }: TrackGraph,
  layouts: Map<string, TracksideLayout>,
): StationPlatform[] => {
  const LEVER_HEIGHT = 0.6;
  const sidesOf = (rail: Rail): [boolean, boolean] => {
    const layout = layouts.get(rail.id);
    return layout?.type === "station" ? layout.platforms : [false, false];
  };
  const found = new Set<string>();
  const platforms: StationPlatform[] = [];
  for (const { rail: first } of ports) {
    if (found.has(first.id) || !sidesOf(first).includes(true)) continue;
    found.add(first.id);
    const group = [first];
    for (const rail of group) {
      ports.forEach((port, i) => {
        const next = port.rail.id === rail.id ? ports[partner[i]]?.rail : undefined;
        if (!next || found.has(next.id) || !sidesOf(next).includes(true)) return;
        found.add(next.id);
        group.push(next);
      });
    }
    const center = (axis: 0 | 1 | 2) => group.reduce((sum, r) => sum + r.position[axis], 0) / group.length;
    const offset = sidesOf(first)[1] ? STATION_PLATFORM_OFFSET : -STATION_PLATFORM_OFFSET;
    const yaw = first.rotation[1];
    platforms.push({
      railIds: group.map((r) => r.id),
      leverPosition: [center(0) + offset * Math.sin(yaw), center(1) + LEVER_HEIGHT, center(2) + offset * Math.cos(yaw)],
    });
  }
  return platforms;
};
