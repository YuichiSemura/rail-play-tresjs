import { useGameStore } from "../stores/game";
import { generatePierCandidates } from "../geometry";
import { createRail } from "./createRail";
import { hasObjectAt, snapToGrid } from "../utils/math";
import { isRailTool } from "../types/gameObjects";
import type { Vec3 } from "../types/common";

/**
 * ゴーストプレビューcomposable
 * ストアの状態を直接参照し、ゴースト・橋脚候補を管理する
 */
export function useGhostPreview() {
  const store = useGameStore();

  // Helper functions
  const clampYawStep = (rad: number) => {
    const twoPi = Math.PI * 2;
    const normalized = ((rad % twoPi) + twoPi) % twoPi; // wrap [0, 2π)
    // 45°単位へスナップ
    const step = Math.PI / 4;
    return Math.round(normalized / step) * step;
  };

  // Public methods
  const rotatePlacement = (deltaSteps: number) => {
    const step = Math.PI / 4;
    store.placementYaw = clampYawStep(store.placementYaw + deltaSteps * step);
    updateGhost();
  };

  const resetPlacementRotation = () => {
    store.placementYaw = 0;
    updateGhost();
  };

  // 橋脚候補を更新（線路変更時とツール選択時のみ）
  const updatePierCandidates = () => {
    if (store.gameMode !== "build" || store.selectedTool !== "pier") {
      store.pierCandidates = [];
      return;
    }

    const candidates = generatePierCandidates(store.correctedRails);
    store.pierCandidates = candidates.map((candidate) => ({
      position: candidate.position,
      height: Math.max(0.7, candidate.railHeight),
      rotation: [0, candidate.rotation, 0] as Vec3,
    }));
  };

  const updateGhost = () => {
    // ゴーストのみ初期化（橋脚候補は別途管理）
    store.ghostRail = null;
    store.ghostMovedRails = [];
    store.ghostTree = null;
    store.ghostBuilding = null;
    store.ghostLamp = null;
    store.ghostFerrisWheel = null;
    store.ghostPier = null;

    if (store.gameMode !== "build") return;

    // レールのゴースト
    if (isRailTool(store.selectedTool)) {
      if (!store.lastPointer) return;
      // 挿入: つなぎ目に入れるレールと、ずれる側の線路を表示する
      if (store.selectedTool === "straight" && store.straightPlacement === "insert") {
        const plan = store.planStraightInsertion(store.lastPointer.x, store.lastPointer.z);
        if ("error" in plan) return;
        store.ghostRail = plan.inserted;
        store.ghostMovedRails = plan.moved;
        return;
      }
      // 置けない（つなぐ端がない・スロープが地面より下がるなど）ときは何も出さない。理由はクリック時に通知する
      const rail = createRail(store, store.selectedTool, store.lastPointer.x, store.lastPointer.z);
      if (!("error" in rail)) store.ghostRail = rail;
      return;
    }

    // 木のゴースト
    if (store.selectedTool === "tree") {
      if (!store.lastPointer) return;
      const px = snapToGrid(store.lastPointer.x);
      const pz = snapToGrid(store.lastPointer.z);
      store.ghostTree = { position: [px, 0, pz], rotation: [0, store.placementYaw, 0] };
      return;
    }

    // ビルのゴースト（次に置くビルそのもの）
    if (store.selectedTool === "building") {
      if (!store.lastPointer) return;
      const px = snapToGrid(store.lastPointer.x);
      const pz = snapToGrid(store.lastPointer.z);
      if (hasObjectAt(store.buildings, px, pz)) return;
      store.ghostBuilding = {
        position: [px, 0, pz],
        ...store.nextBuilding,
        rotation: [0, store.placementYaw, 0],
      };
      return;
    }

    // 街灯のゴースト
    if (store.selectedTool === "lamp") {
      if (!store.lastPointer) return;
      const px = snapToGrid(store.lastPointer.x);
      const pz = snapToGrid(store.lastPointer.z);
      if (hasObjectAt(store.lamps, px, pz)) return;
      store.ghostLamp = { position: [px, 0, pz], rotation: [0, store.placementYaw, 0] };
      return;
    }

    // 観覧車のゴースト
    if (store.selectedTool === "ferris-wheel") {
      if (!store.lastPointer) return;
      const px = snapToGrid(store.lastPointer.x);
      const pz = snapToGrid(store.lastPointer.z);
      if (hasObjectAt(store.ferrisWheels, px, pz)) return;
      store.ghostFerrisWheel = { position: [px, 0, pz], rotation: [0, store.placementYaw, 0] };
      return;
    }

    if (store.selectedTool === "pier") {
      if (!store.lastPointer) return;
      const px = snapToGrid(store.lastPointer.x);
      const pz = snapToGrid(store.lastPointer.z);
      store.ghostPier = { position: [px, 0, pz], height: 0.7, rotation: [0, store.placementYaw, 0] };
      return;
    }
  };

  const updatePointer = (x: number, z: number) => {
    store.lastPointer = { x, z };
    updateGhost();
  };

  const getPlacementRotation = () => store.placementYaw;

  return {
    rotatePlacement,
    resetPlacementRotation,
    updateGhost,
    updatePierCandidates,
    updatePointer,
    getPlacementRotation,
  };
}
