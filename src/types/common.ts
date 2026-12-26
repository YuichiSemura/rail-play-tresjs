// 共通型

export type Vec3 = [number, number, number];

export type Euler = Vec3; // [x, y, z] in radians

export type GameMode = "build" | "run" | "customize";

export type Pose = {
  point: Vec3;
  theta: number; // yaw (radians)
};

export type CarPose = {
  position: Vec3;
  rotation: Euler;
};
