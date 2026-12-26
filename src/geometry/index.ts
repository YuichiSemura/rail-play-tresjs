/**
 * 線路の幾何計算（Vue にもストアにも依存しない、ふつうの関数）
 *
 * - 座標系: X軸（東西）、Y軸（高さ）、Z軸（南北）
 * - Pose: { point: [x, y, z], theta: 回転角度 }。線路配置の起点と向き
 * - theta: Y軸周りの回転（0 = X軸正方向、π/2 = Z軸負方向）
 */
export {
  makeStraight,
  makeStation,
  makeCrossing,
  makeSlope,
  makeLeftCurve,
  makeRightCurve,
  makeLeftCurveSlope,
  makeRightCurveSlope,
  makeUTurn,
  transformRail,
} from "./makeRail";
export { makeSwitch } from "./makeSwitch";
export {
  curveRadius,
  isFullStraight,
  pathPose,
  poseFromRailEnd,
  segmentLength,
  slopeRise,
  switchPath,
} from "./railPath";
export { analyzeTrack, railPorts } from "./trackGraph";
export type { PortSide, RailPort, RouteStep } from "./trackGraph";
export { crossingGroup, crossingUnits, stationPlatforms, tracksideLayout } from "./trackside";
export type { StationPlatform, TracksideLayout } from "./trackside";
export {
  conversionIds,
  layoutTrackside,
  nearestGroundRail,
  planClosing,
  planInsertion,
  staysConnectedWithout,
  withType,
} from "./trackEdit";
export { canPlaceRail, canPlaceSlope } from "./placement";
export { findNearestPierCandidate, generatePierCandidates } from "./piers";
