// 街灯のジオメトリ（柱の足元が原点、+z へ腕を伸ばす）。すべての街灯で共有する
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const HEIGHT = 0.95;
/** 柱から灯具までの長さ（足元の明かりの中心も、ここまでずれる） */
export const LAMP_ARM = 0.24;
const POOL_RADIUS = 1.1;

export const LAMP_POST = mergeGeometries([
  new THREE.CylinderGeometry(0.05, 0.06, 0.06, 10).translate(0, 0.03, 0),
  new THREE.CylinderGeometry(0.016, 0.026, HEIGHT, 8).translate(0, HEIGHT / 2, 0),
  new THREE.BoxGeometry(0.024, 0.024, LAMP_ARM).translate(0, HEIGHT, LAMP_ARM / 2),
  new THREE.BoxGeometry(0.09, 0.03, 0.17).translate(0, HEIGHT + 0.005, LAMP_ARM), // 灯具のかさ
]);

export const LAMP_BULB = new THREE.BoxGeometry(0.075, 0.03, 0.15).translate(0, HEIGHT - 0.025, LAMP_ARM);

/** 削除するときの当たり判定。柱から灯具までを覆う */
export const LAMP_HIT_AREA = new THREE.CylinderGeometry(0.28, 0.28, HEIGHT + 0.05, 10).translate(
  0,
  (HEIGHT + 0.05) / 2,
  LAMP_ARM / 3,
);

/** 床に落ちる明かり。外へ行くほど暗くする（加算で描くので、黒は透明になる） */
export const LIGHT_POOL = (() => {
  // グリッドの線より上に置く
  const geometry = new THREE.RingGeometry(0, POOL_RADIUS, 32, 8).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const brightness = (1 - Math.min(1, Math.hypot(position.getX(i), position.getZ(i)) / POOL_RADIUS)) ** 1.6;
    colors.push(brightness, brightness, brightness);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry.translate(0, 0.004, LAMP_ARM);
})();
