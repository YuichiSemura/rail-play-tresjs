// 通勤電車の車体のジオメトリ（TRAIN_SCALE をかける前の、車両モデルの座標。+z が前）
// JR 大阪環状線の 323 系風: ステンレスの車体に、片側3扉、戸袋と前面の縁に路線の色
// 色ごとに1つにまとめ、全列車・全車両で共有する
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "../../types/common";

/** 塗り分ける部分。body / line / roof / face / window / light / sign は配色で変わり、glass / under は固定 */
export type CommuterPart = "body" | "line" | "roof" | "face" | "window" | "light" | "sign" | "glass" | "under";

const HALF = 0.4; // 車体の断面の半幅・半高（新幹線と揃える）
const BACK = -1.1; // 車体の端（新幹線と揃える）
const ROOF_BOTTOM = 0.28;

const box = (size: Vec3, center: Vec3) => new THREE.BoxGeometry(...size).translate(...center).toNonIndexed();

/** 断面 shape を z0〜z1 に押し出す */
const extrude = (shape: THREE.Shape, z0: number, z1: number) =>
  new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z0);

/** 車体の断面（両肩を丸める）。inset だけ内側へ縮め、下端は bottom にする */
const section = (bottom: number, inset = 0) => {
  const w = HALF - inset;
  const top = HALF - inset;
  const shape = new THREE.Shape();
  shape.moveTo(-w, bottom);
  shape.lineTo(w, bottom);
  shape.lineTo(w, ROOF_BOTTOM - inset);
  shape.quadraticCurveTo(w, top, w - 0.16, top);
  shape.lineTo(-w + 0.16, top);
  shape.quadraticCurveTo(-w, top, -w, ROOF_BOTTOM - inset);
  return shape;
};

const DOOR_ZS = [-0.72, 0, 0.72];
const WINDOW_ZS = [-0.36, 0.36];
const WINDOW_Y = 0.1;

/** 車体の幅いっぱいに通した箱で、左右の側面に同時に貼る。grow は側面からの出っ張り */
const onSides = (height: number, length: number, y: number, z: number, grow: number) =>
  box([(HALF + grow) * 2, height, length], [0, y, z]);

/** 側面・屋根・床下（両端の車両と中間車で共通） */
const common = (): Record<CommuterPart, THREE.BufferGeometry[]> => ({
  body: [
    box([HALF * 2, ROOF_BOTTOM + HALF, -BACK * 2], [0, (ROOF_BOTTOM - HALF) / 2, 0]),
    ...DOOR_ZS.map((z) => onSides(0.56, 0.24, -0.06, z, 0.02)),
  ],
  line: [
    // 戸袋と、窓の上の細い帯
    ...DOOR_ZS.map((z) => onSides(0.64, 0.4, -0.06, z, 0.01)),
    onSides(0.04, -BACK * 2, 0.26, 0, 0.012),
  ],
  roof: [
    extrude(section(ROOF_BOTTOM), BACK, -BACK),
    // 冷房装置。車体の高さを揃えたまま、屋根に少しだけ出す
    box([0.42, 0.05, 0.6], [0, HALF + 0.015, 0]),
  ],
  window: [
    ...WINDOW_ZS.map((z) => onSides(0.22, 0.26, WINDOW_Y, z, 0.012)),
    // 扉の窓（左右の扉で1枚ずつ）
    ...DOOR_ZS.flatMap((z) => [-0.055, 0.055].map((dz) => onSides(0.22, 0.07, WINDOW_Y, z + dz, 0.03))),
  ],
  under: [box([0.66, 0.16, 0.9], [0, -0.47, 0])],
  face: [],
  light: [],
  sign: [],
  glass: [],
});

/** 前面を足した、両端の車両の部品。前の端は CAR_LENGTH_WORLD の半分（1.15）に収める */
const withFace = () => {
  const parts = common();
  parts.line.push(extrude(section(-HALF), -BACK, 1.12));
  parts.body.push(box([0.68, 0.14, 0.03], [0, -0.3, 1.115]));
  parts.face.push(extrude(section(-0.22, 0.06), 1.12, 1.13));
  parts.glass.push(box([0.6, 0.24, 0.02], [0, 0.09, 1.13]));
  parts.light.push(...[-0.24, 0.24].map((x) => box([0.13, 0.055, 0.02], [x, -0.14, 1.135])));
  parts.sign.push(box([0.26, 0.045, 0.02], [0, 0.265, 1.13])); // 行先表示
  // 排障器
  parts.under.push(box([0.68, 0.18, 0.1], [0, -0.49, 1.05]));
  return parts;
};

const merge = (parts: Record<CommuterPart, THREE.BufferGeometry[]>) =>
  (Object.entries(parts) as [CommuterPart, THREE.BufferGeometry[]][])
    .filter(([, geometries]) => geometries.length > 0)
    .map(([part, geometries]) => ({ part, geometry: mergeGeometries(geometries) }));

/** 中間車 */
export const MIDDLE_PARTS = merge(common());
/** 両端の車両（+z に前面） */
export const END_PARTS = merge(withFace());
