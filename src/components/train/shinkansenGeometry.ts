// 新幹線風の車体のジオメトリ（TRAIN_SCALE をかける前の、車両モデルの座標。+z が前）
// 全列車・全車両で共有するので、モジュールで一度だけ作る
import * as THREE from "three";

/** 断面: 中心 (0, cy)、半幅 a、半高 b の超楕円（n が大きいほど四角に近い） */
type Section = { z: number; a: number; cy: number; b: number; n: number };

const HALF = 0.4; // 車体の断面の半幅・半高（通勤電車の箱 0.8 × 0.8 と揃える）
const BODY_N = 4;
const RING = 32; // 断面1周の頂点数
const NOSE_STEPS = 24;

export const CAR_BACK = -1.1; // 車体の後ろ端（通勤電車の箱と同じ）
export const NOSE_START = 0.1; // 先頭車の鼻の付け根
// 鼻の先。連結間隔の計算に使う車両の長さ（CAR_LENGTH_WORLD = 2.3）の半分と揃える
const NOSE_TIP = 1.15;
const TIP_Y = -0.3; // 鼻の先の高さ（床に近い所で尖らせる）

const bodySection = (z: number): Section => ({
  z,
  a: HALF,
  cy: 0,
  b: HALF,
  n: BODY_N,
});

/** 鼻の断面。t = 0（付け根）で車体の断面と一致し、t = 1 で1点に尖る */
const noseSection = (t: number): Section => {
  // 屋根は付け根で水平につながり、運転台の膨らみから長くへこんだ斜面で先へ下りる
  const top = TIP_Y + (HALF - TIP_Y) * (1 - t) ** 1.8 * (1 + 1.8 * t);
  const bottom = -HALF + (TIP_Y + HALF) * t ** 3;
  return {
    z: NOSE_START + (NOSE_TIP - NOSE_START) * t,
    a: HALF * (1 - t ** 3),
    cy: (top + bottom) / 2,
    b: (top - bottom) / 2,
    n: BODY_N - 1.5 * t,
  };
};

/** 断面上の角度 theta（+x から反時計回り）の点。offset だけ外へずらす */
const sectionPoint = (
  sec: Section,
  theta: number,
  offset = 0,
): [number, number, number] => {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const e = 2 / sec.n;
  return [
    (sec.a + offset) * Math.sign(c) * Math.abs(c) ** e,
    sec.cy + (sec.b + offset) * Math.sign(s) * Math.abs(s) ** e,
    sec.z,
  ];
};

/**
 * 断面を z の順に並べてつないだ面。closed なら1周の筒、そうでなければ theta0〜theta1 の帯。
 * caps の端は平らな板でふさぐ（筒のときだけ）
 */
const loft = (
  sections: Section[],
  {
    theta0 = 0,
    theta1 = Math.PI * 2,
    closed = true,
    offset = 0,
    caps = [] as ("back" | "front")[],
  } = {},
) => {
  const cols = closed ? RING : RING / 4 + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const sec of sections) {
    for (let j = 0; j < cols; j++) {
      positions.push(
        ...sectionPoint(
          sec,
          theta0 + ((theta1 - theta0) * j) / (closed ? cols : cols - 1),
          offset,
        ),
      );
    }
  }
  const quads = closed ? cols : cols - 1;
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < quads; j++) {
      const a = i * cols + j;
      const b = i * cols + ((j + 1) % cols);
      const c = a + cols;
      const d = b + cols;
      // 外向きが表になる順
      indices.push(a, b, c, b, d, c);
    }
  }
  for (const cap of caps) {
    const sec = cap === "back" ? sections[0] : sections[sections.length - 1];
    const center = positions.length / 3;
    positions.push(0, sec.cy, sec.z);
    for (let j = 0; j < cols; j++)
      positions.push(...sectionPoint(sec, (Math.PI * 2 * j) / cols));
    for (let j = 0; j < cols; j++) {
      const p = center + 1 + j;
      const q = center + 1 + ((j + 1) % cols);
      if (cap === "back") indices.push(center, q, p);
      else indices.push(center, p, q);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const noseSections = (t0: number, t1: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) =>
    noseSection(t0 + ((t1 - t0) * i) / steps),
  );

/** 中間車の車体 */
export const MIDDLE_BODY = loft(
  [bodySection(CAR_BACK), bodySection(-CAR_BACK)],
  { caps: ["back", "front"] },
);

/** 先頭車の車体（+z に鼻） */
export const END_BODY = loft(
  [bodySection(CAR_BACK), ...noseSections(0, 1, NOSE_STEPS)],
  { caps: ["back"] },
);

/** 運転台の窓（鼻の上の面に少し浮かせて貼る） */
export const WINDSHIELD = loft(noseSections(0.06, 0.34, 8), {
  theta0: Math.PI * 0.28,
  theta1: Math.PI * 0.72,
  closed: false,
  offset: 0.008,
});

/** 前照灯の位置（鼻の先寄りの左右） */
export const HEADLIGHTS = [Math.PI * 0.12, Math.PI * 0.88].map((theta) =>
  sectionPoint(noseSection(0.72), theta),
);
