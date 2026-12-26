// レール1本の形状と置き場所（分岐レールは、switchPath で分けた2本をそれぞれ渡す）
import * as THREE from "three";
import {
  CURVE_SEGMENT_ANGLE,
  RAIL_CURVE_RADIUS,
  RAIL_HEIGHT,
  RAIL_SLOPE_RUN,
  RAIL_THICKNESS,
} from "../../constants/rail";
import { curveRadius, pathPose, segmentLength, slopeRise } from "../../geometry";
import type { Euler, Vec3 } from "../../types/common";
import type { CurveRail, CurveSlopeRail, Rail, SCurveRail, SlopeRail, SwitchRail, UTurnRail } from "../../types/rail";

/** geometry は、使い終わったら呼び出し側で dispose する（:geometry で渡したものを Tres は破棄しない） */
export type RailShape = { geometry: THREE.BufferGeometry; position: Vec3; rotation: Euler };

/** 上から見た輪郭（Shape の x, y = x, z）を、y = 0 から上へレールの高さだけ押し出す */
const extrudeOutline = (outline: THREE.Shape, curveSegments?: number): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(outline, { depth: RAIL_HEIGHT, bevelEnabled: false, curveSegments })
    .translate(0, 0, -RAIL_HEIGHT)
    .rotateX(Math.PI / 2);

const makeSlopeGeometry = (rail: SlopeRail): THREE.BufferGeometry => {
  const startY = rail.connections.start[1];

  // カスタムジオメトリを作成
  const segments = 32;
  const geometry = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];

  const width = RAIL_THICKNESS;
  const height = RAIL_HEIGHT;

  // 各セグメントの頂点を生成
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -RAIL_SLOPE_RUN / 2 + RAIL_SLOPE_RUN * t;

    const y = startY + slopeRise(rail, t) + RAIL_HEIGHT / 2;

    // レール断面の4つの頂点を追加
    vertices.push(
      x,
      y - height / 2,
      -width / 2, // 下左
      x,
      y - height / 2,
      width / 2, // 下右
      x,
      y + height / 2,
      width / 2, // 上右
      x,
      y + height / 2,
      -width / 2, // 上左
    );
  }

  // インデックスを生成（四角形を三角形2つで構成）
  for (let i = 0; i < segments; i++) {
    const base = i * 4;
    const nextBase = (i + 1) * 4;

    // 面を構成
    const faces = [
      [base, nextBase, nextBase + 1, base + 1], // 下面
      [base + 1, nextBase + 1, nextBase + 2, base + 2], // 右面
      [base + 2, nextBase + 2, nextBase + 3, base + 3], // 上面
      [base + 3, nextBase + 3, nextBase, base], // 左面
    ];

    faces.forEach((face) => {
      indices.push(face[0], face[1], face[2]);
      indices.push(face[0], face[2], face[3]);
    });
  }

  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const makeCurveGeometry = (rail: CurveRail): THREE.BufferGeometry => {
  const outerRadius = curveRadius(rail) + RAIL_THICKNESS / 2;
  const innerRadius = curveRadius(rail) - RAIL_THICKNESS / 2;
  const [a0, a1] = rail.direction === "left" ? [0, CURVE_SEGMENT_ANGLE] : [-CURVE_SEGMENT_ANGLE, 0];
  const shape = new THREE.Shape();
  shape.moveTo(outerRadius * Math.cos(a0), outerRadius * Math.sin(a0));
  shape.absarc(0, 0, outerRadius, a0, a1, false);
  shape.lineTo(innerRadius * Math.cos(a1), innerRadius * Math.sin(a1));
  shape.absarc(0, 0, innerRadius, a1, a0, true);
  shape.lineTo(outerRadius * Math.cos(a0), outerRadius * Math.sin(a0));
  // 押し出した形の端を、rail.rotation が 0 のときの start の位置に合わせる
  return extrudeOutline(shape, 32).rotateY(rail.direction === "left" ? -Math.PI / 4 : Math.PI / 4);
};

const makeCurveSlopeGeometry = (rail: CurveSlopeRail): THREE.BufferGeometry => {
  const isRight = rail.direction === "right";

  // 螺旋パスを作成（カーブ + 高さ変化）
  const segments = 64; // 滑らかな螺旋のために多めのセグメント
  const spiralPoints: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;

    const angle = CURVE_SEGMENT_ANGLE * t;

    // 螺旋上の位置を計算
    const radius = RAIL_CURVE_RADIUS;
    const z = Math.cos(angle) * radius;
    const x = Math.sin(angle) * radius * (isRight ? -1 : 1); // 右カーブはX座標を反転

    const y = slopeRise(rail, t);

    spiralPoints.push(new THREE.Vector3(x, y, z));
  }

  // 手動でジオメトリを構築して断面の回転を制御
  const geom = new THREE.BufferGeometry();
  const vertices: number[] = [];
  const indices: number[] = [];

  // 線路断面の頂点（長方形の4つの角）
  const sectionPoints = [
    new THREE.Vector2(-RAIL_THICKNESS / 2, -RAIL_HEIGHT / 2),
    new THREE.Vector2(RAIL_THICKNESS / 2, -RAIL_HEIGHT / 2),
    new THREE.Vector2(RAIL_THICKNESS / 2, RAIL_HEIGHT / 2),
    new THREE.Vector2(-RAIL_THICKNESS / 2, RAIL_HEIGHT / 2),
  ];

  // 各セグメントポイントで断面を作成
  for (let i = 0; i <= segments; i++) {
    const point = spiralPoints[i];

    // 接線ベクトルを計算
    let tangent: THREE.Vector3;
    if (i === 0) {
      tangent = spiralPoints[1].clone().sub(point).normalize();
    } else if (i === segments) {
      tangent = point
        .clone()
        .sub(spiralPoints[i - 1])
        .normalize();
    } else {
      tangent = spiralPoints[i + 1]
        .clone()
        .sub(spiralPoints[i - 1])
        .normalize();
    }

    // 水平な法線ベクトル（Y軸固定）
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const actualUp = new THREE.Vector3().crossVectors(right, tangent).normalize();

    // 断面の各頂点を計算
    for (const sectionPoint of sectionPoints) {
      const vertex = point
        .clone()
        .add(right.clone().multiplyScalar(sectionPoint.x))
        .add(actualUp.clone().multiplyScalar(sectionPoint.y));

      vertices.push(vertex.x, vertex.y, vertex.z);
    }
  }

  // インデックスを生成（4角形の面を2つの三角形で構成）
  for (let i = 0; i < segments; i++) {
    const current = i * 4;
    const next = (i + 1) * 4;

    for (let j = 0; j < 4; j++) {
      const nextJ = (j + 1) % 4;

      // 第一三角形
      indices.push(current + j, next + j, current + nextJ);
      // 第二三角形
      indices.push(current + nextJ, next + j, next + nextJ);
    }
  }

  geom.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
};

/** S 字・Uターン: 中心線の左右にレール幅の半分ずつ離した輪郭を押し出す（x, z はワールド座標） */
const makePathGeometry = (rail: SCurveRail | UTurnRail): THREE.BufferGeometry => {
  const segments = rail.type === "u-turn" ? 96 : 32;
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const { point, theta } = pathPose(rail, i / segments);
    // 左向きの単位ベクトルは (-sin θ, -cos θ)
    const lx = -Math.sin(theta) * (RAIL_THICKNESS / 2);
    const lz = -Math.cos(theta) * (RAIL_THICKNESS / 2);
    left.push(new THREE.Vector2(point[0] + lx, point[2] + lz));
    right.push(new THREE.Vector2(point[0] - lx, point[2] - lz));
  }
  return extrudeOutline(new THREE.Shape([...left, ...right.reverse()]));
};

export const makeRailShape = (rail: Exclude<Rail, SwitchRail>): RailShape => {
  const [x, y, z] = rail.position;
  const yaw = rail.rotation[1];
  switch (rail.type) {
    case "straight":
    case "station":
    case "crossing":
      return {
        geometry: new THREE.BoxGeometry(segmentLength(rail), RAIL_HEIGHT, RAIL_THICKNESS),
        position: [x, y + RAIL_HEIGHT / 2, z],
        rotation: rail.rotation,
      };
    case "slope":
      // 高さは形状に含まれる
      return { geometry: makeSlopeGeometry(rail), position: [x, 0, z], rotation: [0, yaw, 0] };
    case "curve":
      return { geometry: makeCurveGeometry(rail), position: rail.position, rotation: [0, yaw, 0] };
    case "curve-slope":
      return {
        geometry: makeCurveSlopeGeometry(rail),
        position: [x, y + RAIL_HEIGHT / 2, z],
        rotation: [0, rail.direction === "right" ? Math.PI + yaw : yaw, 0],
      };
    case "s-curve":
    case "u-turn":
      return { geometry: makePathGeometry(rail), position: [0, rail.connections.start[1], 0], rotation: [0, 0, 0] };
  }
};
