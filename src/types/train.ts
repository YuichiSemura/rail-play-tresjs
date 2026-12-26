import type { CarPose, Vec3 } from "./common";
import type { TrainCustomization } from "./gameObjects";
import type { PortSide } from "../geometry";

/**
 * 列車の様子（画面の表示用。走行処理が書き込む）
 * stopped: 停止中 / running: 走行中 / stopping: 停止に向けて減速中 / reversing: 逆向きにするために減速中 /
 * station: 駅に停車中 / waiting: ほかの列車を待っている
 */
export type TrainStatus = "stopped" | "running" | "stopping" | "reversing" | "station" | "waiting";

/** 1編成の状態。毎フレーム変わる速度・線路上の位置は useTrainRunner が持つ */
export type Train = {
  id: string;
  /** 画面に出す番号（列車1、列車2 …） */
  number: number;
  customization: TrainCustomization;
  /** 車両数 */
  cars: number;
  /** 速度の倍率 */
  speed: number;
  /** 走らせるか（false にすると減速して止まる） */
  running: boolean;
  /** 逆向きにする操作を受け付けて、まだ止まっていない */
  reversing: boolean;
  status: TrainStatus;
};

/** 線路上の位置の保存用の形（Route の区間を、レールの id と通る側で表す） */
export type SavedRoute = {
  steps: { railId: string; entrySide: PortSide; exitSide: PortSide }[];
  index: number;
  dist: number;
};

/** 保存する列車。route は線路に置かれていなければ入らない */
export type SavedTrain = Pick<Train, "number" | "customization" | "cars" | "speed"> & { route?: SavedRoute };

/** 列車を線路に置く操作の途中（trainId が null なら新しい列車を足す） */
export type TrainPlacement = { trainId: string | null; customization: TrainCustomization; cars: number };

/** 置いた後の姿のプレビュー */
export type GhostTrain = { cars: CarPose[]; valid: boolean };

/** カーソルから画面の奥へ延びる直線（ワールド座標。direction は長さ1） */
export type PointerRay = { origin: Vec3; direction: Vec3 };

/** 運転モードで、3D シーンの上のポインタの動き */
export type ScenePointer = {
  type: "down" | "move" | "up" | "cancel";
  ray: PointerRay;
  x: number;
  y: number;
  touch: boolean;
  /** 左ボタンか、1本目の指 */
  primary: boolean;
};
