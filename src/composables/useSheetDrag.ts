import { computed, ref, type Ref } from "vue";

/** これより動いたらタップではなくドラッグとみなす（px） */
const DRAG_THRESHOLD = 6;
/** これより速く払ったら、位置によらず払った向きに開閉する（px/ms） */
const FLICK_SPEED = 0.4;

/**
 * 画面の下から引き出すシートの開閉。つまみのドラッグは指に付いて動き、離すと開くか閉じるかに落ち着く。
 * つまみはシートの子要素で、閉じている間もその高さだけ画面に残る前提
 */
export function useSheetDrag(open: Ref<boolean>, sheet: Ref<HTMLElement | null>) {
  /** ドラッグ中の下げ幅（px）。null ならドラッグしていない */
  const offset = ref<number | null>(null);
  const sheetStyle = computed(() =>
    offset.value === null ? undefined : { transform: `translateY(${offset.value}px)`, transition: "none" },
  );

  let press: { id: number; startY: number; range: number; lastY: number; lastTime: number; speed: number } | null =
    null;
  let suppressClick = false;

  const onPointerDown = (e: PointerEvent) => {
    if (press || !e.isPrimary || e.button !== 0 || !sheet.value) return;
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    press = {
      id: e.pointerId,
      startY: e.clientY,
      range: sheet.value.offsetHeight - handle.offsetHeight,
      lastY: e.clientY,
      lastTime: e.timeStamp,
      speed: 0,
    };
  };

  const onPointerMove = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    const moved = e.clientY - press.startY;
    if (offset.value === null && Math.abs(moved) < DRAG_THRESHOLD) return;
    offset.value = Math.min(press.range, Math.max(0, (open.value ? 0 : press.range) + moved));
    const dt = e.timeStamp - press.lastTime;
    if (dt > 0) press.speed = (e.clientY - press.lastY) / dt;
    press.lastY = e.clientY;
    press.lastTime = e.timeStamp;
  };

  const onPointerUp = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    if (offset.value !== null) {
      // 指を止めてから離したときは、払ったことにしない
      const speed = e.timeStamp - press.lastTime < 100 ? press.speed : 0;
      open.value = Math.abs(speed) > FLICK_SPEED ? speed < 0 : offset.value < press.range / 2;
      // ドラッグの直後に届く click で、もう一度開閉しないようにする
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      });
    }
    press = null;
    offset.value = null;
  };

  const onPointerCancel = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    press = null;
    offset.value = null;
  };

  /** タップとキーボード（Enter / Space） */
  const onClick = () => {
    if (!suppressClick) open.value = !open.value;
  };

  return {
    sheetStyle,
    handleListeners: {
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: onPointerUp,
      pointercancel: onPointerCancel,
      click: onClick,
    },
  };
}
