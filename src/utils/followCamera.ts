// 車両注視カメラの計算（Vue にもストアにも依存しない）
import type { Vec3 } from "../types/common";
import { angleLerp } from "./math";

/** カメラが追う点と向き（yaw は、カメラから見て列車の進む向き） */
export type FollowPose = { target: Vec3; yaw: number };

/** target は、いつも lead + slip */
export type FollowState = FollowPose & {
  lead: Vec3;
  /** 先頭車両が飛んだ（向きを変えた・別の列車を選んだ）ときの、まだ追いついていない分 */
  slip: Vec3;
};

/** 注視を始めたときのカメラの位置（先頭車両から見て、右・上・前。顔が見えるように前から） */
const INITIAL_OFFSET = { right: 1.5, up: 1.3, front: 2.2 };

// 向きは少し遅れて追う。距離でも追うので、速い列車のカーブでも遅れすぎない
const TURN_DISTANCE = 1;
const TURN_TIME = 0.6;
const SLIP_TIME = 0.3;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const rotateY = ([x, y, z]: Vec3, angle: number): Vec3 => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos + z * sin, y, z * cos - x * sin];
};

/** 先頭車両の位置と向きから、次のフレームの追う点と向きを決める。cut は、先頭車両が前のフレームから続いていないとき true */
export const nextFollowState = (
  prev: FollowState | null,
  { lead, yaw, cut, dt }: { lead: Vec3; yaw: number; cut: boolean; dt: number },
): FollowState => {
  if (!prev) return { target: lead, yaw, lead, slip: [0, 0, 0] };
  const moved = cut ? 0 : Math.hypot(...sub(lead, prev.lead));
  const rest = Math.exp(-dt / SLIP_TIME);
  const [x, y, z] = cut ? sub(prev.target, lead) : prev.slip;
  const slip: Vec3 = [x * rest, y * rest, z * rest];
  return {
    target: add(lead, slip),
    yaw: angleLerp(prev.yaw, yaw, 1 - Math.exp(-dt / TURN_TIME - moved / TURN_DISTANCE)),
    lead,
    slip,
  };
};

export const initialFollowCamera = ({ target, yaw }: FollowPose): Vec3 =>
  add(target, rotateY([INITIAL_OFFSET.right, INITIAL_OFFSET.up, -INITIAL_OFFSET.front], yaw));

/** 列車から見たカメラの位置（ユーザーが動かした分も含む）を保ったまま、from から to へ移す */
export const moveFollowCamera = (camera: Vec3, from: FollowPose, to: FollowPose): Vec3 =>
  add(to.target, rotateY(sub(camera, from.target), to.yaw - from.yaw));
