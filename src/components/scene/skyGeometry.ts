// 昼と夜の空のジオメトリ（夕方は cientos の Sky）。カメラの動く範囲（原点から 100 未満）より十分に外側へ置く
import * as THREE from "three";
import type { Vec3 } from "../../types/common";

const DOME_RADIUS = 600;
const STAR_RADIUS = 560;
const STAR_COUNT = 900;

/** 初期の視点から見て、正面の奥の空に見える位置 */
export const MOON_POSITION: Vec3 = [-430, 70, -300];

/** 地平線から天頂と地面へ、色が変わる空。色は頂点に持たせる */
const dome = (colorCodes: { horizon: string; zenith: string; ground: string }) => {
  const horizon = new THREE.Color(colorCodes.horizon);
  const zenith = new THREE.Color(colorCodes.zenith);
  const ground = new THREE.Color(colorCodes.ground);
  const geometry = new THREE.SphereGeometry(DOME_RADIUS, 32, 64);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / DOME_RADIUS;
    const color = horizon.clone().lerp(y > 0 ? zenith : ground, Math.min(1, Math.abs(y) * (y > 0 ? 1.8 : 6)));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
};

export const DAY_DOME = dome({ horizon: "#cfeaf8", zenith: "#4a9fe0", ground: "#a9d3ea" });
export const NIGHT_DOME = dome({ horizon: "#2b3a6b", zenith: "#070b1f", ground: "#0c1226" });

/** 空の上半分に散らした星。明るさは1つずつ変える */
export const STARS = (() => {
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    const y = 0.03 + 0.97 * Math.random();
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    positions.push(r * Math.cos(angle) * STAR_RADIUS, y * STAR_RADIUS, r * Math.sin(angle) * STAR_RADIUS);
    const brightness = 0.15 + 0.85 * Math.random() ** 3;
    colors.push(brightness, brightness, brightness);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
})();
