import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { RAIL_DOUBLE_CURVE_RADIUS, RAIL_HEIGHT, RAIL_THICKNESS } from "../../constants/rail";
import * as g from "../../geometry";
import type { Pose, Vec3 } from "../../types/common";
import type { Rail, SwitchRail } from "../../types/rail";
import { makeRailShape } from "./railShape";

const POSE: Pose = { point: [3, 1.4, -5], theta: 0.7 };

const worldVertices = (rail: Exclude<Rail, SwitchRail>): THREE.Vector3[] => {
  const { geometry, position, rotation } = makeRailShape(rail);
  const mesh = new THREE.Mesh(geometry);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.updateMatrixWorld(true);
  const points = geometry.getAttribute("position");
  return Array.from({ length: points.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld),
  );
};

const sCurve = g.switchPath(g.makeSwitch(POSE, "double-left") as SwitchRail, "branch");

describe("レールの形状", () => {
  it.each([
    ["直線", g.makeStraight(POSE)],
    ["½ 直線", g.makeStraight(POSE, 1)],
    ["駅", g.makeStation(POSE)],
    ["踏切", g.makeCrossing(POSE)],
    ["スロープ（上り）", g.makeSlope(POSE)],
    ["スロープ（下り）", g.makeSlope(POSE, false)],
    ["左カーブ", g.makeLeftCurve(POSE)],
    ["右カーブ", g.makeRightCurve(POSE)],
    ["複線外側曲線", g.makeRightCurve(POSE, RAIL_DOUBLE_CURVE_RADIUS)],
    ["左の曲線スロープ", g.makeLeftCurveSlope(POSE)],
    ["右の曲線スロープ", g.makeRightCurveSlope(POSE, false)],
    ["S 字", sCurve],
    ["Uターン", g.makeUTurn(POSE, "left")],
  ])("%s は、両端がレールの start と end に合い、その高さから上へレールの厚みだけある", (_, rail) => {
    const vertices = worldVertices(rail as Exclude<Rail, SwitchRail>);
    const { start, end } = rail.connections;
    const from =
      ([x, , z]: Vec3) =>
      (v: THREE.Vector3) =>
        Math.hypot(v.x - x, v.z - z);
    for (const point of [start, end]) {
      // 端の断面の角は、中心線からレール幅の半分だけ離れている
      const corners = vertices.filter((v) => Math.abs(from(point)(v) - RAIL_THICKNESS / 2) < 0.01);
      const heights = corners.map((v) => v.y);
      expect(Math.min(...heights)).toBeCloseTo(point[1], 2);
      expect(Math.max(...heights)).toBeCloseTo(point[1] + RAIL_HEIGHT, 2);
    }
  });
});
