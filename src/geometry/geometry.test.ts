import { describe, expect, it } from "vitest";
import * as g from ".";
import { chain, repeat } from "../testing/helpers";
import {
  MAX_RAIL_HEIGHT,
  RAIL_CURVE_SLOPE_RISE,
  RAIL_DOUBLE_CURVE_RADIUS,
  RAIL_DOUBLE_TRACK_SPACING,
  RAIL_SLOPE_RISE,
  RAIL_STRAIGHT_FULL_LENGTH,
} from "../constants/rail";
import type { Pose, Vec3 } from "../types/common";
import type { CrossingRail, Rail, StationRail, SwitchRail } from "../types/rail";

const ORIGIN: Pose = { point: [0, 0, 0], theta: 0 };

const straight = (pose: Pose) => g.makeStraight(pose);
const left = (pose: Pose) => g.makeLeftCurve(pose);
const right = (pose: Pose) => g.makeRightCurve(pose);
const straightOf = (length: number) => (pose: Pose) => g.makeStraight(pose, length);

const oval = () => chain([straight, ...repeat(4, left), straight, ...repeat(4, left)]);
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const portOf = (rail: Rail, side: string) => {
  const port = g.railPorts(rail).find((p) => p.side === side);
  if (!port) throw new Error(`${side} がない`);
  return port;
};
const outward = (rail: Rail, side: string): Pose => {
  const port = portOf(rail, side);
  return { point: port.point, theta: port.heading };
};

/** 45° ごとの向きに、長さ lengths[k] の直線を入れた左回りの輪（0 なら入れない） */
const ring = (lengths: number[]) =>
  chain(lengths.flatMap((length) => [...(length > 0 ? [straightOf(length)] : []), left]));

describe("analyzeTrack: つながりと周回の完成", () => {
  it("線路がなければ未完成", () => {
    expect(g.analyzeTrack([])).toMatchObject({ complete: false, issue: null, openPorts: [] });
  });

  it("オーバルはぴったり閉じる", () => {
    const rails = oval();
    const result = g.analyzeTrack(rails);
    expect(result.complete).toBe(true);
    expect(result.openPorts).toHaveLength(0);
    expect(result.issue).toBeNull();
  });

  it("配列の順番や、レールの向きに左右されない", () => {
    const rails = oval();
    const shuffled = [3, 7, 0, 9, 5, 1, 8, 2, 6, 4].map((i) => rails[i]);
    expect(g.analyzeTrack(shuffled).complete).toBe(true);
    // 1本目の直線を、逆向き（end から start）に置き直す
    const reversed = g.makeStraight(outward(rails[1], "start"));
    expect(g.analyzeTrack(shuffled.map((r) => (r === rails[0] ? reversed : r))).complete).toBe(true);
  });

  it("1本欠けると未完成で、空いている端が2つになる", () => {
    const result = g.analyzeTrack(oval().slice(0, -1));
    expect(result.complete).toBe(false);
    expect(result.openPorts).toHaveLength(2);
  });

  it("Y字分岐どうしの待避線はぴったり閉じる", () => {
    const y = g.makeSwitch(ORIGIN, "y") as SwitchRail;
    const upper = chain([right, straight, right], outward(y, "end"));
    const lower = chain([left, straight, left], outward(y, "branch"));
    const merge = g.makeSwitch(g.poseFromRailEnd(upper[2]), "y", "branch");
    const passing = g.analyzeTrack([y, ...upper, ...lower, merge]);
    expect(passing.openPorts.map((p) => p.side)).toEqual(["start", "start"]);
  });
});

describe("analyzeTrack: 結合部のあそび", () => {
  // 45° の直線2本（2√2 ≈ 2.83）と、向かいの直線 3 の差 ≈ 0.17 だけずれる輪
  const loose = () => ring([4, 2, 0, 2, 4, 0, 3, 0]);

  it("わずかなずれを ±3° 以内の回転で吸収して閉じる", () => {
    const rails = loose();
    const before = structuredClone(rails);
    const gap = distance(portOf(rails[0], "start").point, g.poseFromRailEnd(rails[rails.length - 1]).point);
    expect(gap).toBeGreaterThan(0.1);

    const result = g.analyzeTrack(rails);
    expect(result.complete).toBe(true);
    expect(rails).toEqual(before); // 入力（保存データ）は変えない

    const { ports, partner } = result.graph;
    ports.forEach((port, i) => {
      const other = ports[partner[i]];
      expect(distance(port.point, other.point)).toBeLessThan(1e-5);
      const bend = Math.acos(Math.min(1, -Math.cos(port.heading - other.heading)));
      expect(bend).toBeLessThanOrEqual((3 * Math.PI) / 180 + 1e-6);
    });
  });

  it("補正後も、レールの長さは変わらない", () => {
    const rails = loose();
    const corrected = g.analyzeTrack(rails).rails;
    rails.forEach((rail, i) => {
      const chord = (r: Rail) => distance(r.connections.start, r.connections.end);
      expect(corrected[i].id).toBe(rail.id);
      expect(chord(corrected[i])).toBeCloseTo(chord(rail), 9);
    });
  });

  it("ずれが大きすぎれば閉じず、理由は play", () => {
    // 片開き分岐どうしの待避線は、本線より 0.343 短い
    const diverge = g.makeSwitch(ORIGIN, "left");
    const [main] = chain([straight], outward(diverge, "end"));
    const merge = g.makeSwitch(outward(main, "end"), "right", "end");
    const siding = [right(outward(diverge, "branch")), left(outward(merge, "branch"))];
    expect(distance(siding[0].connections.end, siding[1].connections.end)).toBeCloseTo(0.343, 3);

    const result = g.analyzeTrack([diverge, main, merge, ...siding]);
    expect(result.issue).toEqual({ reason: "play" });
    expect(result.openPorts).toHaveLength(4);
  });

  it("端が近くても高さが違えば、理由は height", () => {
    const rails = chain([straight, ...repeat(4, left), straight, ...repeat(3, left), (p) => g.makeLeftCurveSlope(p)]);
    const result = g.analyzeTrack(rails);
    expect(result.complete).toBe(false);
    expect(result.issue).toEqual({ reason: "height" });
  });

  it("端が近くても向きが違えば、理由は heading", () => {
    const a = g.makeStraight(ORIGIN);
    const b = g.makeStraight({ point: [2.1, 0, 0], theta: Math.PI / 4 });
    expect(g.analyzeTrack([a, b]).issue).toMatchObject({ reason: "heading" });
  });
});

describe("レールの生成", () => {
  it("カーブ8本で元の位置に戻る", () => {
    for (const make of [left, right]) {
      const last = chain(repeat(8, make))[7];
      expect(distance(last.connections.end, [0, 0, 0])).toBeLessThan(1e-9);
    }
  });

  it("スロープは上って下りると元の高さに戻る", () => {
    const [up, down] = chain([(p) => g.makeSlope(p, true), (p) => g.makeSlope(p, false)]);
    expect(up.connections.end[1]).toBeCloseTo(RAIL_SLOPE_RISE);
    expect(down.connections.end[1]).toBeCloseTo(0);
  });

  it.each(["y", "left", "right", "double-left", "double-right"] as const)(
    "分岐 %s は、選んだ端を起点に置ける",
    (variant) => {
      const pose: Pose = { point: [3, 0, -2], theta: Math.PI / 4 };
      for (const via of ["start", "end", "branch"] as const) {
        const port = portOf(g.makeSwitch(pose, variant, via), via);
        expect(distance(port.point, pose.point)).toBeLessThan(1e-9);
        // 起点の外向きと逆を向く
        expect(Math.cos(port.heading - pose.theta)).toBeCloseTo(-1);
      }
    },
  );

  it("単線・複線の分岐とUターンの間隔は、複線の間隔になる", () => {
    const { end, branch } = (g.makeSwitch(ORIGIN, "double-left") as SwitchRail).connections;
    expect(distance(end, branch)).toBeCloseTo(RAIL_DOUBLE_TRACK_SPACING);
    const turn = g.makeUTurn(ORIGIN, "right").connections;
    expect(distance(turn.start, turn.end)).toBeCloseTo(RAIL_DOUBLE_TRACK_SPACING);
  });

  it("複線外側曲線は、通常のカーブと間隔を保って曲がる", () => {
    const inner = g.makeLeftCurve(ORIGIN);
    const outer = g.makeLeftCurve({ point: [0, 0, RAIL_DOUBLE_TRACK_SPACING], theta: 0 }, RAIL_DOUBLE_CURVE_RADIUS);
    expect(distance(inner.connections.end, outer.connections.end)).toBeCloseTo(RAIL_DOUBLE_TRACK_SPACING);
  });
});

describe("左右・種類だけが違うレール", () => {
  const pose: Pose = { point: [3, 1.4, -2], theta: Math.PI / 4 };

  it("右カーブは、左カーブを進行方向の軸で鏡に映した形になる", () => {
    const l = g.makeLeftCurve(ORIGIN);
    const r = g.makeRightCurve(ORIGIN);
    expect(l).toMatchObject({ type: "curve", direction: "left" });
    expect(r).toMatchObject({ type: "curve", direction: "right" });
    expect(l.position[2]).toBeCloseTo(-2); // 左カーブの中心は進行方向（+X）の左（-Z）
    for (const point of ["start", "end"] as const) {
      const [x, y, z] = l.connections[point];
      expect(distance(r.connections[point], [x, y, -z])).toBeLessThan(1e-9);
    }
    expect(g.makeLeftCurve(ORIGIN)).not.toHaveProperty("radius");
    expect(g.makeRightCurve(ORIGIN, RAIL_DOUBLE_CURVE_RADIUS)).toHaveProperty("radius", RAIL_DOUBLE_CURVE_RADIUS);
  });

  it.each([
    ["left", g.makeLeftCurveSlope, g.makeLeftCurve],
    ["right", g.makeRightCurveSlope, g.makeRightCurve],
  ] as const)("曲線スロープ %s は、カーブの終端だけを上げ下げした形になる", (direction, makeSlope, makeCurve) => {
    const curve = makeCurve(pose);
    for (const ascending of [true, false]) {
      const slope = makeSlope(pose, ascending);
      const [x, y, z] = curve.connections.end;
      const rise = ascending ? RAIL_CURVE_SLOPE_RISE : -RAIL_CURVE_SLOPE_RISE;
      expect(slope).toMatchObject({ type: "curve-slope", direction, rotation: curve.rotation });
      expect(slope.position).toEqual(curve.position);
      expect(slope.connections).toEqual({ start: pose.point, end: [x, y + rise, z] });
    }
  });

  it("直線・駅・踏切は、種類のほかは同じ", () => {
    const { id: _, ...straightRail } = g.makeStraight(pose);
    for (const [type, make] of [
      ["station", g.makeStation],
      ["crossing", g.makeCrossing],
    ] as const) {
      const { id: _, ...rail } = make(pose);
      expect(rail).toEqual({ ...straightRail, type });
    }
  });
});

describe("配置できる範囲", () => {
  it("エリアの外には置けない", () => {
    expect(g.canPlaceRail(g.makeStraight({ point: [23, 0, 0], theta: 0 }))).toBe(true);
    expect(g.canPlaceRail(g.makeStraight({ point: [24, 0, 0], theta: 0 }))).toBe(false);
  });

  it("Uターンは、両端がエリア内でもふくらみがはみ出せば置けない", () => {
    const turn = g.makeUTurn({ point: [23, 0, 0], theta: 0 }, "left");
    expect(turn.connections.end[0]).toBeLessThan(25);
    expect(g.canPlaceRail(turn)).toBe(false);
  });

  it("坂は、地面より下と高さの上限より上には延ばせない", () => {
    expect(g.canPlaceSlope(ORIGIN, false)).toBe(false);
    expect(g.canPlaceSlope(ORIGIN, true)).toBe(true);
    expect(g.canPlaceSlope({ point: [0, MAX_RAIL_HEIGHT, 0], theta: 0 }, true)).toBe(false);
  });
});

describe("橋脚の候補", () => {
  it("高い所のつなぎ目ごとに1つ出し、地面の高さには出さない", () => {
    const rails = chain([(p) => g.makeSlope(p, true), straight, (p) => g.makeSlope(p, false)]);
    const candidates = g.generatePierCandidates(rails);
    expect(candidates.map((c) => c.position[0])).toEqual([4, 6]);
    for (const c of candidates) expect(c.railHeight).toBeCloseTo(RAIL_SLOPE_RISE);
  });

  it("同じ場所で上下に重なるつなぎ目は、高い方の高さと向きを使う", () => {
    const low = g.makeStraight({ point: [0, 1.4, 0], theta: 0 });
    const high = g.makeStraight({ point: [0, 2.8, 0], theta: Math.PI / 2 });
    // 終端が重なる場合（high と同じ場所で終わるレール）
    const highEnd = g.makeStraight({ point: [0, 2.8, 2], theta: Math.PI / 2 });
    for (const rails of [
      [low, high],
      [high, low],
      [low, highEnd],
      [highEnd, low],
    ]) {
      const at = g.generatePierCandidates(rails).filter((c) => Math.hypot(c.position[0], c.position[2]) < 1e-6);
      expect(at).toHaveLength(1);
      expect(at[0].railHeight).toBe(2.8);
      expect(at[0].rotation).toBeCloseTo(Math.PI);
    }
  });

  it("分岐の branch 側の端が低い線路の端と重なっても、高い方の高さと向きを使う", () => {
    const high = g.makeSwitch({ point: [0, 2.8, 0], theta: 0 }, "left") as SwitchRail;
    const [x, , z] = high.connections.branch;
    const low = g.makeStraight({ point: [x, 1.4, z], theta: 0 });
    for (const rails of [
      [low, high],
      [high, low],
    ]) {
      const at = g.generatePierCandidates(rails).filter((c) => Math.hypot(c.position[0] - x, c.position[2] - z) < 1e-6);
      expect(at).toHaveLength(1);
      expect(at[0].railHeight).toBe(2.8);
      expect(at[0].rotation).toBeCloseTo((Math.PI * 3) / 4);
    }
  });

  it("橋脚は、カーブと分岐のそれぞれの端で線路に垂直になる", () => {
    const pose: Pose = { point: [0, 1.4, 0], theta: 0 };
    const rotations = (rail: Rail) => g.generatePierCandidates([rail]).map((c) => c.rotation / (Math.PI / 4));
    const expected: [Rail, number[]][] = [
      [g.makeLeftCurve(pose), [2, 3]],
      [g.makeRightCurve(pose), [2, 1]],
      // 分岐は start（外向き π）・end・branch の順
      [g.makeSwitch(pose, "y"), [6, 3, 1]],
      [g.makeSwitch(pose, "left"), [6, 2, 3]],
    ];
    for (const [rail, values] of expected) {
      const actual = rotations(rail);
      expect(actual).toHaveLength(values.length);
      values.forEach((v, i) => {
        expect(actual[i]).toBeCloseTo(v);
      });
    }
  });
});

describe("駅・踏切と隣の線路", () => {
  const beside = (z: number): Pose => ({ point: [0, 0, z], theta: 0 });

  it("駅は、線路が通る側にだけホームを出さない", () => {
    const station = g.makeStation(ORIGIN) as StationRail;
    expect(g.tracksideLayout(station, [station])).toEqual({ type: "station", platforms: [true, true] });
    const next = g.makeStraight(beside(RAIL_DOUBLE_TRACK_SPACING));
    expect(g.tracksideLayout(station, [station, next])).toEqual({ type: "station", platforms: [true, false] });
  });

  it("並んだ踏切は、間の柱を出さない", () => {
    const a = g.makeCrossing(ORIGIN) as CrossingRail;
    const b = g.makeCrossing(beside(RAIL_DOUBLE_TRACK_SPACING)) as CrossingRail;
    expect(g.tracksideLayout(a, [a, b])).toEqual({ type: "crossing", shifts: [0, null] });
    expect(g.tracksideLayout(b, [a, b])).toEqual({ type: "crossing", shifts: [null, 0] });
  });

  it("踏切に変えるときは、ぴったり並んだ線路をまとめる（駅と、ずれた線路は除く）", () => {
    const s = RAIL_DOUBLE_TRACK_SPACING;
    const a = g.makeStraight(ORIGIN);
    const b = g.makeStraight(beside(s));
    const c = g.makeStraight(beside(2 * s));
    const station = g.makeStation(beside(-s));
    const shifted = g.makeStraight({ point: [RAIL_STRAIGHT_FULL_LENGTH / 2, 0, 3 * s], theta: 0 });
    const ids = g.crossingGroup(a, [a, b, c, station, shifted]).map((r) => r.id);
    expect(ids).toEqual([a.id, b.id, c.id]);
  });
});
