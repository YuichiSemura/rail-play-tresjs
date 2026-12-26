// 数値ユーティリティ
import type { Vec3 } from "../types/common";

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export const wrapAngle = (rad: number) => {
  let x = rad;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

/** グリッド（1 単位）に合わせる */
export const snapToGrid = (position: number) => Math.round(position);

/** 同じ場所にもう置いてあるか */
export const hasObjectAt = (objects: { position: Vec3 }[], x: number, z: number) =>
  objects.some(({ position }) => Math.hypot(position[0] - x, position[2] - z) < 0.1);

export const angleLerp = (current: number, target: number, t: number) => {
  const delta = wrapAngle(target - current);
  return current + delta * t;
};
