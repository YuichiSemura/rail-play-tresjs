import { ref, watch } from "vue";
import { useGameStore } from "../stores/game";
import { angleLerp, lerp, lerp3 } from "../utils/math";
import { type FollowState, nextFollowState } from "../utils/followCamera";
import type { TrainPosePayload } from "./useTrainRunner";
import type { Vec3 } from "../types/common";

/**
 * カメラ制御composable
 * ストアのカメラ状態を読み書きし、補間・先読みロジックを管理する
 */
export function useCameraController() {
  const store = useGameStore();

  // 内部状態（ストアに含めない）
  const frontLookPitch = ref(0);
  const frontLookYaw = ref(0);

  // Constants
  const FRONT_HEIGHT = 0.15;
  const CAM_POS_LERP = 0.18;
  const CAM_ROT_LERP = 0.12;
  const MAX_LOOK = Math.PI / 4;
  const LOOK_SENSITIVITY_X = 0.002;
  const LOOK_SENSITIVITY_Y = 0.002;

  // Helper functions
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

  // Public: front-look controls
  const updateFrontLook = (dx: number, dy: number) => {
    frontLookYaw.value = clamp(frontLookYaw.value + dx * LOOK_SENSITIVITY_X, -MAX_LOOK, MAX_LOOK);
    frontLookPitch.value = clamp(frontLookPitch.value + dy * LOOK_SENSITIVITY_Y, -MAX_LOOK, MAX_LOOK);
  };

  // 距離ベース先読み方式: 現在位置から一定距離先の接線方向をサンプリングしてカメラ方向に利用

  //　フロントカメラとフォローカメラの処理
  let smoothedYaw: number | null = null;
  let followState: FollowState | null = null;
  const handleTrainPose = (payload: TrainPosePayload) => {
    // フォローモード: 先頭車両を追う。カメラ自体は、ユーザーの操作と合わせて RailPlayScene が動かす
    if (store.cameraMode === "follow") {
      const { leadCarPosition: lead, rotation, cut, dt } = payload;
      followState = nextFollowState(followState, { lead, yaw: rotation[1], cut, dt });
      store.followPose = followState;
      return;
    }

    if (store.cameraMode !== "front") return;

    if (!payload.frontCameraPosition) return;

    const [px, py, pz] = payload.frontCameraPosition;
    const [pitch, yaw] = payload.rotation;

    // 線路上の点の少し上にカメラを置く
    const targetPos: Vec3 = [px, py + FRONT_HEIGHT, pz];

    // 距離ベース先読み方式
    const LOOK_AHEAD_BLEND = 0.8;
    const BLENDED_YAW_SMOOTH = 0.12;

    let blendedYaw = yaw;
    if (payload.lookAheadYaw !== undefined) {
      blendedYaw = angleLerp(yaw, payload.lookAheadYaw, LOOK_AHEAD_BLEND);
    }

    // スムージング（急激な方向変化を抑制）
    smoothedYaw =
      smoothedYaw === null || payload.cut ? blendedYaw : angleLerp(smoothedYaw, blendedYaw, BLENDED_YAW_SMOOTH);

    const targetYaw = smoothedYaw + frontLookYaw.value;
    const targetPitch = -pitch + frontLookPitch.value;

    // 向きを変えたときや別の列車に移ったときは、車両の中を通り抜けないよう、すぐに切り替える
    if (payload.cut) {
      store.cameraPosition = targetPos;
      store.cameraRotation = [targetPitch, targetYaw, 0];
      return;
    }

    // 現在値から目標へ補間
    store.cameraPosition = lerp3(store.cameraPosition, targetPos, CAM_POS_LERP);
    store.cameraRotation = [
      lerp(store.cameraRotation[0], targetPitch, CAM_ROT_LERP),
      angleLerp(store.cameraRotation[1], targetYaw, CAM_ROT_LERP),
      0,
    ];
  };

  // Watch for camera mode changes to reset to orbit position
  watch(
    () => store.cameraMode,
    (mode) => {
      // 次に注視を始めるときは、最初の位置から
      followState = null;
      store.followPose = null;
      if (mode === "orbit") {
        store.resetToOrbit();
      }
    },
  );

  return {
    handleTrainPose,
    updateFrontLook,
  };
}
