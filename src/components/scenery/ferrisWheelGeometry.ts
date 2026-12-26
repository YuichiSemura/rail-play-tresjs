// 観覧車のジオメトリ（支柱の足元の中心が原点、+z が正面）。すべての観覧車で共有する
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../../types/common";

const RADIUS = 2.4;
/** 輪の中心の高さ。いちばん下のゴンドラが乗り場に触れない高さにする */
export const HUB_HEIGHT = 2.95;
export const GONDOLA_COUNT = 12;

/** 輪の、手前と奥の面の位置 */
const RIM_Z = 0.2;
/** 支柱の位置。輪とゴンドラの外側に立てる */
const LEG_Z = 0.42;
const LEG_SPREAD = 1.3;

const box = (size: Vec3, center: Vec3) => new THREE.BoxGeometry(...size).translate(...center);

/** 2点をつなぐ棒 */
const bar = (from: Vec3, to: Vec3, radius: number) => {
  const start = new THREE.Vector3(...from);
  const direction = new THREE.Vector3(...to).sub(start);
  const length = direction.length();
  return new THREE.CylinderGeometry(radius, radius, length, 6)
    .translate(0, length / 2, 0)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()))
    .translate(...from);
};

const spokeAngle = (i: number) => (i / GONDOLA_COUNT) * Math.PI * 2;

// ---- 回らない部分 ----

export const WHEEL_STAND = mergeGeometries([
  ...[-LEG_Z, LEG_Z].flatMap((z) => [-LEG_SPREAD, LEG_SPREAD].map((x) => bar([x, 0, z], [0, HUB_HEIGHT, z], 0.055))),
  new THREE.CylinderGeometry(0.07, 0.07, LEG_Z * 2 + 0.1, 12).rotateX(Math.PI / 2).translate(0, HUB_HEIGHT, 0),
]);

/** 乗り場の台 */
export const WHEEL_BASE = box([1.6, 0.08, 1], [0, 0.04, 0]);

/** 削除するときの当たり判定。後ろの線路も押せるよう、輪全体は覆わない */
export const WHEEL_HIT_AREA = mergeGeometries([
  new THREE.CylinderGeometry(0.9, 0.9, LEG_Z * 2, 16).rotateX(Math.PI / 2).translate(0, HUB_HEIGHT, 0),
  box([LEG_SPREAD * 2, 0.6, 1], [0, 0.3, 0]),
]);

// ---- 回る部分（輪の中心が原点） ----

/** 輪と、手前と奥の輪をつなぐ棒 */
export const WHEEL_RIM = mergeGeometries([
  ...[-RIM_Z, RIM_Z].map((z) => new THREE.TorusGeometry(RADIUS, 0.03, 6, 72).translate(0, 0, z)),
  ...Array.from({ length: GONDOLA_COUNT }, (_, i) => {
    const [x, y] = [Math.cos(spokeAngle(i)) * RADIUS, Math.sin(spokeAngle(i)) * RADIUS];
    return bar([x, y, -RIM_Z], [x, y, RIM_Z], 0.02);
  }),
]);

/** スポーク。1本おきの2組に分け、別の色で光らせる */
export const WHEEL_SPOKES = [0, 1].map((group) =>
  mergeGeometries(
    Array.from({ length: GONDOLA_COUNT / 2 }, (_, i) => spokeAngle(i * 2 + group)).flatMap((angle) =>
      [-RIM_Z, RIM_Z].map((z) => bar([0, 0, z], [Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS, z], 0.018)),
    ),
  ),
);

/** ゴンドラをつるす位置 */
export const GONDOLA_PIVOTS = Array.from(
  { length: GONDOLA_COUNT },
  (_, i): Vec3 => [Math.cos(spokeAngle(i)) * RADIUS, Math.sin(spokeAngle(i)) * RADIUS, 0],
);

// ---- ゴンドラ（つるす位置が原点） ----

/** 色のつく部分（屋根と腰から下） */
export const GONDOLA_BODY = mergeGeometries([
  new THREE.CylinderGeometry(0.06, 0.19, 0.08, 12).translate(0, -0.08, 0),
  new THREE.CylinderGeometry(0.17, 0.13, 0.12, 12).translate(0, -0.32, 0),
]);
/** 窓 */
export const GONDOLA_WINDOW = new THREE.CylinderGeometry(0.155, 0.155, 0.15, 12).translate(0, -0.19, 0);
