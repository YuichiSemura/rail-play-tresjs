// 新幹線風の車体のジオメトリ（TRAIN_SCALE をかける前の、車両モデルの座標。+z が前）
// 全列車・全車両で共有するので、モジュールで一度だけ作る
import * as THREE from "three";
import type { Vec3 } from "../../types/common";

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
const sectionPoint = (sec: Section, theta: number, offset = 0): Vec3 => {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const e = 2 / sec.n;
  return [
    (sec.a + offset) * Math.sign(c) * Math.abs(c) ** e,
    sec.cy + (sec.b + offset) * Math.sign(s) * Math.abs(s) ** e,
    sec.z,
  ];
};

/** 断面の下端を 0、上端を 1 とした高さ f にあたる、右側（+x）の角度 */
const thetaAt = (f: number) => (sec: Section) => {
  const v = 2 * f - 1;
  return Math.asin(Math.sign(v) * Math.abs(v) ** (sec.n / 2));
};

/** 断面を z の順に並べてつないだ、角度 from〜to の帯。caps の端は平らな板でふさぐ */
const loft = (
  sections: Section[],
  {
    from,
    to,
    cols = RING / 2 + 1,
    offset = 0,
    caps = [],
  }: {
    from: (sec: Section) => number;
    to: (sec: Section) => number;
    cols?: number;
    offset?: number;
    caps?: ("back" | "front")[];
  },
) => {
  const positions: number[] = [];
  const indices: number[] = [];
  const pushRow = (sec: Section) => {
    const theta0 = from(sec);
    const theta1 = to(sec);
    for (let j = 0; j < cols; j++) {
      positions.push(...sectionPoint(sec, theta0 + ((theta1 - theta0) * j) / (cols - 1), offset));
    }
  };
  for (const sec of sections) pushRow(sec);
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = b + cols;
      // 外向きが表になる順
      indices.push(a, b, c, b, d, c);
    }
  }
  for (const cap of caps) {
    const sec = cap === "back" ? sections[0] : sections[sections.length - 1];
    const center = positions.length / 3;
    // 扇の中心は、帯の両端を結んだ線の中点
    positions.push(0, sectionPoint(sec, from(sec))[1], sec.z);
    pushRow(sec);
    for (let j = 0; j < cols - 1; j++) {
      const p = center + 1 + j;
      const q = p + 1;
      if (cap === "back") indices.push(center, q, p);
      else indices.push(center, p, q);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

const noseSections = (t0: number, t1: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => noseSection(t0 + ((t1 - t0) * i) / steps));

// 塗り分けの境目の高さ（窓の下）。断面に対する割合なので、鼻では先端へ向かって下りていく
const LINE = 0.425;
const STRIPE_HALF = 0.065;

/** 塗り分けた車体: 上部（屋根〜窓まわり・鼻の上面）、下部、境目の帯 */
const livery = (sections: Section[], caps: ("back" | "front")[]) => {
  const line = thetaAt(LINE);
  const stripeLow = thetaAt(LINE - STRIPE_HALF);
  const stripeHigh = thetaAt(LINE + STRIPE_HALF);
  const stripe = { cols: 3, offset: 0.012 };
  return {
    upper: loft(sections, { from: line, to: (sec) => Math.PI - line(sec), caps }),
    lower: loft(sections, { from: (sec) => Math.PI - line(sec), to: (sec) => Math.PI * 2 + line(sec), caps }),
    stripes: [
      loft(sections, { ...stripe, from: stripeLow, to: stripeHigh }),
      loft(sections, {
        ...stripe,
        from: (sec) => Math.PI - stripeHigh(sec),
        to: (sec) => Math.PI - stripeLow(sec),
      }),
    ],
  };
};

/** 中間車の車体 */
export const MIDDLE_BODY = livery([bodySection(CAR_BACK), bodySection(-CAR_BACK)], ["back", "front"]);

/** 先頭車の車体（+z に鼻） */
export const END_BODY = livery([bodySection(CAR_BACK), ...noseSections(0, 1, NOSE_STEPS)], ["back"]);

/** 運転台の窓（鼻の上の面に少し浮かせて貼る） */
export const WINDSHIELD = loft(noseSections(0.06, 0.34, 8), {
  from: () => Math.PI * 0.28,
  to: () => Math.PI * 0.72,
  cols: 9,
  offset: 0.008,
});

const SKIRT_BOTTOM = -0.6; // 台車カバーの下端（車輪の下端 -0.7 より上で、レールに当たらない）
const SKIRT_BACK = CAR_BACK + 0.03; // 車体の端の板と同じ面に重なると、ちらつく
const SKIRT_FRONT = 0.8; // 鼻のどこまでカバーを付けるか（noseSection の t）

/** 台車カバーの断面。上の端は車体の中に隠れる */
const skirtSection = ({ z, a }: Section, bottom = SKIRT_BOTTOM): Section => {
  const top = -0.32;
  return { z, a: a * 0.96, cy: (top + bottom) / 2, b: (top - bottom) / 2, n: 8 };
};

const skirt = (sections: Section[]) =>
  loft(sections, { from: () => 0, to: () => Math.PI * 2, cols: RING + 1, caps: ["back", "front"] });

/** 台車カバー（車輪の上半分を隠す） */
export const MIDDLE_SKIRT = skirt([bodySection(SKIRT_BACK), bodySection(-SKIRT_BACK)].map((sec) => skirtSection(sec)));

/** 先頭車の台車カバー。鼻に沿って細くなり、前の端は少し持ち上がる */
export const END_SKIRT = skirt([
  skirtSection(bodySection(SKIRT_BACK)),
  ...Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    return skirtSection(noseSection(SKIRT_FRONT * u), SKIRT_BOTTOM + 0.12 * u ** 3);
  }),
]);

/** 前照灯: 鼻の左右の面に沿って、後ろへ切れ上がる細長い形。grow だけ外へ広げる */
const headlights = (grow: number, offset: number) => {
  const t0 = 0.54 - grow;
  const t1 = 0.78 + grow;
  const u = (sec: Section) => ((sec.z - NOSE_START) / (NOSE_TIP - NOSE_START) - t0) / (t1 - t0);
  const center = (sec: Section) => Math.PI * (0.2 - 0.09 * u(sec));
  const half = (sec: Section) => Math.PI * (0.042 + grow) * Math.sqrt(Math.max(0, Math.sin(Math.PI * u(sec))));
  const low = (sec: Section) => center(sec) - half(sec);
  const high = (sec: Section) => center(sec) + half(sec);
  const sections = noseSections(t0, t1, 16);
  return [
    loft(sections, { from: low, to: high, cols: 5, offset }),
    loft(sections, { from: (sec) => Math.PI - high(sec), to: (sec) => Math.PI - low(sec), cols: 5, offset }),
  ];
};

/** 前照灯と、そのまわりの黒い縁 */
export const HEADLIGHTS = headlights(0, 0.012);
export const HEADLIGHT_RIMS = headlights(0.02, 0.006);
