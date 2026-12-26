// レールのつながりと、結合部のあそび
import type { Vec3 } from "../types/common";
import type { Rail, SwitchRail } from "../types/rail";
import { transformRail } from "./makeRail";
import { poseFromRailEnd, switchPath } from "./railPath";

export type PortSide = "start" | "end" | "branch";

/** レールの出入口。heading はレールの外へ向かう向き。branch は分岐レールだけが持つ */
export type RailPort = { rail: Rail; side: PortSide; point: Vec3; heading: number };

/** 走行経路の1区間。reversed のときは end → start の向きに通る（分岐レールは通る側の直線・カーブに置き換えたもの） */
export type RouteStep = { rail: Rail; reversed: boolean };

/** レールのつながり。partner[i] はポート i の接続先ポートの添字（なければ -1） */
export type TrackGraph = { ports: RailPort[]; partner: number[] };

/** 端どうしが近くまで来ているのにつながらない理由 */
export type TrackIssue = { reason: "height" | "play" } | { reason: "heading"; headingDiff: number };

export type TrackAnalysis = {
  /** 描画・走行用のレール（並びは入力と同じ）。完成時は結合部のあそびで補正したもの、それ以外は入力そのもの */
  rails: Rail[];
  /** rails のポートとつながり（あそびで閉じる結合部も含む） */
  graph: TrackGraph;
  /** 入力のレールのうち、どこともつながっていないポート（次のレールを置ける場所） */
  openPorts: RailPort[];
  /** すべてのポートがつながり、あそびで閉じられた（= 行き止まりなく走れる） */
  complete: boolean;
  issue: TrackIssue | null;
};

// ループを閉じるときの許容値
const LOOP_CLOSE_DISTANCE = 0.5; // あそびで閉じる端どうしの水平距離
const LOOP_CLOSE_EPSILON = 1e-3; // 高さ・向きの一致判定
const JOINT_PLAY_MAX = (3 * Math.PI) / 180; // 結合部1か所あたりのあそび（±3°）
const MAX_ITER = 30; // あそびの計算のくり返し回数の上限
// ポートどうしがつながっているとみなす水平距離（置いたレールの端は既存の端と完全に一致する）
const JOINT_SNAP_DISTANCE = 1e-2;

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * レールの出入口（start / end の2つ。分岐レールは branch を加えた3つ）
 * start の外向きは進行方向の逆、end / branch の外向きは終端での進行方向
 */
export const railPorts = (rail: Rail): RailPort[] => {
  const ports: RailPort[] = [
    { rail, side: "start", point: rail.connections.start, heading: rail.rotation[1] + Math.PI },
    { rail, side: "end", point: rail.connections.end, heading: poseFromRailEnd(rail).theta },
  ];
  if (rail.type === "switch") {
    const heading = poseFromRailEnd(switchPath(rail, "branch")).theta;
    ports.push({ rail, side: "branch", point: rail.connections.branch, heading });
  }
  return ports;
};

const connectionPoint = (rail: Rail, side: PortSide): Vec3 =>
  side === "branch" ? (rail as SwitchRail).connections.branch : rail.connections[side];

/**
 * ポートどうしの接続を、近さと向きから求める（つながりは保存せず毎回判定する）
 *
 * @returns ports: 全レールのポート（レール順）、owner: ポートが属するレールの添字、partner: 接続先ポートの添字（なければ -1）
 *
 * 【判定】水平距離が JOINT_SNAP_DISTANCE 未満・高さが一致・外向きが逆向き
 * レール数は数百本程度なので総当たり（O(n²)）で求める
 */
const matchPorts = (rails: Rail[]) => {
  const ports: RailPort[] = [];
  const owner: number[] = [];
  rails.forEach((rail, i) => {
    for (const port of railPorts(rail)) {
      ports.push(port);
      owner.push(i);
    }
  });
  const partner = new Array<number>(ports.length).fill(-1);
  for (let i = 0; i < ports.length; i++) {
    if (partner[i] !== -1) continue;
    const a = ports[i];
    let best = -1;
    let bestDist = JOINT_SNAP_DISTANCE;
    for (let j = i + 1; j < ports.length; j++) {
      if (partner[j] !== -1 || owner[j] === owner[i]) continue;
      const b = ports[j];
      const dist = Math.hypot(a.point[0] - b.point[0], a.point[2] - b.point[2]);
      if (dist >= bestDist) continue;
      if (Math.abs(a.point[1] - b.point[1]) > LOOP_CLOSE_EPSILON) continue;
      if (Math.abs(wrapAngle(a.heading - b.heading - Math.PI)) > LOOP_CLOSE_EPSILON) continue;
      best = j;
      bestDist = dist;
    }
    if (best !== -1) {
      partner[i] = best;
      partner[best] = i;
    }
  }
  return { ports, owner, partner };
};

/**
 * 線路全体のつながりを調べ、結合部の「あそび」で輪を閉じる
 *
 * @param rails 保存データのレール列（並び順は問わない）
 *
 * 【あそびで閉じる結合部】
 * - どこともつながっていない端どうしが近く（LOOP_CLOSE_DISTANCE 未満）、高さと向きが合っていれば、つながっているとみなす
 * - 近いのに高さ・向きが合わなければ issue（height / heading）にする
 *
 * 【補正の計算】
 * - レールを根から深さ優先でたどった木を作り、木の辺（結合部）ごとに微小回転 δ を与える（根のレールは固定）
 * - 木に入らない結合部（あそびで閉じる結合部と、輪をぴったり閉じている結合部）ごとに、
 *   向きがそろう・両側の端の位置（x, z）が一致する、の3本の拘束を立てる
 * - 線形化した拘束 Aδ = b の最小ノルム解 δ = Aᵀ(AAᵀ)⁻¹b を求め、非線形分は数回反復して消す
 * - すべての |δ| があそびの上限以内のときだけ閉じられたとみなす（超えたら issue: play）
 * - 輪が1つ（分岐なし）のときは、根から1周たどった列の各結合部に δ を与える計算になる
 */
export const analyzeTrack = (rails: Rail[]): TrackAnalysis => {
  const { ports, owner, partner } = matchPorts(rails);
  const n = rails.length;
  const open = (linked: number[]) => ports.filter((_, i) => linked[i] === -1);
  const asIs = (linked: number[], issue: TrackIssue | null): TrackAnalysis => ({
    rails,
    graph: { ports, partner: linked },
    openPorts: open(linked),
    complete: false,
    issue,
  });
  if (n === 0) return asIs(partner, null);

  // あそびで閉じる結合部を探す
  let issue: TrackIssue | null = null;
  const linked = [...partner];
  const closing: [number, number][] = [];
  for (let i = 0; i < ports.length; i++) {
    if (linked[i] !== -1) continue;
    const a = ports[i];
    let best = -1;
    let bestDist = LOOP_CLOSE_DISTANCE;
    let miss: TrackIssue | null = null;
    for (let j = i + 1; j < ports.length; j++) {
      if (linked[j] !== -1 || owner[j] === owner[i]) continue;
      const b = ports[j];
      const dist = Math.hypot(a.point[0] - b.point[0], a.point[2] - b.point[2]);
      if (dist >= LOOP_CLOSE_DISTANCE) continue;
      if (Math.abs(a.point[1] - b.point[1]) > LOOP_CLOSE_EPSILON) {
        miss ??= { reason: "height" };
        continue;
      }
      const headingDiff = wrapAngle(a.heading - b.heading - Math.PI);
      if (Math.abs(headingDiff) > LOOP_CLOSE_EPSILON) {
        miss ??= { reason: "heading", headingDiff };
        continue;
      }
      if (dist < bestDist) {
        best = j;
        bestDist = dist;
      }
    }
    if (best !== -1) {
      linked[i] = best;
      linked[best] = i;
      closing.push([i, best]);
    } else if (miss) {
      issue ??= miss;
    }
  }

  // 深さ優先でたどった木（ぴったりつながった結合部だけを使う）
  // 根は未接続の start 側の端を優先する（従来の配列順のデータは、先頭から順方向にたどる）
  const loose = ports.map((_, i) => i).filter((i) => partner[i] === -1);
  const rootPort = loose.find((i) => ports[i].side === "start") ?? loose[0] ?? 0;
  const root = owner[rootPort];
  const portsOf: number[][] = rails.map(() => []);
  ports.forEach((_, i) => {
    portsOf[owner[i]].push(i);
  });
  const entry = new Array<number>(n).fill(-1); // 木の辺で入ってくるポート（根は rootPort）
  const order: number[] = []; // 根以外のレール（たどった順）。δ の添字はこの順
  const edgeIndex = new Array<number>(n).fill(-1);
  const constraints: [number, number][] = [];
  entry[root] = rootPort;
  const visit = (r: number) => {
    for (const p of portsOf[r]) {
      const q = partner[p];
      if (q === -1 || (r !== root && p === entry[r])) continue;
      const c = owner[q];
      if (entry[c] === -1) {
        entry[c] = q;
        edgeIndex[c] = order.length;
        order.push(c);
        visit(c);
      } else if (p < q) {
        constraints.push([p, q]);
      }
    }
  };
  visit(root);
  // 1つにつながっていない（通常は起こらない）
  if (order.length < n - 1) return asIs(partner, issue);
  constraints.push(...closing);
  const complete = n >= 2 && linked.every((v) => v !== -1);
  const finish = (corrected: Rail[]): TrackAnalysis => {
    const result = complete ? corrected : rails;
    return {
      rails: result,
      graph: { ports: result.flatMap(railPorts), partner: linked },
      openPorts: open(linked),
      complete,
      issue,
    };
  };
  if (constraints.length === 0) return finish(rails);

  const parentRail = (c: number) => owner[partner[entry[c]]];
  const build = (deltas: number[]): Rail[] => {
    const moved = [...rails];
    const angle = new Array<number>(n).fill(0);
    order.forEach((c, k) => {
      const p = partner[entry[c]];
      angle[c] = angle[owner[p]] + deltas[k];
      const to = connectionPoint(moved[owner[p]], ports[p].side);
      moved[c] = transformRail(rails[c], ports[entry[c]].point, to, angle[c]);
    });
    return moved;
  };

  // 木に入らない結合部の、両側の端の位置のずれの最大値
  const gap = (moved: Rail[]) =>
    Math.max(
      ...constraints.map(([pa, pb]) => {
        const P = connectionPoint(moved[owner[pa]], ports[pa].side);
        const Q = connectionPoint(moved[owner[pb]], ports[pb].side);
        return Math.hypot(P[0] - Q[0], P[2] - Q[2]);
      }),
    );

  const K = order.length;
  let deltas = new Array<number>(K).fill(0);
  let moved = build(deltas);
  // 輪が複数あると収束が遅いことがあるので、ずれが十分小さくなるまで（最大 MAX_ITER 回）くり返す
  for (let iter = 0; iter < MAX_ITER && (iter === 0 || gap(moved) > 1e-12); iter++) {
    const joints = order.map((c) => connectionPoint(moved[c], ports[entry[c]].side));
    const rows: number[][] = [];
    const rhs: number[] = [];
    for (const [pa, pb] of constraints) {
      const P = connectionPoint(moved[owner[pa]], ports[pa].side);
      const Q = connectionPoint(moved[owner[pb]], ports[pb].side);
      // 行: [向き, ∂x/∂δ, ∂z/∂δ]（結合部まわりに回したときの端の動き。pb 側は符号を逆に）
      const h = new Array<number>(K).fill(0);
      const x = new Array<number>(K).fill(0);
      const z = new Array<number>(K).fill(0);
      const addPath = (from: number, pt: Vec3, sign: number) => {
        for (let r = from; r !== root; r = parentRail(r)) {
          const k = edgeIndex[r];
          const q = joints[k];
          h[k] += sign;
          x[k] += sign * (pt[2] - q[2]);
          z[k] -= sign * (pt[0] - q[0]);
        }
      };
      addPath(owner[pa], P, 1);
      addPath(owner[pb], Q, -1);
      // 線形化: A(δ' - δ) = r  →  Aδ' = r + Aδ（向きの拘束は線形なので右辺 0 のまま）
      const dot = (row: number[]) => row.reduce((acc, v, k) => acc + v * deltas[k], 0);
      rows.push(h, x, z);
      rhs.push(0, Q[0] - P[0] + dot(x), Q[2] - P[2] + dot(z));
    }
    const m = rows.map((a) => rows.map((b) => a.reduce((acc, v, k) => acc + v * b[k], 0)));
    const y = solveLinear(m, rhs);
    if (!y) return asIs(partner, { reason: "play" });
    deltas = deltas.map((_, k) => rows.reduce((acc, row, r) => acc + row[k] * y[r], 0));
    moved = build(deltas);
  }
  if (gap(moved) > 1e-6) return asIs(partner, { reason: "play" });
  if (deltas.some((d) => Math.abs(d) > JOINT_PLAY_MAX)) return asIs(partner, { reason: "play" });
  return finish(moved);
};

/**
 * 対称な半正定値行列 m の連立一次方程式を、対角成分の大きい順に消去して解く
 *
 * 短い輪（分岐レールに直接つないだUターンレールなど）では、結合部の数より拘束が多く m が特異になる。
 * 余った式は、ほかの式と矛盾しなければ無視し、矛盾すれば null を返す
 */
const solveLinear = (m: number[][], b: number[]): number[] | null => {
  const size = b.length;
  const a = m.map((row, i) => [...row, b[i]]);
  const rest = new Set(b.keys());
  const pivots: number[] = [];
  const eps = 1e-12 * Math.max(1, ...m.map((row, i) => row[i]));
  while (rest.size > 0) {
    const p = [...rest].reduce((best, i) => (a[i][i] > a[best][best] ? i : best));
    if (a[p][p] < eps) break;
    rest.delete(p);
    pivots.push(p);
    for (const r of rest) {
      const f = a[r][p] / a[p][p];
      for (let k = 0; k <= size; k++) a[r][k] -= f * a[p][k];
    }
  }
  if ([...rest].some((r) => Math.abs(a[r][size]) > 1e-6)) return null;
  const x = new Array<number>(size).fill(0);
  for (const p of pivots.reverse()) {
    let sum = a[p][size];
    for (let k = 0; k < size; k++) if (k !== p) sum -= a[p][k] * x[k];
    x[p] = sum / a[p][p];
  }
  return x;
};
