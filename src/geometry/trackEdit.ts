// 置いてある線路を変える計算（削除できるかの判定・直線の挿入・間を詰める削除・駅や踏切への変換）。線路を受け取って結果を返し、元の線路は変えない
import type { Vec3 } from "../types/common";
import type { PierData } from "../types/gameObjects";
import type { Rail } from "../types/rail";
import { makeStraight, transformRail } from "./makeRail";
import { canPlaceRail } from "./placement";
import { isFullStraight } from "./railPath";
import { railPorts, type TrackGraph } from "./trackGraph";
import { crossingGroup, tracksideLayout, type TracksideLayout } from "./trackside";

/** from からつながりをたどって届くレールの id（from を含む）。isCut が真のポートからは先へ進まない */
const reachableRails = (
  { ports, partner }: TrackGraph,
  from: string,
  isCut: (port: number) => boolean,
): Set<string> => {
  const neighbors = new Map<string, string[]>();
  ports.forEach((port, i) => {
    const list = neighbors.get(port.rail.id) ?? [];
    if (partner[i] !== -1 && !isCut(i)) list.push(ports[partner[i]].rail.id);
    neighbors.set(port.rail.id, list);
  });
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length > 0) {
    for (const next of neighbors.get(queue.pop() as string) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
};

/** レールを取り除いても、残りが1つにつながったままか */
export const staysConnectedWithout = (graph: TrackGraph, id: string): boolean => {
  const { ports, partner } = graph;
  const rest = new Set(ports.map((p) => p.rail.id).filter((other) => other !== id));
  const [first] = rest;
  if (first === undefined) return true;
  return reachableRails(graph, first, (i) => ports[partner[i]].rail.id === id).size === rest.size;
};

const isNear = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.1;

/** 平行移動する線路（moved）の端の真下にある橋脚を一緒に動かす。keep（動かさない側の端）の橋脚は残す */
const movePiers = (piers: PierData[], moved: Rail[], keep: Vec3, dx: number, dz: number): PierData[] => {
  const points = moved.flatMap(railPorts).map((p) => p.point);
  return piers.map((pier) =>
    !isNear(pier.position, keep) && points.some((q) => isNear(pier.position, q))
      ? { ...pier, position: [pier.position[0] + dx, pier.position[1], pier.position[2] + dz] as Vec3 }
      : pier,
  );
};

/**
 * (x, z) に最も近いつなぎ目に、長さ length の直線レールを挿入したときの線路
 * つなぎ目で線路を2つに切り、レールの少ない側を、挿入するレールの長さだけ平行移動する
 * つなぎ目が輪の一部（切っても線路が分かれない）のときは挿入できない
 */
export const planInsertion = (
  { rails, graph, piers, length }: { rails: Rail[]; graph: TrackGraph; piers: PierData[]; length: number },
  x: number,
  z: number,
): { inserted: Rail; moved: Rail[]; piers: PierData[] } | { error: string } => {
  const { ports, partner } = graph;
  let joint = -1;
  let minDistance = Number.POSITIVE_INFINITY;
  ports.forEach((port, i) => {
    if (partner[i] < i) return; // 未接続と、ペアの2つ目は除く
    const distance = Math.hypot(port.point[0] - x, port.point[2] - z);
    if (distance < minDistance) {
      minDistance = distance;
      joint = i;
    }
  });
  if (joint === -1) return { error: "レールを挿入できるつなぎ目がありません" };

  // つなぎ目を切ったときに、片側から届くレール
  const cut = [joint, partner[joint]];
  const far = reachableRails(graph, ports[cut[1]].rail.id, (i) => cut.includes(i));
  if (far.has(ports[cut[0]].rail.id)) return { error: "輪になっている部分には挿入できません" };

  // レールの少ない側を動かす。動かさない側の端から、挿入するレールを延ばす
  const moveFar = far.size * 2 <= rails.length;
  const fixed = ports[moveFar ? cut[0] : cut[1]];
  const movedSource = rails.filter((r) => far.has(r.id) === moveFar);
  const inserted = makeStraight({ point: fixed.point, theta: fixed.heading }, length);
  const to = inserted.connections.end;
  const moved = movedSource.map((r) => transformRail(r, fixed.point, to, 0));
  if (![inserted, ...moved].every(canPlaceRail)) return { error: "線路がエリア外に出るため挿入できません" };

  // 動く側のレールの端の真下にある橋脚も一緒に動かす（切ったつなぎ目の橋脚は残す）
  const dx = to[0] - fixed.point[0];
  const dz = to[2] - fixed.point[2];
  return { inserted, moved, piers: movePiers(piers, movedSource, fixed.point, dx, dz) };
};

/**
 * 取り除くと線路が2つに分かれる直線レール（駅・踏切を含む）を取り除き、間を詰めたときの線路
 * レールの少ない側を、取り除くレールの長さだけ平行移動してつなぐ
 */
export const planClosing = (
  { rails, graph, piers }: { rails: Rail[]; graph: TrackGraph; piers: PierData[] },
  id: string,
): { moved: Rail[]; piers: PierData[] } | { error: string } => {
  const removed = rails.find((r) => r.id === id);
  if (removed?.type !== "straight" && removed?.type !== "station" && removed?.type !== "crossing") {
    return { error: "線路が2つに分かれてしまうため、削除できません（間を詰められるのは直線レールだけです）" };
  }
  const { ports, partner } = graph;
  const endPort = ports.findIndex((p) => p.rail.id === id && p.side === "end");
  if (partner[endPort] === -1) return { error: "間を詰める相手のレールがありません" };

  // 取り除くレールの end 側につながっているレール
  const endSide = reachableRails(graph, ports[partner[endPort]].rail.id, (i) => ports[partner[i]].rail.id === id);
  const moveEndSide = endSide.size * 2 <= rails.length - 1;
  const { start, end } = removed.connections;
  const [from, to] = moveEndSide ? [end, start] : [start, end];
  const movedSource = rails.filter((r) => r.id !== id && endSide.has(r.id) === moveEndSide);
  const moved = movedSource.map((r) => transformRail(r, from, to, 0));
  if (!moved.every(canPlaceRail)) return { error: "線路がエリア外に出るため、間を詰められません" };

  // 詰めたつなぎ目の両側に橋脚があれば、重ならないように片方だけ残す
  const rest = piers.some((p) => isNear(p.position, to)) ? piers.filter((p) => !isNear(p.position, from)) : piers;
  return { moved, piers: movePiers(rest, movedSource, to, to[0] - from[0], to[2] - from[2]) };
};

/** 床の上の点に最も近いレール（直線とみなす）。reach 以内になければ null */
export const nearestGroundRail = (rails: Rail[], x: number, z: number, reach: number): Rail | null => {
  let nearest: Rail | null = null;
  let minDistance = reach;
  for (const rail of rails) {
    const { start, end } = rail.connections;
    if (start[1] > 1e-3) continue; // 高架は床の上の点と見た目の位置がずれるので、レールを直接指したときだけ選ぶ
    const dx = end[0] - start[0];
    const dz = end[2] - start[2];
    const t = Math.max(0, Math.min(1, ((x - start[0]) * dx + (z - start[2]) * dz) / (dx * dx + dz * dz)));
    const distance = Math.hypot(start[0] + dx * t - x, start[2] + dz * t - z);
    if (distance < minDistance) {
      minDistance = distance;
      nearest = rail;
    }
  }
  return nearest;
};

/** id のレールを変えるとき、一緒に変わるレール。駅は1本ずつ、踏切は複線の隣も一緒 */
export const conversionIds = (rails: Rail[], id: string, type: "station" | "crossing"): Set<string> => {
  const rail = rails.find((r) => r.id === id);
  if (!rail || !isFullStraight(rail)) return new Set();
  return new Set(type === "crossing" ? crossingGroup(rail, rails).map((r) => r.id) : [id]);
};

/** ids のレールの種類を変えたレール列。形とつながりは変わらない */
export const withType = (rails: Rail[], ids: Set<string>, type: "straight" | "station" | "crossing"): Rail[] =>
  rails.map((r) => (ids.has(r.id) && isFullStraight(r) ? { ...r, type } : r));

/** 駅・踏切の両側の形（レール id ごと） */
export const layoutTrackside = (rails: Rail[]): Map<string, TracksideLayout> => {
  const layouts = new Map<string, TracksideLayout>();
  for (const rail of rails) {
    if (rail.type === "station" || rail.type === "crossing") layouts.set(rail.id, tracksideLayout(rail, rails));
  }
  return layouts;
};
