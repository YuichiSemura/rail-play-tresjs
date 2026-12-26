// ビルのジオメトリ（地面の中心が原点、+z が正面）。敷地は 0.9 × 0.9 に収める
// 色ごとに1つにまとめ、同じ種類・高さ・窓明かりのつき方のビルで共有する
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../../types/common";
import type { BuildingKind } from "../../types/gameObjects";

/**
 * 塗り分ける部分。body / sign はビルごとの色、ほかは固定
 * lit は夜に明かりがつく窓、glass はつかない窓。昼はどちらも同じ見た目
 */
export type BuildingPart = "body" | "plain" | "trim" | "glass" | "lit" | "sign" | "beacon";

type Parts = Record<BuildingPart, THREE.BufferGeometry[]>;

const FLOOR_HEIGHT = 0.3;
/** 窓を壁から浮かせる距離（重なるとちらつく） */
const WINDOW_OFFSET = 0.008;

/** 窓明かりのつき方の数 */
export const LIT_VARIANTS = 8;

const box = (size: Vec3, center: Vec3) => new THREE.BoxGeometry(...size).translate(...center);

/** 壁に貼る窓。side は 0: 正面 (+z) / 1: +x / 2: -z / 3: -x、wall は中心から壁までの距離 */
const pane = (side: number, u: number, y: number, w: number, h: number, wall: number) =>
  new THREE.PlaneGeometry(w, h).translate(u, y, wall + WINDOW_OFFSET).rotateY((side * Math.PI) / 2);

const SIDES = [0, 1, 2, 3];

/** 幅 width を count 等分した、それぞれの中心 */
const columns = (count: number, width: number) =>
  Array.from({ length: count }, (_, i) => ((i + 0.5) / count - 0.5) * width);

/** 屋上の赤い灯り（航空障害灯）と、その支柱 */
const addBeacon = (parts: Parts, x: number, y: number, z: number, pole: number) => {
  parts.trim.push(new THREE.CylinderGeometry(0.012, 0.018, pole, 6).translate(x, y + pole / 2, z));
  parts.beacon.push(new THREE.SphereGeometry(0.035, 10, 8).translate(x, y + pole, z));
};

type Builder = (
  parts: Parts,
  height: number,
  addWindow: (geometry: THREE.BufferGeometry, ratio: number) => void,
) => void;

/** オフィス: 各階の横一列の窓と、明るい1階のロビー */
const office: Builder = (parts, height, addWindow) => {
  const floors = Math.max(2, Math.round(height / FLOOR_HEIGHT));
  const h = height / floors;
  parts.body.push(box([0.86, height, 0.86], [0, height / 2, 0]));
  parts.trim.push(box([0.9, 0.08, 0.9], [0, height + 0.04, 0]), box([0.36, 0.14, 0.28], [-0.14, height + 0.15, -0.14]));
  parts.lit.push(pane(0, 0, h * 0.48, 0.5, h * 0.7, 0.43));
  for (let floor = 1; floor < floors; floor++) {
    for (const side of SIDES) {
      for (const u of columns(4, 0.76)) addWindow(pane(side, u, (floor + 0.5) * h, 0.17, h * 0.55, 0.43), 0.6);
    }
  }
  if (height >= 2.7) addBeacon(parts, 0.25, height + 0.08, 0.25, 0.22);
};

/** マンション: 正面にベランダ、裏に共用廊下の小さな窓 */
const apartment: Builder = (parts, height, addWindow) => {
  const floors = Math.max(2, Math.round(height / FLOOR_HEIGHT));
  const h = height / floors;
  parts.body.push(box([0.86, height, 0.66], [0, height / 2, -0.1]));
  parts.trim.push(
    box([0.9, 0.06, 0.7], [0, height + 0.03, -0.1]),
    new THREE.CylinderGeometry(0.1, 0.1, 0.16, 12).translate(0.22, height + 0.14, -0.2), // 貯水槽
  );
  parts.lit.push(pane(0, 0, h * 0.42, 0.2, h * 0.75, 0.23)); // 玄関
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * h;
    if (floor > 0) {
      parts.plain.push(box([0.86, 0.025, 0.18], [0, y, 0.32]), box([0.86, h * 0.32, 0.02], [0, y + h * 0.16, 0.4]));
      for (const u of columns(3, 0.84)) addWindow(pane(0, u, y + h * 0.5, 0.2, h * 0.75, 0.23), 0.6);
    }
    for (const u of columns(4, 0.8)) addWindow(pane(2, u, y + h * 0.55, 0.09, h * 0.4, 0.43), 0.4);
    // 側面の壁の中心は z = -0.1
    addWindow(pane(1, 0.1, y + h * 0.55, 0.14, h * 0.45, 0.43), 0.5);
    addWindow(pane(3, -0.1, y + h * 0.55, 0.14, h * 0.45, 0.43), 0.5);
  }
  // ベランダの両端の壁
  for (const x of [-0.42, 0.42]) parts.plain.push(box([0.02, height - h, 0.18], [x, (height + h) / 2, 0.32]));
};

/** 商店: 1階のショーウィンドウと日よけ、光る看板 */
const shop: Builder = (parts, height, addWindow) => {
  parts.plain.push(box([0.86, height, 0.76], [0, height / 2, -0.05]));
  parts.trim.push(box([0.9, 0.05, 0.8], [0, height + 0.025, -0.05]), box([0.86, 0.05, 0.02], [0, 0.025, 0.335]));
  for (const u of columns(3, 0.78)) parts.lit.push(pane(0, u, 0.19, 0.235, 0.25, 0.33));
  parts.body.push(new THREE.BoxGeometry(0.86, 0.02, 0.16).rotateX(0.45).translate(0, 0.36, 0.39));
  // 正面の看板と、横に突き出した看板
  parts.sign.push(box([0.72, 0.15, 0.04], [0, 0.5, 0.35]));
  if (height >= 1.2) parts.sign.push(box([0.04, 0.4, 0.11], [0.38, 0.85, 0.385]));
  for (let y = 0.74; y + 0.1 < height; y += FLOOR_HEIGHT) {
    for (const u of columns(3, 0.6)) addWindow(pane(0, u - 0.06, y, 0.14, 0.15, 0.33), 0.7);
  }
  for (let y = 0.22; y + 0.1 < height; y += FLOOR_HEIGHT) {
    for (const u of columns(2, 0.6)) {
      addWindow(pane(1, u + 0.05, y, 0.16, 0.14, 0.43), 0.5);
      addWindow(pane(3, u - 0.05, y, 0.16, 0.14, 0.43), 0.5);
      addWindow(pane(2, u, y, 0.16, 0.14, 0.43), 0.4);
    }
  }
};

/** タワー: 上へ行くほど細くなる3段。縦に並ぶ窓と、頂上の光る帯 */
const tower: Builder = (parts, height, addWindow) => {
  const tiers = [
    { from: 0, to: 0.55, width: 0.86, cols: 5 },
    { from: 0.55, to: 0.85, width: 0.68, cols: 4 },
    { from: 0.85, to: 1, width: 0.48, cols: 3 },
  ];
  for (const { from, to, width, cols } of tiers) {
    const bottom = from * height;
    const tall = (to - from) * height;
    const floors = Math.max(2, Math.round(tall / 0.24));
    const h = tall / floors;
    parts.body.push(box([width, tall, width], [0, bottom + tall / 2, 0]));
    parts.trim.push(box([width + 0.03, 0.04, width + 0.03], [0, bottom + tall, 0]));
    for (let floor = 0; floor < floors; floor++) {
      for (const side of SIDES) {
        for (const u of columns(cols, width * 0.9)) {
          addWindow(pane(side, u, bottom + (floor + 0.45) * h, 0.09, h * 0.68, width / 2), 0.62);
        }
      }
    }
  }
  parts.lit.push(box([0.36, 0.08, 0.36], [0, height + 0.06, 0]));
  parts.trim.push(box([0.4, 0.03, 0.4], [0, height + 0.115, 0]));
  addBeacon(parts, 0, height + 0.13, 0, 0.45);
};

const BUILDERS: Record<BuildingKind, Builder> = { office, apartment, shop, tower };

/** 同じ番号からは、いつも同じ並びになる乱数（0〜1） */
const seededRandom = (seed: number) => {
  let state = (seed + 1) * 48271;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
};

const cache = new Map<string, { part: BuildingPart; geometry: THREE.BufferGeometry }[]>();

/** ビルの部品。使い回すので、dispose しない */
export const buildingParts = (kind: BuildingKind, height: number, variant: number) => {
  const key = `${kind}-${height}-${variant}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const parts: Parts = { body: [], plain: [], trim: [], glass: [], lit: [], sign: [], beacon: [] };
  const random = seededRandom(variant);
  random(); // 最初の値は番号どうしで近い
  BUILDERS[kind](parts, height, (geometry, ratio) => parts[random() < ratio ? "lit" : "glass"].push(geometry));
  const merged = (Object.entries(parts) as [BuildingPart, THREE.BufferGeometry[]][])
    .filter(([, geometries]) => geometries.length > 0)
    .map(([part, geometries]) => ({ part, geometry: mergeGeometries(geometries) }));
  cache.set(key, merged);
  return merged;
};

/** 窓明かりのつき方を場所から決める（描き直しても変わらず、隣どうしは違うものになる） */
export const litVariant = ([x, , z]: Vec3) => {
  const n = Math.round(x) * 3 + Math.round(z) * 5;
  return ((n % LIT_VARIANTS) + LIT_VARIANTS) % LIT_VARIANTS;
};
