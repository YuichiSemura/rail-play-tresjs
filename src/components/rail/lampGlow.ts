import * as THREE from "three";

const SIZE = 32;

/** 灯りのまわりのにじみ（中心から外へ薄くなる円） */
export const LAMP_GLOW = (() => {
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2) / (SIZE / 2);
      data[(y * SIZE + x) * 4 + 3] = 255 * Math.max(0, 1 - r) ** 2;
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
})();
