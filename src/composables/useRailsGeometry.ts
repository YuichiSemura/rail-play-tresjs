// レール生成/幾何ユーティリティ
import {
  CURVE_SEGMENT_ANGLE as CURVE_ANGLE,
  RAIL_CURVE_RADIUS,
  RAIL_STRAIGHT_FULL_LENGTH,
  RAIL_SLOPE_RUN,
  RAIL_SLOPE_RISE,
  RAIL_CURVE_SLOPE_RISE,
  RAIL_DOUBLE_TRACK_SPACING,
  RAIL_THICKNESS,
  RAIL_U_TURN_LENGTH,
  RAIL_U_TURN_WIDTH,
  MAX_RAIL_HEIGHT,
  MIN_PIER_HEIGHT,
  STATION_PLATFORM_OFFSET,
  STATION_PLATFORM_WIDTH,
  CROSSING_POLE_OFFSET,
} from "../constants/rail";
import { AREA_LIMIT } from "../constants/area";
import type { Rail, SCurveRail, SwitchRail, StraightRail, StationRail, CrossingRail, UTurnRail } from "../types/rail";
import type { Pose, Vec3, Euler } from "../types/common";

export type PortSide = "start" | "end" | "branch";

/** レールの出入口。heading はレールの外へ向かう向き。branch は分岐レールだけが持つ */
export type RailPort = { rail: Rail; side: PortSide; point: Vec3; heading: number };

/** 走行経路の1区間。reversed のときは end → start の向きに通る（分岐レールは通る側の直線・カーブに置き換えたもの） */
export type RouteStep = { rail: Rail; reversed: boolean };

/** レールのつながり。partner[i] はポート i の接続先ポートの添字（なければ -1） */
export type TrackGraph = { ports: RailPort[]; partner: number[] };

/** 端どうしが近くまで来ているのにつながらない理由 */
export type TrackIssue = { reason: "height" | "play" } | { reason: "heading"; headingDiff: number };

/** 線路の上の点。lateral 等は基準のレールから見た値（trackPointsBeside が返す） */
type TrackPoint = { along: number; lateral: number; angle: number; rail: Rail };

/**
 * 駅・踏切の、線路の両側の形（隣の線路の有無から毎回求める）。並びは [ローカル -Z 側, +Z 側]
 * - station: その側にホームを出すか
 * - crossing: その側の柱・遮断機を、標準の位置からどれだけ外へずらすか（null なら出さない）
 */
export type TracksideLayout =
  { type: "station"; platforms: [boolean, boolean] } | { type: "crossing"; shifts: [number | null, number | null] };

export type TrackAnalysis = {
  /** 描画・走行用のレール（並びは入力と同じ）。完成時は結合部のあそびで補正したもの、それ以外は入力そのもの */
  rails: Rail[];
  /** rails のポートとつながり（あそびで閉じる結合部も含む） */
  graph: TrackGraph;
  /** 入力のレールのうち、どこともつながっていないポート（次のレールを置ける場所） */
  openPorts: RailPort[];
  /** すべてのポートがつながり、あそびで閉じられた（= 行き止まりなく走れる） */
  complete: boolean;
  issue: TrackIssue | null;
};

/**
 * 線路配置・幾何計算のユーティリティ関数群
 *
 * 【前提知識】
 * - 座標系: X軸（東西）、Y軸（高さ）、Z軸（南北）
 * - Pose: { point: [x, y, z], theta: 回転角度 } - 線路配置の起点と向き
 * - theta: Y軸周りの回転（0 = Z軸負方向、π/2 = X軸正方向）
 * - 各レールは start/end の接続点を持ち、電車はこの間を移動する
 */
export function useRailsGeometry() {
  // S 字: 直線1本分進む間に複線の間隔だけずれる（逆向きの円弧2つ。前進 2r·sinα、横 2r(1 - cosα)）
  // 片方の円弧の角度 α ≈ 31°
  const S_CURVE_ANGLE = 2 * Math.atan(RAIL_DOUBLE_TRACK_SPACING / RAIL_STRAIGHT_FULL_LENGTH);
  const S_CURVE_RADIUS = RAIL_STRAIGHT_FULL_LENGTH / (2 * Math.sin(S_CURVE_ANGLE)); // ≈ 1.94

  // Uターンレール: 外へ開く円弧 → 奥を大きく回る円弧 → 戻る円弧、の3つがなめらかにつながるしずく形
  // 出入口の間隔と、外形の全長・幅（レールの太さを含む）から、円弧の半径と角度を決める
  const U_TURN_LOOP_RADIUS = (RAIL_U_TURN_WIDTH - RAIL_THICKNESS) / 2; // 奥の円弧の半径 ≈ 1.22
  const U_TURN_LOOP_CENTER = RAIL_U_TURN_LENGTH - RAIL_THICKNESS / 2 - U_TURN_LOOP_RADIUS; // 出入口から奥の円の中心まで ≈ 2.49
  // 2つの円が接する条件 (R + r)² = d² + (R + w/2)² を R について解く（R ≈ 2.56）
  const U_TURN_FLARE_RADIUS =
    (U_TURN_LOOP_CENTER ** 2 + (RAIL_DOUBLE_TRACK_SPACING / 2) ** 2 - U_TURN_LOOP_RADIUS ** 2) /
    (2 * U_TURN_LOOP_RADIUS - RAIL_DOUBLE_TRACK_SPACING);
  const U_TURN_FLARE_ANGLE = Math.asin(U_TURN_LOOP_CENTER / (U_TURN_FLARE_RADIUS + U_TURN_LOOP_RADIUS)); // ≈ 41°
  const U_TURN_ARC_LENGTH =
    2 * U_TURN_FLARE_RADIUS * U_TURN_FLARE_ANGLE + U_TURN_LOOP_RADIUS * (Math.PI + 2 * U_TURN_FLARE_ANGLE); // ≈ 9.26

  /** カーブの半径（複線外側曲線以外は RAIL_CURVE_RADIUS） */
  const curveRadius = (r: Rail): number => (r.type === "curve" && r.radius) || RAIL_CURVE_RADIUS;

  /**
   * レールセグメントの長さを計算
   *
   * @param r レールオブジェクト
   * @returns セグメントの長さ
   *
   * 【計算方法】
   * - 直線系（直線、スロープ、駅、踏切）: start-end間の直線距離
   * - 曲線系（カーブ、カーブスロープ）: 弧長 = 半径 × 角度
   * - S 字・Uターン: 円弧2つ分・3つ分の弧長
   */
  const segmentLength = (r: Rail): number =>
    r.type === "switch"
      ? segmentLength(switchPath(r, "end"))
      : r.type === "straight" || r.type === "slope" || r.type === "station" || r.type === "crossing"
        ? Math.hypot(r.connections.end[0] - r.connections.start[0], r.connections.end[2] - r.connections.start[2])
        : r.type === "s-curve"
          ? 2 * S_CURVE_RADIUS * S_CURVE_ANGLE
          : r.type === "u-turn"
            ? U_TURN_ARC_LENGTH
            : curveRadius(r) * CURVE_ANGLE;

  /**
   * 直線レールを生成
   *
   * @param pose 配置起点と向き
   * @param length レールの長さ（デフォルト: 定数値）
   * @returns 直線レールオブジェクト
   *
   * 【計算ロジック】
   * 1. 起点（pose.point）から指定された向き（pose.theta）に向かって直線を引く
   * 2. Math.cos(theta) でX方向、Math.sin(theta) でZ方向の成分を計算
   * 3. 中点を position として保存（3Dオブジェクトの配置座標）
   */
  const makeStraight = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail => {
    const start = pose.point;
    const dirx = Math.cos(pose.theta);
    const dirz = Math.sin(pose.theta);
    const end: Vec3 = [start[0] + dirx * length, start[1], start[2] - dirz * length];
    const mid: Vec3 = [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2];
    return {
      id: `straight-${Date.now()}-${Math.random()}`,
      type: "straight",
      position: mid,
      rotation: [0, pose.theta, 0],
      connections: { start, end },
    };
  };

  /**
   * スロープレールを生成
   *
   * @param pose 配置起点と向き
   * @param ascending 上り坂かどうか（false = 下り坂）
   * @returns スロープレールオブジェクト
   *
   * 【計算ロジック】
   * 1. 水平距離 RAIL_SLOPE_RUN で指定方向に進む
   * 2. 同時に垂直方向に RAIL_SLOPE_RISE 分だけ上昇/下降
   * 3. 実際の電車移動では、この高度変化はease-in-outカーブで滑らかに補間される
   *    （useTrainRunner の getPoseOnRail で実装）
   */
  const makeSlope = (pose: Pose, ascending = true): Rail => {
    const start = pose.point;
    const dirx = Math.cos(pose.theta);
    const dirz = Math.sin(pose.theta);
    const rise = ascending ? RAIL_SLOPE_RISE : -RAIL_SLOPE_RISE;
    const end: Vec3 = [start[0] + dirx * RAIL_SLOPE_RUN, start[1] + rise, start[2] - dirz * RAIL_SLOPE_RUN];
    const mid: Vec3 = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2];
    return {
      id: `slope-${Date.now()}-${Math.random()}`,
      type: "slope",
      position: mid,
      rotation: [0, pose.theta, 0],
      connections: { start, end },
    };
  };

  /**
   * スロープ配置の妥当性をチェック
   *
   * @param pose 配置起点と向き
   * @param ascending 上り坂かどうか
   * @returns 配置可能かどうか
   *
   * 【チェック項目】
   * 1. 地面レベル（Y=0）より下に潜らないか
   * 2. 最大高度制限を超えないか
   *
   * 【注意点】
   * - 浮動小数点演算の誤差を考慮してEPSILONを使用
   * - 下り坂の場合、終点が地下に潜る可能性がある
   */
  const canPlaceSlope = (pose: Pose, ascending = true): boolean => {
    const start = pose.point;
    const dirx = Math.cos(pose.theta);
    const dirz = Math.sin(pose.theta);
    const rise = ascending ? RAIL_SLOPE_RISE : -RAIL_SLOPE_RISE;
    const EPSILON = 1e-10; // 浮動小数点誤差対策
    const end: Vec3 = [start[0] + dirx * RAIL_SLOPE_RUN, start[1] + rise, start[2] + dirz * RAIL_SLOPE_RUN];

    // 地面レベル（Y=0）より下がるかチェック
    if (start[1] < -EPSILON || end[1] < -EPSILON) return false;

    // 最大高さ制限チェック
    if (start[1] > MAX_RAIL_HEIGHT || end[1] > MAX_RAIL_HEIGHT) return false;

    return true;
  };

  // 指定エリア内に点があるかチェックする関数
  const isWithinArea = (point: Vec3): boolean => {
    return Math.abs(point[0]) <= AREA_LIMIT && Math.abs(point[2]) <= AREA_LIMIT;
  };

  // レールが配置可能かチェックする関数
  const canPlaceRail = (rail: Rail): boolean => {
    // 分岐レールは3つ目の端もチェック
    if (rail.type === "switch") {
      const branch = rail.connections.branch;
      if (!isWithinArea(branch) || branch[1] > MAX_RAIL_HEIGHT || branch[1] < -1e-10) return false;
    }

    // Uターンレールは出入口から大きくふくらむので、途中の点もチェック
    if (rail.type === "u-turn") {
      for (let i = 1; i < 32; i++) {
        if (!isWithinArea(pathPose(rail, i / 32).point)) return false;
      }
    }

    // エリア内チェック
    const startInArea = isWithinArea(rail.connections.start);
    const endInArea = isWithinArea(rail.connections.end);
    const positionInArea = isWithinArea(rail.position);

    // 高さ制限チェック（最大高度）
    const startHeightOk = rail.connections.start[1] <= MAX_RAIL_HEIGHT;
    const endHeightOk = rail.connections.end[1] <= MAX_RAIL_HEIGHT;
    const positionHeightOk = rail.position[1] <= MAX_RAIL_HEIGHT;

    // 床の下チェック（最小高度）
    const EPSILON = 1e-10; // 浮動小数点誤差対策
    const startAboveGround = rail.connections.start[1] >= -EPSILON;
    const endAboveGround = rail.connections.end[1] >= -EPSILON;
    const positionAboveGround = rail.position[1] >= -EPSILON;

    return (
      startInArea &&
      endInArea &&
      positionInArea &&
      startHeightOk &&
      endHeightOk &&
      positionHeightOk &&
      startAboveGround &&
      endAboveGround &&
      positionAboveGround
    );
  };

  // 橋脚候補点の型定義
  interface PierCandidate {
    position: Vec3;
    railHeight: number;
    railId: string;
    rotation: number;
    connectionType: "start" | "end";
  }

  // 橋脚配置候補点を生成
  const generatePierCandidates = (rails: Rail[]): PierCandidate[] => {
    const candidates: PierCandidate[] = [];
    const SNAP_THRESHOLD = 0.1; // 重複除去用の閾値

    for (const rail of rails) {
      // 開始点の候補
      if (rail.connections.start[1] >= MIN_PIER_HEIGHT) {
        const startCandidate: PierCandidate = {
          position: [rail.connections.start[0], 0, rail.connections.start[2]],
          railHeight: rail.connections.start[1],
          railId: rail.id,
          rotation: getRailRotationAtConnection(rail, "start"),
          connectionType: "start",
        };

        // 重複チェック（同じ位置に複数の候補がある場合は統合）
        const existing = candidates.find(
          (c) =>
            Math.hypot(c.position[0] - startCandidate.position[0], c.position[2] - startCandidate.position[2]) <
            SNAP_THRESHOLD,
        );

        if (!existing) {
          candidates.push(startCandidate);
        } else if (existing.railHeight < startCandidate.railHeight) {
          // より高い線路の高さを採用
          existing.railHeight = startCandidate.railHeight;
          existing.rotation = startCandidate.rotation;
        }
      }

      // 終了点の候補
      if (rail.connections.end[1] >= MIN_PIER_HEIGHT) {
        const endCandidate: PierCandidate = {
          position: [rail.connections.end[0], 0, rail.connections.end[2]],
          railHeight: rail.connections.end[1],
          railId: rail.id,
          rotation: getRailRotationAtConnection(rail, "end"),
          connectionType: "end",
        };

        // 重複チェック
        const existing = candidates.find(
          (c) =>
            Math.hypot(c.position[0] - endCandidate.position[0], c.position[2] - endCandidate.position[2]) <
            SNAP_THRESHOLD,
        );

        if (!existing) {
          candidates.push(endCandidate);
        } else if (existing.railHeight < endCandidate.railHeight) {
          // より高い線路の高さを採用
          existing.railHeight = endCandidate.railHeight;
          existing.rotation = endCandidate.rotation;
        }
      }

      // 分岐レールの分岐先の候補（分岐レールは平坦なので、高さは他の端と同じ）
      if (rail.type === "switch" && rail.connections.branch[1] >= MIN_PIER_HEIGHT) {
        const branch = rail.connections.branch;
        const exists = candidates.some(
          (c) => Math.hypot(c.position[0] - branch[0], c.position[2] - branch[2]) < SNAP_THRESHOLD,
        );
        if (!exists) {
          candidates.push({
            position: [branch[0], 0, branch[2]],
            railHeight: branch[1],
            railId: rail.id,
            rotation: railPorts(rail)[2].heading + Math.PI / 2,
            connectionType: "end",
          });
        }
      }
    }

    return candidates;
  };

  // レールの接続点での回転角度を取得
  const getRailRotationAtConnection = (rail: Rail, connectionType: "start" | "end"): number => {
    // 線路の接線方向を取得
    let railDirection: number;
    if (rail.type === "switch") {
      // 外向きの向きに垂直（橋脚は前後対称なので向きの正逆は問わない）
      return railPorts(rail)[connectionType === "start" ? 0 : 1].heading + Math.PI / 2;
    }
    if (rail.type === "curve" || rail.type === "curve-slope") {
      // カーブの場合、接続点での接線方向を計算
      const baseRotation = rail.rotation[1];
      if (connectionType === "start") {
        railDirection = baseRotation;
      } else {
        // 終点の場合は、カーブの終端での方向
        const curveAngle = rail.direction === "right" ? -CURVE_ANGLE : CURVE_ANGLE;
        return baseRotation + curveAngle + Math.PI / 2;
      }
    } else {
      // 直線レール、スロープ、駅、踏切の場合
      return rail.rotation[1] + Math.PI / 2; // 橋脚は線路に垂直
    }
    // カーブ開始点の場合
    return railDirection + Math.PI / 2;
  };

  // スマートスナップ: 最も近い橋脚候補を検索
  const findNearestPierCandidate = (clickPos: Vec3, candidates: PierCandidate[]): PierCandidate | null => {
    const SNAP_THRESHOLD = 2.0; // スナップ範囲（2グリッド以内）
    let nearest: PierCandidate | null = null;
    let minDistance = Infinity;

    for (const candidate of candidates) {
      const distance = Math.hypot(clickPos[0] - candidate.position[0], clickPos[2] - candidate.position[2]);

      if (distance < minDistance && distance < SNAP_THRESHOLD) {
        minDistance = distance;
        nearest = candidate;
      }
    }

    return nearest;
  };

  // 橋脚が配置可能かチェックする関数（従来版・互換性維持）
  const canPlacePier = (
    position: Vec3,
    rails: Rail[],
  ): {
    canPlace: boolean;
    error?: string;
    rotation?: number;
    railHeight?: number;
    correctPosition?: Vec3;
  } => {
    const [x, , z] = position;

    // 最も近い接続点を探す
    let nearestConnection: Vec3 | null = null;
    let minDistance = Infinity;
    let nearestRail: Rail | null = null;

    for (const rail of rails) {
      const checkPoints = [rail.connections.start, rail.connections.end];

      for (const point of checkPoints) {
        const distance = Math.hypot(point[0] - x, point[2] - z);

        if (distance < minDistance) {
          minDistance = distance;
          nearestConnection = point;
          nearestRail = rail;
        }
      }
    }

    // 接続点に十分近いかチェック（グリッド許容範囲内）
    if (!nearestConnection || minDistance > 0.1) {
      return { canPlace: false, error: "橋脚は線路の接続点にのみ配置できます" };
    }

    const railHeight = nearestConnection[1];

    // 高さが1個分以上必要
    if (railHeight < MIN_PIER_HEIGHT) {
      return { canPlace: false, error: `橋脚の配置には線路の高さが${MIN_PIER_HEIGHT.toFixed(1)}以上必要です` };
    }

    // 橋脚の最大数制限（高さに応じて）
    const maxPierCount = Math.floor(railHeight / RAIL_SLOPE_RISE);
    if (maxPierCount > 6) {
      return { canPlace: false, error: "橋脚は6個分の高さまでしか配置できません" };
    }

    // 正しい橋脚の配置位置（線路の下の地面）
    const correctPosition: Vec3 = [nearestConnection[0], 0, nearestConnection[2]];

    // レールの向きを取得（橋脚は線路に垂直）
    let railDirection = 0;
    if (nearestRail) {
      // レールの種類に応じて方向を計算
      if (nearestRail.type === "curve") {
        // カーブの場合、接続点での接線方向を計算
        const isStart =
          Math.hypot(
            nearestConnection[0] - nearestRail.connections.start[0],
            nearestConnection[2] - nearestRail.connections.start[2],
          ) < 0.1;

        if (isStart) {
          railDirection = -nearestRail.rotation[1];
        } else {
          // 終点の場合は、カーブの終端での方向
          const baseRotation = nearestRail.rotation[1];
          const curveAngle = nearestRail.direction === "right" ? -CURVE_ANGLE : CURVE_ANGLE;
          railDirection = -(baseRotation + curveAngle);
        }
      } else {
        // 直線レール、スロープ、駅、踏切の場合
        railDirection = -nearestRail.rotation[1];
      }

      // 橋脚は線路に垂直なので90度回転
      railDirection += Math.PI / 2;
    }

    return {
      canPlace: true,
      rotation: railDirection,
      railHeight: railHeight,
      correctPosition: correctPosition,
    };
  };

  /**
   * 左カーブレールを生成
   *
   * @param pose 配置起点と向き
   * @param radius 半径（複線外側曲線は RAIL_DOUBLE_CURVE_RADIUS）
   * @returns 左カーブレールオブジェクト
   *
   * 【幾何学的計算】
   * 1. 現在位置から左側（theta + π/2 方向）に半径分離れた点を円の中心とする
   * 2. その中心から時計回りに CURVE_ANGLE（通常π/2 = 90度）分回転した点が終点
   * 3. position は円の中心座標（3Dオブジェクトの配置に使用）
   *
   * 【座標計算の詳細】
   * - 中心座標: 現在位置から垂直左方向（sin/cosの符号に注意）
   * - 終点: 中心から回転後の方向への半径分のベクトル
   */
  const makeLeftCurve = (pose: Pose, radius = RAIL_CURVE_RADIUS): Rail => {
    const r = radius;
    const cx = pose.point[0] - Math.sin(pose.theta) * r;
    const cz = pose.point[2] - Math.cos(pose.theta) * r;
    const position: Vec3 = [cx, pose.point[1], cz];
    const rotation: Euler = [0, pose.theta, 0];
    const end: Vec3 = [
      position[0] + Math.sin(pose.theta + CURVE_ANGLE) * r,
      position[1],
      position[2] + Math.cos(pose.theta + CURVE_ANGLE) * r,
    ];
    return {
      id: `curve-left-${Date.now()}-${Math.random()}`,
      type: "curve",
      position,
      rotation,
      connections: { start: pose.point, end },
      direction: "left",
      ...(radius !== RAIL_CURVE_RADIUS && { radius }),
    };
  };

  /**
   * 右カーブレールを生成
   *
   * @param pose 配置起点と向き
   * @param radius 半径（複線外側曲線は RAIL_DOUBLE_CURVE_RADIUS）
   * @returns 右カーブレールオブジェクト
   *
   * 【幾何学的計算】
   * 1. 現在位置から右側（theta - π/2 方向）に半径分離れた点を円の中心とする
   * 2. その中心から反時計回りに CURVE_ANGLE 分回転した点が終点
   * 3. 左カーブとは逆方向の計算（角度の符号が逆）
   *
   * 【左右の違い】
   * - 中心位置: 左は -sin(θ), 右は -sin(-θ) = sin(θ)
   * - 終点角度: 左は +CURVE_ANGLE, 右は -CURVE_ANGLE
   */
  const makeRightCurve = (pose: Pose, radius = RAIL_CURVE_RADIUS): Rail => {
    const r = radius;
    const cx = pose.point[0] - Math.sin(-pose.theta) * r;
    const cz = pose.point[2] + Math.cos(-pose.theta) * r;
    const position: Vec3 = [cx, pose.point[1], cz];
    const rotation: Euler = [0, pose.theta, 0];
    const end: Vec3 = [
      position[0] - Math.sin(pose.theta - CURVE_ANGLE) * r,
      position[1],
      position[2] - Math.cos(pose.theta - CURVE_ANGLE) * r,
    ];
    return {
      id: `curve-right-${Date.now()}-${Math.random()}`,
      type: "curve",
      position,
      rotation,
      connections: { start: pose.point, end },
      direction: "right",
      ...(radius !== RAIL_CURVE_RADIUS && { radius }),
    };
  };

  const makeLeftCurveSlope = (pose: Pose, ascending = true): Rail => {
    const r = RAIL_CURVE_RADIUS;
    const cx = pose.point[0] - Math.sin(pose.theta) * r;
    const cz = pose.point[2] - Math.cos(pose.theta) * r;
    const position: Vec3 = [cx, pose.point[1], cz];
    const rotation: Euler = [0, pose.theta, 0];
    const rise = ascending ? RAIL_CURVE_SLOPE_RISE : -RAIL_CURVE_SLOPE_RISE;
    const end: Vec3 = [
      position[0] + Math.sin(pose.theta + CURVE_ANGLE) * r,
      pose.point[1] + rise,
      position[2] + Math.cos(pose.theta + CURVE_ANGLE) * r,
    ];
    return {
      id: `curve-slope-left-${Date.now()}-${Math.random()}`,
      type: "curve-slope",
      position,
      rotation,
      connections: { start: pose.point, end },
      direction: "left",
    };
  };

  const makeRightCurveSlope = (pose: Pose, ascending = true): Rail => {
    const r = RAIL_CURVE_RADIUS;
    const cx = pose.point[0] - Math.sin(-pose.theta) * r;
    const cz = pose.point[2] + Math.cos(-pose.theta) * r;
    const position: Vec3 = [cx, pose.point[1], cz];
    const rotation: Euler = [0, pose.theta, 0];
    const rise = ascending ? RAIL_CURVE_SLOPE_RISE : -RAIL_CURVE_SLOPE_RISE;
    const end: Vec3 = [
      position[0] - Math.sin(pose.theta - CURVE_ANGLE) * r,
      pose.point[1] + rise,
      position[2] - Math.cos(pose.theta - CURVE_ANGLE) * r,
    ];
    return {
      id: `curve-slope-right-${Date.now()}-${Math.random()}`,
      type: "curve-slope",
      position,
      rotation,
      connections: { start: pose.point, end },
      direction: "right",
    };
  };

  /** 駅・踏切に変えられる（または、そこから直線に戻せる）レールか。どれも直線1本分の同じ形 */
  const isFullStraight = (r: Rail): r is StraightRail | StationRail | CrossingRail =>
    r.type === "station" ||
    r.type === "crossing" ||
    (r.type === "straight" && Math.abs(segmentLength(r) - RAIL_STRAIGHT_FULL_LENGTH) < 1e-3);

  const makeStation = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail => {
    const start = pose.point;
    const end: Vec3 = [start[0] + Math.cos(pose.theta) * length, start[1], start[2] - Math.sin(pose.theta) * length];
    const mid: Vec3 = [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2];
    return {
      id: `station-${Date.now()}-${Math.random()}`,
      type: "station",
      position: mid,
      rotation: [0, pose.theta, 0],
      connections: { start, end },
    };
  };

  const makeCrossing = (pose: Pose, length = RAIL_STRAIGHT_FULL_LENGTH): Rail => {
    const start = pose.point;
    const end: Vec3 = [start[0] + Math.cos(pose.theta) * length, start[1], start[2] - Math.sin(pose.theta) * length];
    const mid: Vec3 = [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2];
    return {
      id: `crossing-${Date.now()}-${Math.random()}`,
      type: "crossing",
      position: mid,
      rotation: [0, pose.theta, 0],
      connections: { start, end },
    };
  };

  /** S 字を生成（position は start と end の中点、rotation は start での向き） */
  const makeSCurve = (pose: Pose, direction: SCurveRail["direction"]): Rail => {
    const start = pose.point;
    const end = sCurvePose(pose, direction, 1).point;
    return {
      id: `s-curve-${direction}-${Date.now()}-${Math.random()}`,
      type: "s-curve",
      position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2],
      rotation: [0, pose.theta, 0],
      connections: { start, end },
      direction,
    };
  };

  /** pose から前へ f・direction の側へ l 進み、その側へ turn だけ向きを変えた点と向き */
  const offsetPose = (pose: Pose, direction: "left" | "right", f: number, l: number, turn: number): Pose => {
    const sgn = direction === "left" ? 1 : -1;
    const theta = pose.theta;
    const [sx, sy, sz] = pose.point;
    const x = sx + f * Math.cos(theta) - sgn * l * Math.sin(theta);
    const z = sz - f * Math.sin(theta) - sgn * l * Math.cos(theta);
    return { point: [x, sy, z], theta: theta + sgn * turn };
  };

  /**
   * S 字の上の点と向き
   *
   * @param pose S 字の start と、そこでの向き
   * @param t 0（start）〜 1（end）。2つの円弧は同じ半径なので、t は弧長に比例する
   */
  const sCurvePose = (pose: Pose, direction: SCurveRail["direction"], t: number): Pose => {
    const phi = 2 * S_CURVE_ANGLE * t;
    // 後半は終点から見て前半と点対称
    const back = phi > S_CURVE_ANGLE;
    const turn = back ? 2 * S_CURVE_ANGLE - phi : phi;
    // 円弧を turn だけ曲がった点の、前への進み f と横へのずれ l
    const f = S_CURVE_RADIUS * Math.sin(turn);
    const l = S_CURVE_RADIUS * (1 - Math.cos(turn));
    return back
      ? offsetPose(pose, direction, RAIL_STRAIGHT_FULL_LENGTH - f, RAIL_DOUBLE_TRACK_SPACING - l, turn)
      : offsetPose(pose, direction, f, l, turn);
  };

  /**
   * Uターンレールの上の点と向き
   *
   * @param pose start と、そこから入る向き
   * @param t 0（start）〜 1（end）。弧長に比例する
   */
  const uTurnPose = (pose: Pose, direction: UTurnRail["direction"], t: number): Pose => {
    const s = U_TURN_ARC_LENGTH * t;
    const flare = U_TURN_FLARE_RADIUS * U_TURN_FLARE_ANGLE;
    // 出入口の円弧: end とは反対の側へ開く。出ていく側は、入る側を鏡に映した形
    if (s < flare || s > U_TURN_ARC_LENGTH - flare) {
      const exiting = s >= flare;
      const phi = (exiting ? U_TURN_ARC_LENGTH - s : s) / U_TURN_FLARE_RADIUS;
      const f = U_TURN_FLARE_RADIUS * Math.sin(phi);
      const l = U_TURN_FLARE_RADIUS * (1 - Math.cos(phi));
      return exiting
        ? offsetPose(pose, direction, f, RAIL_DOUBLE_TRACK_SPACING + l, Math.PI + phi)
        : offsetPose(pose, direction, f, -l, -phi);
    }
    // 奥の大きな円弧: 向きが -U_TURN_FLARE_ANGLE から π + U_TURN_FLARE_ANGLE まで変わる
    const turn = (s - flare) / U_TURN_LOOP_RADIUS - U_TURN_FLARE_ANGLE;
    const f = U_TURN_LOOP_CENTER + U_TURN_LOOP_RADIUS * Math.sin(turn);
    const l = RAIL_DOUBLE_TRACK_SPACING / 2 - U_TURN_LOOP_RADIUS * Math.cos(turn);
    return offsetPose(pose, direction, f, l, turn);
  };

  /** S 字・Uターンレールの上の点と向き（t は弧長に比例する）。描画と走行の両方で使う */
  const pathPose = (rail: SCurveRail | UTurnRail, t: number): Pose => {
    const pose: Pose = { point: rail.connections.start, theta: rail.rotation[1] };
    return rail.type === "u-turn" ? uTurnPose(pose, rail.direction, t) : sCurvePose(pose, rail.direction, t);
  };

  /** レールの上の点と向き（t は 0 = start 〜 1 = end）。坂の高さは直線で近似する。分岐レールは switchPath で分けてから渡す */
  const railPose = (rail: Rail, t: number): Pose => {
    if (rail.type === "s-curve" || rail.type === "u-turn") return pathPose(rail, t);
    const { start, end } = rail.connections;
    const theta = rail.rotation[1];
    const y = start[1] + (end[1] - start[1]) * t;
    if (rail.type === "curve" || rail.type === "curve-slope") {
      const turn = CURVE_ANGLE * t;
      const r = curveRadius(rail);
      const pose = offsetPose(
        { point: start, theta },
        rail.direction,
        r * Math.sin(turn),
        r * (1 - Math.cos(turn)),
        turn,
      );
      return { point: [pose.point[0], y, pose.point[2]], theta: pose.theta };
    }
    return { point: [start[0] + (end[0] - start[0]) * t, y, start[2] + (end[2] - start[2]) * t], theta };
  };

  /** レールのローカル座標（along: 線路方向 = X、lateral: 横方向 = Z）での点の位置 */
  const toLocal = (rail: Rail, p: Vec3) => {
    const c = Math.cos(rail.rotation[1]);
    const s = Math.sin(rail.rotation[1]);
    const dx = p[0] - rail.position[0];
    const dz = p[2] - rail.position[2];
    return { along: dx * c - dz * s, lateral: dx * s + dz * c };
  };

  /** 2つのレールの向きのずれ（逆向きも平行とみなす。0 〜 π/2） */
  const angleBetween = (a: number, b: number) => Math.asin(Math.min(1, Math.abs(Math.sin(a - b))));

  /** 直線1本分のレールの真横（前後にはみ出さない範囲）を、ほぼ同じ高さで通る線路の点 */
  const trackPointsBeside = (rail: Rail, rails: Rail[]): TrackPoint[] => {
    const STEP = 0.05;
    const HEIGHT_CLEARANCE = 0.5; // 列車・看板の高さ。これより上下に離れていればぶつからない
    const points: TrackPoint[] = [];
    for (const other of rails) {
      if (other.id === rail.id) continue;
      const paths = other.type === "switch" ? [switchPath(other, "end"), switchPath(other, "branch")] : [other];
      for (const path of paths) {
        const n = Math.ceil(segmentLength(path) / STEP);
        for (let i = 0; i <= n; i++) {
          const { point, theta } = railPose(path, i / n);
          if (Math.abs(point[1] - rail.position[1]) >= HEIGHT_CLEARANCE) continue;
          const { along, lateral } = toLocal(rail, point);
          // 前後につながるレールの端を含めないよう、わずかに内側だけを見る
          if (Math.abs(along) > RAIL_STRAIGHT_FULL_LENGTH / 2 - 0.01) continue;
          points.push({ along, lateral, angle: angleBetween(theta, rail.rotation[1]), rail: other });
        }
      }
    }
    return points;
  };

  /** other が、rail と複線の間隔で平行に並ぶ直線か。前後のずれは maxAlong 未満まで認める */
  const isDoubleTrackPair = (rail: Rail, other: Rail, maxAlong: number): boolean => {
    if (other.id === rail.id || !isFullStraight(rail) || !isFullStraight(other)) return false;
    const { along, lateral } = toLocal(rail, other.position);
    return (
      Math.abs(other.position[1] - rail.position[1]) < 1e-2 &&
      angleBetween(other.rotation[1], rail.rotation[1]) < 0.1 && // 結合部のあそびによるずれを認める
      Math.abs(Math.abs(lateral) - RAIL_DOUBLE_TRACK_SPACING) < 0.1 &&
      Math.abs(along) < maxAlong
    );
  };

  /** 踏切に変える（戻す）とき一緒に変える、複線の間隔でぴったり並んだレール（rail 自身を含む。3本以上並んでいれば全部） */
  const crossingGroup = (rail: Rail, rails: Rail[]): Rail[] => {
    const group = [rail];
    for (const current of group) {
      for (const other of rails) {
        // 隣の駅は、勝手に踏切に変えない
        if (other.type === "station" || group.some((r) => r.id === other.id)) continue;
        if (isDoubleTrackPair(current, other, 0.1)) group.push(other);
      }
    }
    return group;
  };

  /**
   * 駅・踏切が隣の線路や列車とぶつからないよう、両側の形を決める
   *
   * - 駅: ホームの場所を線路が通る側には、ホームを出さない
   * - 踏切: 隣も踏切なら、その側の柱・遮断機は隣に任せて出さない（並んだ全体で1つの踏切に見える）。
   *   踏切でない線路が通っていれば、その外側までずらす
   */
  const tracksideLayout = (rail: StationRail | CrossingRail, rails: Rail[]): TracksideLayout => {
    const points = trackPointsBeside(rail, rails);
    const trackHalf = RAIL_THICKNESS / 2;
    const platformEdge = STATION_PLATFORM_OFFSET + STATION_PLATFORM_WIDTH / 2;

    if (rail.type === "station") {
      const hasPlatform = (side: number) =>
        !points.some((p) => p.lateral * side > 0 && p.lateral * side < platformEdge + trackHalf - 1e-3);
      return { type: "station", platforms: [hasPlatform(-1), hasPlatform(1)] };
    }

    const POLE_HALF = 0.11; // 柱の土台の半径
    // 前後にずれていても、遮断機どうしが重なる範囲なら1つの踏切にまとめる
    const pairs = rails.filter((r) => r.type === "crossing" && isDoubleTrackPair(rail, r, 1.25));
    const shift = (side: number): number | null => {
      if (pairs.some((r) => toLocal(rail, r.position).lateral * side > 0)) return null;
      let offset = CROSSING_POLE_OFFSET;
      // 横切る線路はどこまでずらしても避けられないので、平行に近いものだけを見る。内側から順に避けていく
      const beside = points
        .filter((p) => p.angle < Math.PI / 3 && p.lateral * side > 0)
        .sort((a, b) => a.lateral * side - b.lateral * side);
      for (const p of beside) {
        const lateral = p.lateral * side;
        if (Math.abs(lateral - offset) >= trackHalf + POLE_HALF) continue;
        // 隣が駅なら、その外側のホームも避ける
        const platform = p.rail.type === "station" ? platformEdge - trackHalf : 0;
        offset = lateral + platform + CROSSING_POLE_OFFSET;
      }
      return offset - CROSSING_POLE_OFFSET;
    };
    return { type: "crossing", shifts: [shift(-1), shift(1)] };
  };

  /**
   * Uターンレールを生成
   *
   * @param pose 配置起点（start）と、そこから入る向き
   * @param direction 入る向きから見て、もう片方の出入口（end）のある側
   */
  const makeUTurn = (pose: Pose, direction: UTurnRail["direction"]): Rail => {
    const start = pose.point;
    const end = uTurnPose(pose, direction, 1).point;
    return {
      id: `u-turn-${direction}-${Date.now()}-${Math.random()}`,
      type: "u-turn",
      position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2],
      rotation: [0, pose.theta, 0],
      connections: { start, end },
      direction,
    };
  };

  /** 分岐レールの start から end / branch への通り道を、直線・カーブ・S 字として作る */
  const makeSwitchPath = (pose: Pose, variant: SwitchRail["variant"], to: "end" | "branch"): Rail => {
    if (to === "end") return variant === "y" ? makeLeftCurve(pose) : makeStraight(pose);
    if (variant === "double-left") return makeSCurve(pose, "left");
    if (variant === "double-right") return makeSCurve(pose, "right");
    return variant === "left" ? makeLeftCurve(pose) : makeRightCurve(pose);
  };

  /**
   * 分岐レールを生成
   *
   * @param pose 配置起点と向き（起点は手前のレールの端、向きはその端から外へ向かう向き）
   * @param variant 分岐の形（y: 左右のカーブ、left / right: 直線と左 / 右カーブ、double-left / double-right: 直線と左 / 右へずれる S 字）
   * @param via 起点に置く端。start なら起点から分かれ、end / branch なら起点に向かって合流する
   */
  const makeSwitch = (pose: Pose, variant: SwitchRail["variant"], via: PortSide = "start"): Rail => {
    const start = pose.point;
    const end = makeSwitchPath(pose, variant, "end").connections.end;
    const branch = makeSwitchPath(pose, variant, "branch").connections.end;
    const rail: SwitchRail = {
      id: `switch-${variant}-${Date.now()}-${Math.random()}`,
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

  /**
   * 分岐レールのうち、start と to の間を通る部分を、直線・カーブ・S 字のレールとして返す（id は分岐レールと同じ）
   * 描画と走行は、この直線・カーブ・S 字をそのまま使う
   */
  const switchPath = (rail: SwitchRail, to: "end" | "branch"): Rail => {
    const pose: Pose = { point: rail.connections.start, theta: rail.rotation[1] };
    return { ...makeSwitchPath(pose, rail.variant, to), id: rail.id };
  };

  /**
   * レール終端でのPose（位置と向き）を計算
   *
   * @param rail レールオブジェクト
   * @returns 終端での位置と向き
   *
   * 【用途】
   * 次のレールを連続配置する際の起点として使用
   *
   * 【計算方法】
   * - 直線系・S 字: レールの回転角度をそのまま使用
   * - カーブ系: 終端での接線方向を計算
   *   - 右カーブ: 開始角度 - カーブ角度
   *   - 左カーブ: 開始角度 + カーブ角度
   *
   * 【注意】
   * rotation[1] は Three.js の Y軸回転で、数学的な角度と符号が逆のため -rail.rotation[1] を使用
   */
  const poseFromRailEnd = (rail: Rail): Pose => {
    const end = rail.connections.end;
    if (rail.type === "switch") return poseFromRailEnd(switchPath(rail, "end"));
    if (
      rail.type === "straight" ||
      rail.type === "slope" ||
      rail.type === "station" ||
      rail.type === "crossing" ||
      rail.type === "s-curve"
    ) {
      const theta = rail.rotation[1];
      return { point: end, theta };
    }
    if (rail.type === "u-turn") return { point: end, theta: rail.rotation[1] + Math.PI };
    // curve or curve-slope
    const base = rail.rotation[1];
    const theta = rail.direction === "right" ? base - CURVE_ANGLE : base + CURVE_ANGLE;
    return { point: end, theta };
  };

  /**
   * レールを剛体変換する（Y軸回転 + 平行移動）
   *
   * @param rail 元のレール
   * @param from 回転の中心（元の座標系）
   * @param to 回転後に from が移る先
   * @param angle Y軸回転量（rotation[1] と同じ向き）
   *
   * 【注意】
   * 走行では曲線が position/rotation、直線が connections を使うため、すべてを一貫して変換する
   */
  const transformRail = (rail: Rail, from: Vec3, to: Vec3, angle: number): Rail => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const apply = (p: Vec3): Vec3 => {
      const dx = p[0] - from[0];
      const dz = p[2] - from[2];
      return [to[0] + dx * c + dz * s, p[1] + to[1] - from[1], to[2] - dx * s + dz * c];
    };
    const moved = {
      ...rail,
      position: apply(rail.position),
      rotation: [rail.rotation[0], rail.rotation[1] + angle, rail.rotation[2]] as Euler,
      connections: { start: apply(rail.connections.start), end: apply(rail.connections.end) },
    };
    if (rail.type === "switch") {
      return { ...moved, connections: { ...moved.connections, branch: apply(rail.connections.branch) } } as Rail;
    }
    return moved as Rail;
  };

  // ループを閉じるときの許容値
  const LOOP_CLOSE_DISTANCE = 0.5; // あそびで閉じる端どうしの水平距離
  const LOOP_CLOSE_EPSILON = 1e-3; // 高さ・向きの一致判定
  const JOINT_PLAY_MAX = (3 * Math.PI) / 180; // 結合部1か所あたりのあそび（±3°）
  const MAX_ITER = 30; // あそびの計算のくり返し回数の上限
  // ポートどうしがつながっているとみなす水平距離（置いたレールの端は既存の端と完全に一致する）
  const JOINT_SNAP_DISTANCE = 1e-2;

  const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  /**
   * レールの出入口（start / end の2つ。分岐レールは branch を加えた3つ）
   * start の外向きは進行方向の逆、end / branch の外向きは終端での進行方向
   */
  const railPorts = (rail: Rail): RailPort[] => {
    const ports: RailPort[] = [
      { rail, side: "start", point: rail.connections.start, heading: rail.rotation[1] + Math.PI },
      { rail, side: "end", point: rail.connections.end, heading: poseFromRailEnd(rail).theta },
    ];
    if (rail.type === "switch") {
      const heading = poseFromRailEnd(switchPath(rail, "branch")).theta;
      ports.push({ rail, side: "branch", point: rail.connections.branch, heading });
    }
    return ports;
  };

  const connectionPoint = (rail: Rail, side: PortSide): Vec3 =>
    side === "branch" ? (rail as SwitchRail).connections.branch : rail.connections[side];

  /**
   * ポートどうしの接続を、近さと向きから求める（つながりは保存せず毎回判定する）
   *
   * @returns ports: 全レールのポート（レール順）、owner: ポートが属するレールの添字、partner: 接続先ポートの添字（なければ -1）
   *
   * 【判定】水平距離が JOINT_SNAP_DISTANCE 未満・高さが一致・外向きが逆向き
   * レール数は数百本程度なので総当たり（O(n²)）で求める
   */
  const matchPorts = (rails: Rail[]) => {
    const ports: RailPort[] = [];
    const owner: number[] = [];
    rails.forEach((rail, i) => {
      for (const port of railPorts(rail)) {
        ports.push(port);
        owner.push(i);
      }
    });
    const partner = new Array<number>(ports.length).fill(-1);
    for (let i = 0; i < ports.length; i++) {
      if (partner[i] !== -1) continue;
      const a = ports[i];
      let best = -1;
      let bestDist = JOINT_SNAP_DISTANCE;
      for (let j = i + 1; j < ports.length; j++) {
        if (partner[j] !== -1 || owner[j] === owner[i]) continue;
        const b = ports[j];
        const dist = Math.hypot(a.point[0] - b.point[0], a.point[2] - b.point[2]);
        if (dist >= bestDist) continue;
        if (Math.abs(a.point[1] - b.point[1]) > LOOP_CLOSE_EPSILON) continue;
        if (Math.abs(wrapAngle(a.heading - b.heading - Math.PI)) > LOOP_CLOSE_EPSILON) continue;
        best = j;
        bestDist = dist;
      }
      if (best !== -1) {
        partner[i] = best;
        partner[best] = i;
      }
    }
    return { ports, owner, partner };
  };

  /**
   * 線路全体のつながりを調べ、結合部の「あそび」で輪を閉じる
   *
   * @param rails 保存データのレール列（並び順は問わない）
   *
   * 【あそびで閉じる結合部】
   * - どこともつながっていない端どうしが近く（LOOP_CLOSE_DISTANCE 未満）、高さと向きが合っていれば、つながっているとみなす
   * - 近いのに高さ・向きが合わなければ issue（height / heading）にする
   *
   * 【補正の計算】
   * - レールを根から深さ優先でたどった木を作り、木の辺（結合部）ごとに微小回転 δ を与える（根のレールは固定）
   * - 木に入らない結合部（あそびで閉じる結合部と、輪をぴったり閉じている結合部）ごとに、
   *   向きがそろう・両側の端の位置（x, z）が一致する、の3本の拘束を立てる
   * - 線形化した拘束 Aδ = b の最小ノルム解 δ = Aᵀ(AAᵀ)⁻¹b を求め、非線形分は数回反復して消す
   * - すべての |δ| があそびの上限以内のときだけ閉じられたとみなす（超えたら issue: play）
   * - 輪が1つ（分岐なし）のときは、根から1周たどった列の各結合部に δ を与える計算になる
   */
  const analyzeTrack = (rails: Rail[]): TrackAnalysis => {
    const { ports, owner, partner } = matchPorts(rails);
    const n = rails.length;
    const open = (linked: number[]) => ports.filter((_, i) => linked[i] === -1);
    const asIs = (linked: number[], issue: TrackIssue | null): TrackAnalysis => ({
      rails,
      graph: { ports, partner: linked },
      openPorts: open(linked),
      complete: false,
      issue,
    });
    if (n === 0) return asIs(partner, null);

    // あそびで閉じる結合部を探す
    let issue: TrackIssue | null = null;
    const linked = [...partner];
    const closing: [number, number][] = [];
    for (let i = 0; i < ports.length; i++) {
      if (linked[i] !== -1) continue;
      const a = ports[i];
      let best = -1;
      let bestDist = LOOP_CLOSE_DISTANCE;
      let miss: TrackIssue | null = null;
      for (let j = i + 1; j < ports.length; j++) {
        if (linked[j] !== -1 || owner[j] === owner[i]) continue;
        const b = ports[j];
        const dist = Math.hypot(a.point[0] - b.point[0], a.point[2] - b.point[2]);
        if (dist >= LOOP_CLOSE_DISTANCE) continue;
        if (Math.abs(a.point[1] - b.point[1]) > LOOP_CLOSE_EPSILON) {
          miss ??= { reason: "height" };
          continue;
        }
        const headingDiff = wrapAngle(a.heading - b.heading - Math.PI);
        if (Math.abs(headingDiff) > LOOP_CLOSE_EPSILON) {
          miss ??= { reason: "heading", headingDiff };
          continue;
        }
        if (dist < bestDist) {
          best = j;
          bestDist = dist;
        }
      }
      if (best !== -1) {
        linked[i] = best;
        linked[best] = i;
        closing.push([i, best]);
      } else if (miss) {
        issue ??= miss;
      }
    }

    // 深さ優先でたどった木（ぴったりつながった結合部だけを使う）
    // 根は未接続の start 側の端を優先する（従来の配列順のデータは、先頭から順方向にたどる）
    const loose = ports.map((_, i) => i).filter((i) => partner[i] === -1);
    const rootPort = loose.find((i) => ports[i].side === "start") ?? loose[0] ?? 0;
    const root = owner[rootPort];
    const portsOf: number[][] = rails.map(() => []);
    ports.forEach((_, i) => {
      portsOf[owner[i]].push(i);
    });
    const entry = new Array<number>(n).fill(-1); // 木の辺で入ってくるポート（根は rootPort）
    const order: number[] = []; // 根以外のレール（たどった順）。δ の添字はこの順
    const edgeIndex = new Array<number>(n).fill(-1);
    const constraints: [number, number][] = [];
    entry[root] = rootPort;
    const visit = (r: number) => {
      for (const p of portsOf[r]) {
        const q = partner[p];
        if (q === -1 || (r !== root && p === entry[r])) continue;
        const c = owner[q];
        if (entry[c] === -1) {
          entry[c] = q;
          edgeIndex[c] = order.length;
          order.push(c);
          visit(c);
        } else if (p < q) {
          constraints.push([p, q]);
        }
      }
    };
    visit(root);
    // 1つにつながっていない（通常は起こらない）
    if (order.length < n - 1) return asIs(partner, issue);
    constraints.push(...closing);
    const complete = n >= 2 && linked.every((v) => v !== -1);
    const finish = (corrected: Rail[]): TrackAnalysis => {
      const result = complete ? corrected : rails;
      return {
        rails: result,
        graph: { ports: result.flatMap(railPorts), partner: linked },
        openPorts: open(linked),
        complete,
        issue,
      };
    };
    if (constraints.length === 0) return finish(rails);

    const parentRail = (c: number) => owner[partner[entry[c]]];
    const build = (deltas: number[]): Rail[] => {
      const moved = [...rails];
      const angle = new Array<number>(n).fill(0);
      order.forEach((c, k) => {
        const p = partner[entry[c]];
        angle[c] = angle[owner[p]] + deltas[k];
        const to = connectionPoint(moved[owner[p]], ports[p].side);
        moved[c] = transformRail(rails[c], ports[entry[c]].point, to, angle[c]);
      });
      return moved;
    };

    // 木に入らない結合部の、両側の端の位置のずれの最大値
    const gap = (moved: Rail[]) =>
      Math.max(
        ...constraints.map(([pa, pb]) => {
          const P = connectionPoint(moved[owner[pa]], ports[pa].side);
          const Q = connectionPoint(moved[owner[pb]], ports[pb].side);
          return Math.hypot(P[0] - Q[0], P[2] - Q[2]);
        }),
      );

    const K = order.length;
    let deltas = new Array<number>(K).fill(0);
    let moved = build(deltas);
    // 輪が複数あると収束が遅いことがあるので、ずれが十分小さくなるまで（最大 MAX_ITER 回）くり返す
    for (let iter = 0; iter < MAX_ITER && (iter === 0 || gap(moved) > 1e-12); iter++) {
      const joints = order.map((c) => connectionPoint(moved[c], ports[entry[c]].side));
      const rows: number[][] = [];
      const rhs: number[] = [];
      for (const [pa, pb] of constraints) {
        const P = connectionPoint(moved[owner[pa]], ports[pa].side);
        const Q = connectionPoint(moved[owner[pb]], ports[pb].side);
        // 行: [向き, ∂x/∂δ, ∂z/∂δ]（結合部まわりに回したときの端の動き。pb 側は符号を逆に）
        const h = new Array<number>(K).fill(0);
        const x = new Array<number>(K).fill(0);
        const z = new Array<number>(K).fill(0);
        const addPath = (from: number, pt: Vec3, sign: number) => {
          for (let r = from; r !== root; r = parentRail(r)) {
            const k = edgeIndex[r];
            const q = joints[k];
            h[k] += sign;
            x[k] += sign * (pt[2] - q[2]);
            z[k] -= sign * (pt[0] - q[0]);
          }
        };
        addPath(owner[pa], P, 1);
        addPath(owner[pb], Q, -1);
        // 線形化: A(δ' - δ) = r  →  Aδ' = r + Aδ（向きの拘束は線形なので右辺 0 のまま）
        const dot = (row: number[]) => row.reduce((acc, v, k) => acc + v * deltas[k], 0);
        rows.push(h, x, z);
        rhs.push(0, Q[0] - P[0] + dot(x), Q[2] - P[2] + dot(z));
      }
      const m = rows.map((a) => rows.map((b) => a.reduce((acc, v, k) => acc + v * b[k], 0)));
      const y = solveLinear(m, rhs);
      if (!y) return asIs(partner, { reason: "play" });
      deltas = deltas.map((_, k) => rows.reduce((acc, row, r) => acc + row[k] * y[r], 0));
      moved = build(deltas);
    }
    if (gap(moved) > 1e-6) return asIs(partner, { reason: "play" });
    if (deltas.some((d) => Math.abs(d) > JOINT_PLAY_MAX)) return asIs(partner, { reason: "play" });
    return finish(moved);
  };

  /**
   * 対称な半正定値行列 m の連立一次方程式を、対角成分の大きい順に消去して解く
   *
   * 短い輪（分岐レールに直接つないだUターンレールなど）では、結合部の数より拘束が多く m が特異になる。
   * 余った式は、ほかの式と矛盾しなければ無視し、矛盾すれば null を返す
   */
  const solveLinear = (m: number[][], b: number[]): number[] | null => {
    const size = b.length;
    const a = m.map((row, i) => [...row, b[i]]);
    const rest = new Set(b.keys());
    const pivots: number[] = [];
    const eps = 1e-12 * Math.max(1, ...m.map((row, i) => row[i]));
    while (rest.size > 0) {
      const p = [...rest].reduce((best, i) => (a[i][i] > a[best][best] ? i : best));
      if (a[p][p] < eps) break;
      rest.delete(p);
      pivots.push(p);
      for (const r of rest) {
        const f = a[r][p] / a[p][p];
        for (let k = 0; k <= size; k++) a[r][k] -= f * a[p][k];
      }
    }
    if ([...rest].some((r) => Math.abs(a[r][size]) > 1e-6)) return null;
    const x = new Array<number>(size).fill(0);
    for (const p of pivots.reverse()) {
      let sum = a[p][size];
      for (let k = 0; k < size; k++) if (k !== p) sum -= a[p][k] * x[k];
      x[p] = sum / a[p][p];
    }
    return x;
  };

  return {
    segmentLength,
    curveRadius,
    pathPose,
    makeStraight,
    makeSlope,
    makeLeftCurve,
    makeRightCurve,
    makeLeftCurveSlope,
    makeRightCurveSlope,
    makeStation,
    makeCrossing,
    isFullStraight,
    crossingGroup,
    tracksideLayout,
    makeSwitch,
    makeUTurn,
    switchPath,
    poseFromRailEnd,
    transformRail,
    railPorts,
    analyzeTrack,
    canPlaceSlope,
    canPlaceRail,
    isWithinArea,
    canPlacePier,
    generatePierCandidates,
    findNearestPierCandidate,
    getRailRotationAtConnection,
  } as const;
}
