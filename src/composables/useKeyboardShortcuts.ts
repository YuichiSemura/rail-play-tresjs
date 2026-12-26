import { onMounted, onUnmounted } from "vue";
import { useGameStore } from "../stores/game";
import { useUndoRedo } from "./useUndoRedo";
import { RAIL_CURVE_RADIUS, RAIL_DOUBLE_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../constants/rail";

type SoloModifier = "Control" | "Shift";

// 文字を打つ場所ではない input
const NON_TEXT_INPUT_TYPES = ["button", "checkbox", "color", "radio", "range", "reset", "submit"];

const isTextField = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NON_TEXT_INPUT_TYPES.includes(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
};

/**
 * キーボードショートカットcomposable
 * Ctrl / Shift は、ほかのキーやマウスを使わずに単独で押して離したときだけ反応する
 */
export function useKeyboardShortcuts(placement: {
  rotatePlacement: (deltaSteps: number) => void;
  resetPlacementRotation: () => void;
  flipTrainPlacement: () => void;
}) {
  const store = useGameStore();
  const { handleUndo, handleRedo } = useUndoRedo();

  // 単独で押されている途中の Ctrl / Shift
  let soloModifier: SoloModifier | null = null;
  // 曲線坂に戻したときの向き
  let curveSlopeTool: "curve-slope-up" | "curve-slope-down" = "curve-slope-up";

  const isBlocked = (e: KeyboardEvent) => isTextField(e.target) || store.helpDialog || store.confirmDialog;

  const cancelSolo = () => {
    soloModifier = null;
  };

  // S: 直線。選択中なら長さを 1 → 1/2 → 1/4 と変える
  const selectStraight = () => {
    if (store.selectedTool !== "straight") {
      store.selectedTool = "straight";
      return;
    }
    const next = store.straightLength / 2;
    store.straightLength = next < RAIL_STRAIGHT_FULL_LENGTH / 4 ? RAIL_STRAIGHT_FULL_LENGTH : next;
  };

  // カーブの半径: 通常 ⇔ 複線外側
  const toggleCurveRadius = () => {
    store.curveRadius = store.curveRadius === RAIL_CURVE_RADIUS ? RAIL_DOUBLE_CURVE_RADIUS : RAIL_CURVE_RADIUS;
  };

  // C: カーブ。選択中なら半径を変える
  const selectCurve = () => {
    if (store.selectedTool !== "curve") {
      store.selectedTool = "curve";
      return;
    }
    toggleCurveRadius();
  };

  // Ctrl: 平らなレール ⇔ 坂
  const toggleSlope = () => {
    const tool = store.selectedTool;
    if (tool === "straight") {
      store.selectedTool = "slope";
    } else if (tool === "slope") {
      store.selectedTool = "straight";
    } else if (tool === "curve") {
      store.selectedTool = curveSlopeTool;
    } else if (tool === "curve-slope-up" || tool === "curve-slope-down") {
      curveSlopeTool = tool;
      store.selectedTool = "curve";
    }
  };

  // Shift: カーブの 通常 ⇔ 複線外側、曲線坂の上り ⇔ 下り
  const toggleCurveVariant = () => {
    if (store.selectedTool === "curve") {
      toggleCurveRadius();
    } else if (store.selectedTool === "curve-slope-up") {
      store.selectedTool = "curve-slope-down";
    } else if (store.selectedTool === "curve-slope-down") {
      store.selectedTool = "curve-slope-up";
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // 押しっぱなしの繰り返しは「ほかのキー」に数えない
    if (!(e.repeat && e.key === soloModifier)) cancelSolo();
    if (isBlocked(e)) return;

    if (!e.repeat && !e.altKey && !e.metaKey) {
      if (e.key === "Control" && !e.shiftKey) soloModifier = "Control";
      if (e.key === "Shift" && !e.ctrlKey) soloModifier = "Shift";
    }

    // Shift や Caps Lock で大文字になるため、小文字にそろえて比べる
    const key = e.key.toLowerCase();

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      // Undo: Ctrl+Z / Redo: Ctrl+Shift+Z・Ctrl+Y（Mac は Cmd）
      if (key === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (key === "y") {
        e.preventDefault();
        handleRedo();
      }
    }
    // ブラウザの Ctrl+C / Ctrl+S / Ctrl+R などには反応しない
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // 列車を線路に置く操作の途中
    if (store.trainPlacement) {
      if (key === "r" && !e.repeat) placement.flipTrainPlacement();
      else if (key === "escape") store.cancelTrainPlacement();
      return;
    }
    if (store.gameMode !== "build") return;

    if (key === "r") {
      placement.rotatePlacement(e.shiftKey ? -2 : 1);
    } else if (key === "e") {
      placement.rotatePlacement(e.shiftKey ? 2 : -1);
    } else if (key === "q") {
      placement.resetPlacementRotation();
    } else if (key === "escape") {
      store.selectedTool = "none";
    } else if (key === "d") {
      store.selectedTool = "delete";
    }

    // 周回完成後はレールを置けない（ボタンも無効になっている）
    if (e.repeat || store.isRailsLocked) return;
    if (key === "s") {
      selectStraight();
    } else if (key === "c") {
      selectCurve();
    } else if (key === "i" && store.selectedTool === "straight") {
      store.straightPlacement = store.straightPlacement === "extend" ? "insert" : "extend";
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const released = soloModifier;
    cancelSolo();
    if (released === null || e.key !== released) return;
    if (isBlocked(e) || store.gameMode !== "build" || store.isRailsLocked) return;
    if (released === "Control") toggleSlope();
    else toggleCurveVariant();
  };

  // ボタンを押さない移動は、場所を決めながらの切り替えなので数えない
  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) cancelSolo();
  };

  // 途中で伝播が止められても拾えるよう、マウスは capture で受ける
  const capture = { capture: true, passive: true };

  onMounted(() => {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", cancelSolo);
    window.addEventListener("pointerdown", cancelSolo, capture);
    window.addEventListener("pointerup", cancelSolo, capture);
    window.addEventListener("pointermove", onPointerMove, capture);
    window.addEventListener("wheel", cancelSolo, capture);
  });

  onUnmounted(() => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", cancelSolo);
    window.removeEventListener("pointerdown", cancelSolo, capture);
    window.removeEventListener("pointerup", cancelSolo, capture);
    window.removeEventListener("pointermove", onPointerMove, capture);
    window.removeEventListener("wheel", cancelSolo, capture);
  });
}
