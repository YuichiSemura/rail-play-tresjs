import { watch } from "vue";
import { useGameStore } from "../stores/game";
import type { Vec3 } from "../types/common";
import type { PointerRay, ScenePointer, Train } from "../types/train";
import type { Route, TrackSample } from "./useTrackRoute";
import type { useTrainRunner } from "./useTrainRunner";

/** ポインタを押してから離すまで */
type Press = { x: number; y: number; train: Train | null; wasSelected: boolean; dragged: boolean };

/**
 * 運転モードで、3D シーンの上のポインタ操作から、列車を選ぶ・持ち上げる・線路に置く
 *
 * - 列車を押して動かす: 持ち上げて、離した所に置く
 * - 選んでいる列車をクリック: 持ち上げる。次のクリック（スマホは、指でなぞって離した所）で置く
 * - 列車を足すときも、持ち上げた後と同じ操作で置く
 * - 置けない所で離すと、元の場所に戻る（足すときは、置ける所を選ぶまで続ける）
 */
export function useTrainPlacement({ track, canPlace, placeTrain }: ReturnType<typeof useTrainRunner>) {
  const store = useGameStore();

  // 列車・線路を選べる、カーソルの直線からの距離。遠くの物も選びやすいよう、カメラからの距離に応じて広げる
  const TRAIN_REACH = 0.35;
  const TRACK_REACH = 0.7;
  const REACH_PER_DEPTH = 0.03;
  // カーソルが線路の真上にあるとみなす距離。立体交差では、この範囲の線路のうち手前に見える方を選ぶ
  const ON_TRACK = 0.2;
  const DRAG_THRESHOLD = 6;
  const DRAG_THRESHOLD_TOUCH = 12;
  // 列車の操作に使ったクリックが、下のレール（分岐の切り替え）にも届くのを防ぐ時間
  const CLICK_GUARD_MS = 400;

  let press: Press | null = null;
  let lastRay: PointerRay | null = null;
  /** 置く向き。カーソルを動かしている間は、直前の向きに近い方を保つ */
  let yaw: number | null = null;
  let lastActionTime = Number.NEGATIVE_INFINITY;

  /** 点の、カーソルの直線からの距離とカメラからの奥行き */
  const rayDistance = ({ origin, direction }: PointerRay, p: Vec3) => {
    const v = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
    const depth = v[0] * direction[0] + v[1] * direction[1] + v[2] * direction[2];
    const distance = Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - depth ** 2));
    return { distance, depth };
  };

  const pickTrain = (ray: PointerRay): Train | null => {
    let picked: Train | null = null;
    let minDepth = Number.POSITIVE_INFINITY;
    for (const train of store.trains) {
      for (const car of store.trainPoses[train.id] ?? []) {
        const { distance, depth } = rayDistance(ray, car.position);
        if (depth <= 0 || depth >= minDepth || distance > Math.max(TRAIN_REACH, depth * REACH_PER_DEPTH * 0.5))
          continue;
        picked = train;
        minDepth = depth;
      }
    }
    return picked;
  };

  /** カーソルに近い線路の点 */
  const pickSample = (ray: PointerRay): TrackSample | null => {
    const near = track.trackSamples.value
      .map((sample) => ({ sample, ...rayDistance(ray, sample.pose.position) }))
      .filter(({ distance, depth }) => depth > 0 && distance <= Math.max(TRACK_REACH, depth * REACH_PER_DEPTH));
    if (near.length === 0) return null;
    const on = near.filter((c) => c.distance <= ON_TRACK);
    if (on.length === 0) return near.reduce((a, b) => (b.distance < a.distance ? b : a)).sample;
    const front = on.reduce((a, b) => (b.depth < a.depth ? b : a)).sample;
    return on.filter((c) => c.sample.exit === front.exit).reduce((a, b) => (b.distance < a.distance ? b : a)).sample;
  };

  /** カーソルの位置に置いた後の経路を求め、プレビューに出す */
  const updateGhost = (ray: PointerRay): { route: Route; valid: boolean } | null => {
    const placement = store.trainPlacement;
    if (!placement) return null;
    lastRay = ray;
    const sample = pickSample(ray);
    if (!sample) {
      store.ghostTrain = null;
      return null;
    }
    const sampleYaw = sample.pose.rotation[1];
    const flipped = yaw !== null && Math.cos(sampleYaw - yaw) < 0;
    yaw = flipped ? sampleYaw + Math.PI : sampleYaw;
    const route = track.makeRouteAt(sample, flipped, placement.cars);
    const valid = canPlace(route, placement.trainId);
    store.ghostTrain = { cars: track.carPoses(route), valid };
    return { route, valid };
  };

  /** 置く向きを反対にする */
  const flipPlacement = () => {
    if (!store.trainPlacement) return;
    if (yaw !== null) yaw += Math.PI;
    if (lastRay && store.ghostTrain) updateGhost(lastRay);
  };

  const place = (ray: PointerRay) => {
    const placement = store.trainPlacement;
    const target = updateGhost(ray);
    if (!placement) return;
    if (target?.valid) {
      const id = placement.trainId ?? store.addTrain(placement.customization, placement.cars).id;
      placeTrain(id, target.route);
      store.cancelTrainPlacement();
      return;
    }
    const reason = target ? "ほかの列車に近すぎるため、ここには置けません" : "列車は線路の上にだけ置けます";
    if (placement.trainId === null) {
      store.showNotification(reason, "warning");
      return;
    }
    store.cancelTrainPlacement();
    store.showNotification(`${reason}。元の場所に戻しました`, "warning");
  };

  const endPress = () => {
    press = null;
    store.trainGrabbed = false;
  };

  const onPointerDown = (e: ScenePointer) => {
    if (!e.primary) {
      // 2本目の指が触れたら（拡大・縮小など）、押している途中の操作をやめる
      if (press?.dragged && press.train) store.cancelTrainPlacement();
      endPress();
      return;
    }
    const train = store.trainPlacement ? null : pickTrain(e.ray);
    if (!store.trainPlacement && !train) return;
    press = {
      x: e.x,
      y: e.y,
      train,
      wasSelected: train?.id === store.selectedTrain.id,
      dragged: false,
    };
    lastActionTime = performance.now();
    if (train) store.trainGrabbed = train.status === "stopped";
    else updateGhost(e.ray);
  };

  const onPointerMove = (e: ScenePointer) => {
    if (press && !press.dragged) {
      const threshold = e.touch ? DRAG_THRESHOLD_TOUCH : DRAG_THRESHOLD;
      if (Math.hypot(e.x - press.x, e.y - press.y) < threshold) return;
      press.dragged = true;
      if (press.train) store.liftTrain(press.train);
    }
    if (store.trainPlacement && (press || !e.touch)) updateGhost(e.ray);
  };

  const onPointerUp = (e: ScenePointer) => {
    if (!press || !e.primary) return;
    const { train, wasSelected, dragged } = press;
    endPress();
    lastActionTime = performance.now();
    if (store.trainPlacement) {
      place(e.ray);
    } else if (train && !dragged) {
      if (wasSelected) store.liftTrain(train);
      else store.selectedTrainId = train.id;
    }
  };

  const onPointerCancel = () => {
    if (press?.dragged && press.train) store.cancelTrainPlacement();
    endPress();
  };

  const onScenePointer = (e: ScenePointer) => {
    if (e.type === "down") onPointerDown(e);
    else if (e.type === "move") onPointerMove(e);
    else if (e.type === "up") onPointerUp(e);
    else onPointerCancel();
  };

  /** 今のクリックは列車の操作に使われたか */
  const consumedClick = () => store.trainPlacement !== null || performance.now() - lastActionTime < CLICK_GUARD_MS;

  // 持ち上げたら、元の向きから始める。列車と線路を両方見られるよう、自由視点にする
  watch(
    () => store.trainPlacement,
    (placement) => {
      lastRay = null;
      if (!placement) {
        yaw = null;
        return;
      }
      yaw = placement.trainId ? (store.trainPoses[placement.trainId]?.[1]?.rotation[1] ?? null) : null;
      if (store.cameraMode !== "orbit") store.cameraMode = "orbit";
    },
    { flush: "sync" },
  );
  watch(() => store.gameMode, endPress);

  return { onScenePointer, flipPlacement, consumedClick };
}
