// カーソルの位置と状態から、次に置くレールを決める（設置とプレビューの両方が使う）
import { CURVE_SEGMENT_ANGLE, RAIL_CURVE_SLOPE_RISE } from "../constants/rail";
import type { Pose, Vec3 } from "../types/common";
import type { RailTool } from "../types/gameObjects";
import type { Rail } from "../types/rail";
import { wrapAngle } from "../utils/math";
import { useRailsGeometry, type RailPort } from "./useRailsGeometry";

/** レールの置き方を決める状態（useGameStore のストアをそのまま渡せる） */
export interface RailPlacementState {
  rails: Rail[];
  openPorts: RailPort[];
  /** 最初の1本の向き */
  placementYaw: number;
  straightLength: number;
  curveRadius: number;
  switchFacing: "diverge" | "merge";
  cameraPosition: Vec3;
}

const {
  makeStraight,
  makeSlope,
  makeLeftCurve,
  makeRightCurve,
  makeLeftCurveSlope,
  makeRightCurveSlope,
  makeSwitch,
  makeUTurn,
  transformRail,
  railPorts,
  canPlaceSlope,
} = useRailsGeometry();

const SLOPE_HEIGHT_ERROR = "スロープが地面より下がるか、高さ制限を超えるため配置できません";

const snapToGrid = (position: number): number => Math.round(position);

/** 点が、pose から見て進行方向の左側にあるか（真正面・真後ろは左とみなす） */
const isOnLeft = (pose: Pose, x: number, z: number): boolean => {
  const dirX = Math.cos(pose.theta);
  const dirZ = -Math.sin(pose.theta);
  return dirX * (z - pose.point[2]) - dirZ * (x - pose.point[0]) <= 0;
};

/** カーソルに最も近い未接続の端 */
const nearestOpenPort = (openPorts: RailPort[], x: number, z: number): RailPort | null => {
  let nearest: RailPort | null = null;
  let minDistance = Number.POSITIVE_INFINITY;
  for (const port of openPorts) {
    const distance = Math.hypot(port.point[0] - x, port.point[2] - z);
    if (distance < minDistance) {
      minDistance = distance;
      nearest = port;
    }
  }
  return nearest;
};

/** 分岐レール・Uターンレール。左右と置き方の候補から、カーソル側にくるもの・ほかの端にもつながるものを選ぶ */
const createMultiTrackRail = (
  state: RailPlacementState,
  tool: "switch" | "switch-y" | "switch-double" | "u-turn",
  pose: Pose,
  x: number,
  z: number,
): Rail => {
  // 端以外のポート
  const freePorts = (r: Rail) =>
    railPorts(r).filter((p) => Math.hypot(p.point[0] - pose.point[0], p.point[2] - pose.point[2]) > 1e-6);
  // カーソルと同じ側に、端以外のポートの重心がくるか（カーブと同じく、左右はカーソル側）
  // 複線の間隔はグリッドより狭いので、カーソル位置はスナップしない
  const cursorLeft = isOnLeft(pose, x, z);
  const onCursorSide = (r: Rail) => {
    const free = freePorts(r);
    const cx = free.reduce((acc, p) => acc + p.point[0], 0) / free.length;
    const cz = free.reduce((acc, p) => acc + p.point[2], 0) / free.length;
    return isOnLeft(pose, cx, cz) === cursorLeft;
  };
  // ほかの空いている端にもぴったりつながるか（並んだ2本の両方につながる）
  const joinsOpenPort = (r: Rail) =>
    freePorts(r).some((p) =>
      state.openPorts.some(
        (o) =>
          Math.hypot(o.point[0] - p.point[0], o.point[2] - p.point[2]) < 1e-2 &&
          Math.abs(o.point[1] - p.point[1]) < 1e-3 &&
          Math.cos(o.heading - p.heading) + 1 < 1e-6,
      ),
    );
  // Uターン: 並んだ2本の端が空いていれば両方につなぎ、なければもう片方の出入口をカーソル側に置く
  if (tool === "u-turn") {
    const turns = (["left", "right"] as const).map((direction) => makeUTurn(pose, direction));
    const joining = turns.filter(joinsOpenPort);
    return joining.find(onCursorSide) ?? joining[0] ?? turns.find(onCursorSide) ?? turns[0];
  }
  // 置き方の候補（分かれる: start を端に置く / 合流する: end か branch を端に置く）
  const variants =
    tool === "switch"
      ? (["left", "right"] as const)
      : tool === "switch-double"
        ? (["double-left", "double-right"] as const)
        : (["y"] as const);
  const vias = tool === "switch-y" ? (["end", "branch"] as const) : (["end"] as const);
  const diverging = variants.map((variant) => makeSwitch(pose, variant));
  const merging = variants.flatMap((variant) => vias.map((via) => makeSwitch(pose, variant, via)));
  // 合流する候補のうち、並んだ2本を1本にまとめるもの
  const closing = merging.filter(joinsOpenPort);
  // 合流する: つながる候補を優先する / 分かれる: カーソルが並んだ2本の間にあれば、つながる候補で合流する
  if (state.switchFacing === "merge") {
    return closing.find(onCursorSide) ?? closing[0] ?? merging.find(onCursorSide) ?? merging[0];
  }
  return closing.find(onCursorSide) ?? diverging.find(onCursorSide) ?? diverging[0];
};

/**
 * カーソル (x, z) の位置で tool を使ったときに置くレール。置けなければ理由を返す（エリア内かどうかは調べない）
 * - 最初の1本: クリック位置のグリッドから、state.placementYaw に合わせた向きで置く
 * - 2本目以降: カーソルに最も近い未接続の端から外向きに延ばす
 */
export const createRail = (
  state: RailPlacementState,
  tool: RailTool,
  x: number,
  z: number,
): Rail | { error: string } => {
  const isFirst = state.rails.length === 0;
  const snappedX = snapToGrid(x);
  const snappedZ = snapToGrid(z);

  let pose: Pose = { point: [snappedX, 0, snappedZ], theta: 0 };
  if (!isFirst) {
    const port = nearestOpenPort(state.openPorts, x, z);
    if (!port) return { error: "線路をつなげられる端がありません" };
    pose = { point: port.point, theta: port.heading };
  }

  // 最初の直線・スロープは、向き0で作ってから中心のまわりに回す
  const turnFirst = (rail: Rail): Rail =>
    isFirst ? transformRail(rail, rail.position, rail.position, state.placementYaw) : rail;

  // カーブの左右: カーソルのある側。最初の1本は、曲がった先の向きが placementYaw に近い側
  const turnsLeft = (): boolean => {
    if (!isFirst) return isOnLeft(pose, snappedX, snappedZ);
    const diff = (yaw: number) => Math.abs(wrapAngle(state.placementYaw - yaw));
    return diff(pose.theta + CURVE_SEGMENT_ANGLE) <= diff(pose.theta - CURVE_SEGMENT_ANGLE);
  };

  switch (tool) {
    case "straight":
      return turnFirst(makeStraight(pose, state.straightLength));
    case "curve":
      return turnsLeft() ? makeLeftCurve(pose, state.curveRadius) : makeRightCurve(pose, state.curveRadius);
    case "slope": {
      // カーソルが、つなぐ端よりカメラから遠ければ上り、近ければ下り（最初の1本は上り）
      const [cameraX, , cameraZ] = state.cameraPosition;
      const ascending =
        isFirst ||
        Math.hypot(snappedX - cameraX, snappedZ - cameraZ) >
          Math.hypot(pose.point[0] - cameraX, pose.point[2] - cameraZ);
      if (!canPlaceSlope(pose, ascending)) return { error: SLOPE_HEIGHT_ERROR };
      return turnFirst(makeSlope(pose, ascending));
    }
    case "curve-slope-up":
    case "curve-slope-down": {
      const ascending = tool === "curve-slope-up";
      if (!canPlaceSlope(pose, ascending, RAIL_CURVE_SLOPE_RISE)) return { error: SLOPE_HEIGHT_ERROR };
      return turnsLeft() ? makeLeftCurveSlope(pose, ascending) : makeRightCurveSlope(pose, ascending);
    }
    default:
      return createMultiTrackRail(state, tool, isFirst ? { ...pose, theta: state.placementYaw } : pose, x, z);
  }
};
