// 分岐レールの生成
import { uid } from "../utils/id";
import type { Pose } from "../types/common";
import type { Rail, SwitchRail } from "../types/rail";
import { makeSwitchPath, transformRail } from "./makeRail";
import { railPorts, type PortSide, type RailPort } from "./trackGraph";

/**
 * 分岐レールを生成
 *
 * @param pose 配置起点と向き（起点は手前のレールの端、向きはその端から外へ向かう向き）
 * @param variant 分岐の形（y: 左右のカーブ、left / right: 直線と左 / 右カーブ、double-left / double-right: 直線と左 / 右へずれる S 字）
 * @param via 起点に置く端。start なら起点から分かれ、end / branch なら起点に向かって合流する
 */
export const makeSwitch = (pose: Pose, variant: SwitchRail["variant"], via: PortSide = "start"): Rail => {
  const start = pose.point;
  const end = makeSwitchPath(pose, variant, "end").connections.end;
  const branch = makeSwitchPath(pose, variant, "branch").connections.end;
  const rail: SwitchRail = {
    id: uid(`switch-${variant}`),
    type: "switch",
    variant,
    position: start,
    rotation: [0, pose.theta, 0],
    connections: { start, end, branch },
  };
  if (via === "start") return rail;
  // 指定の端が起点に来るよう回転・平行移動する（その端の外向き = 手前の端の外向きの逆）
  const port = railPorts(rail).find((p) => p.side === via) as RailPort;
  return transformRail(rail, port.point, pose.point, pose.theta + Math.PI - port.heading);
};
