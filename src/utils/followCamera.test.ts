import { describe, expect, it } from "vitest";
import type { Vec3 } from "../types/common";
import { type FollowState, initialFollowCamera, moveFollowCamera, nextFollowState } from "./followCamera";
import { wrapAngle } from "./math";

const DT = 1 / 60;
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const start = (lead: Vec3 = [0, 0, 0], yaw = 0) => nextFollowState(null, { lead, yaw, cut: false, dt: DT });
const expectClose = (a: Vec3, b: Vec3) => expect(distance(a, b)).toBeLessThan(0.01);

describe("車両注視カメラ", () => {
  it("先頭車両の斜め後ろの上から始まる", () => {
    // yaw = 0 の列車は -Z へ、yaw = 90° の列車は -X へ進む
    const north = initialFollowCamera(start());
    expect(north[1]).toBeGreaterThan(1);
    expect(north[2]).toBeGreaterThan(1);
    const west = initialFollowCamera(start([5, 0, 5], Math.PI / 2));
    expect(west[0] - 5).toBeGreaterThan(1);
  });

  it.each([0.5, 8])("速さ %f でカーブを走っても、動かした位置との距離を保ち、向きが遅れすぎない", (speed) => {
    const radius = 2;
    let state: FollowState = start([radius, 0, 0], 0);
    let camera: Vec3 = [-1, 2, 3]; // ユーザーが動かした位置
    const kept = distance(camera, state.target);
    for (let i = 1; i < 600; i++) {
      const angle = (i * DT * speed) / radius;
      const lead: Vec3 = [radius * Math.cos(angle), 0, -radius * Math.sin(angle)];
      const next = nextFollowState(state, { lead, yaw: angle, cut: false, dt: DT });
      camera = moveFollowCamera(camera, state, next);
      state = next;
      expect(state.target).toEqual(lead);
      expect(distance(camera, state.target)).toBeCloseTo(kept);
      expect(Math.abs(wrapAngle(angle - state.yaw))).toBeLessThan(Math.PI / 6);
    }
  });

  it("向きを変えたときは、飛ばずに新しい先頭車両の後ろへ回り込む", () => {
    let state = start();
    let camera = initialFollowCamera(state);
    const lead: Vec3 = [0, 0, 2];
    for (let i = 0; i < 300; i++) {
      const next = nextFollowState(state, { lead, yaw: Math.PI, cut: i === 0, dt: DT });
      const moved = moveFollowCamera(camera, state, next);
      expect(distance(camera, moved)).toBeLessThan(0.5);
      camera = moved;
      state = next;
    }
    expectClose(state.target, lead);
    expectClose(camera, initialFollowCamera(start(lead, Math.PI)));
  });
});
