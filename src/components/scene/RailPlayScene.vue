<template>
  <!-- TresCanvas (v5) は DOM のポインタイベントを外へ流さないため、ラッパーで受ける -->
  <div
    ref="wrapperRef"
    style="width: 100%; height: 100%;"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMoveScene"
    @pointerup="onPointerUp"
    @pointercancel="onPointerLeave"
    @pointerleave="onPointerLeave"
  >
    <TresCanvas :alpha="true">
      <SceneSky />
      <NightBloom v-if="store.sceneTime === 'night' && store.bloomEnabled" />
      <!-- Main Camera (orbit / front 共用) -->
      <TresPerspectiveCamera
        ref="cameraRef"
        :position="cameraPosition"
        :rotation="cameraRotation"
        :fov="cameraMode === 'front' ? 70 : 50"
      />

      <!-- Controls (orbit と follow モード時) -->
      <OrbitControls
        v-if="cameraMode === 'orbit' || cameraMode === 'follow'"
        ref="orbitControlsRef"
        :maxPolarAngle="Math.PI / 2 - 0.005"
        :minDistance="cameraMode === 'follow' ? 1.5 : 3"
        :maxDistance="cameraMode === 'follow' ? 8 : 70"
        :minAzimuthAngle="-Infinity"
        :maxAzimuthAngle="Infinity"
        :minPolarAngle="0"
        :enablePan="cameraMode === 'orbit'"
        :enableRotate="!trainPlacement && !trainGrabbed"
        @change="restrictCameraTarget"
      />

      <!-- Lights -->
      <TresAmbientLight :color="lighting.ambient.color" :intensity="lighting.ambient.intensity" />
      <TresDirectionalLight
        :position="[10, 10, 5]"
        :color="lighting.sun.color"
        :intensity="lighting.sun.intensity"
        cast-shadow
      />

      <!-- Floor -->
      <TresMesh
        :rotation="[-Math.PI / 2, 0, 0]"
        :position="[0, -0.01, 0]"
        @click="onPlaneClick"
        @pointermove="onPlanePointerMove"
      >
        <TresPlaneGeometry :args="[50, 50]" />
        <TresMeshLambertMaterial :color="lighting.floor" :side="2" />
      </TresMesh>

      <!-- Grid helpers (just above the floor) - unified color -->
      <!-- Minor grid: 1u step -->
      <TresGridHelper
        :args="[50, 50, '#888888', '#888888']"
        :position="[0, -0.005, 0]"
        :material-color="lighting.gridTint"
      />
      <!-- Major grid: 2u step (double overlay for stronger look) -->
      <TresGridHelper
        :args="[50, 25, '#888888', '#888888']"
        :position="[0, -0.004, 0]"
        :material-color="lighting.gridTint"
      />
      <TresGridHelper
        :args="[50, 25, '#888888', '#888888']"
        :position="[0, -0.003, 0]"
        :material-color="lighting.gridTint"
      />

      <!-- Axis-aligned grid lines (X/Z at 0) -->
      <!-- X-axis grid line at Z=0 -->
      <TresMesh :position="[0, -0.002, 0]">
        <TresBoxGeometry :args="[50, 0.001, 0.04]" />
        <TresMeshBasicMaterial :color="axisLineColor" />
      </TresMesh>
      <!-- Z-axis grid line at X=0 -->
      <TresMesh :position="[0, -0.002, 0]">
        <TresBoxGeometry :args="[0.04, 0.001, 50]" />
        <TresMeshBasicMaterial :color="axisLineColor" />
      </TresMesh>

      <!-- Origin: axes + small marker -->
      <TresAxesHelper :args="[3]" :position="[0, 0, 0]" :visible="store.sceneTime === 'day'" />
      <TresMesh :position="[0, 0.05, 0]">
        <TresSphereGeometry :args="[0.07, 16, 16]" />
        <TresMeshStandardMaterial color="#FFD700" />
      </TresMesh>

      <!-- Rails -->
      <RailSegment
        v-for="rail in correctedRails"
        :key="rail.id"
        :rail="rail"
        @click="onRailClick"
        @pointermove="onRailPointerMove"
      />
      <RailJoints />
      <StationLevers />

      <!-- Station platforms are rendered inside RailSegment component -->

      <!-- Train -->
      <TrainFleet />

      <!-- Trees -->
      <SceneryTree
        v-for="(t, i) in trees"
        :key="`tree-${i}-${t.position[0]}-${t.position[2]}`"
        :position="t.position"
        :rotation="t.rotation"
        @click="onTreeClick(i)"
      />

      <!-- Buildings -->
      <SceneryBuilding
        v-for="(b, i) in buildings"
        :key="`building-${i}-${b.position[0]}-${b.position[2]}-${b.color}`"
        :position="b.position"
        :kind="b.kind"
        :height="b.height"
        :color="b.color"
        :rotation="b.rotation"
        @click="onBuildingClick(i)"
      />

      <!-- Street lamps -->
      <SceneryLamp
        v-for="(l, i) in lamps"
        :key="`lamp-${i}-${l.position[0]}-${l.position[2]}`"
        :position="l.position"
        :rotation="l.rotation"
        @click="onLampClick(i)"
      />

      <!-- Ferris wheels -->
      <SceneryFerrisWheel
        v-for="(f, i) in ferrisWheels"
        :key="`ferris-wheel-${i}-${f.position[0]}-${f.position[2]}`"
        :position="f.position"
        :rotation="f.rotation"
        @click="onFerrisWheelClick(i)"
      />

      <!-- Piers -->
      <SceneryPier
        v-for="(p, i) in piers"
        :key="`pier-${i}-${p.position[0]}-${p.position[2]}`"
        :position="p.position"
        :height="p.height"
        :rotation="p.rotation"
        @click="onPierClick(i)"
      />

      <!-- Ghost rail preview -->
      <RailSegment v-if="ghostRail" :key="`ghost-${ghostRail.id}`" :rail="ghostRail" :ghost="true" />
      <!-- 挿入でずれる側の線路 -->
      <RailSegment v-for="rail in ghostMovedRails" :key="`ghost-moved-${rail.id}`" :rail="rail" :ghost="true" />

      <!-- 削除で間を詰めたときに、ずれる側の線路 -->
      <RailSegment v-for="rail in ghostClosedRails" :key="`ghost-closed-${rail.id}`" :rail="rail" :ghost="true" />

      <!-- 駅・踏切に変えたときのプレビュー（クリックとポインタ移動は下のレールに通す） -->
      <TresGroup v-for="{ rail, layout } in ghostConversion" :key="`ghost-conversion-${rail.id}`" pointer-events="none">
        <RailStation
          v-if="rail.type === 'station'"
          :position="rail.position"
          :rotation="rail.rotation"
          :layout="layout"
          :ghost="true"
        />
        <RailCrossing v-else :position="rail.position" :rotation="rail.rotation" :layout="layout" :ghost="true" />
      </TresGroup>

      <!-- Ghost tree/building preview -->
      <SceneryTree v-if="ghostTree" :position="ghostTree.position" :rotation="ghostTree.rotation" :ghost="true" />
      <SceneryBuilding
        v-if="ghostBuilding"
        :position="ghostBuilding.position"
        :kind="ghostBuilding.kind"
        :height="ghostBuilding.height"
        :color="ghostBuilding.color"
        :rotation="ghostBuilding.rotation"
        :ghost="true"
      />

      <SceneryLamp v-if="ghostLamp" :position="ghostLamp.position" :rotation="ghostLamp.rotation" :ghost="true" />

      <SceneryFerrisWheel
        v-if="ghostFerrisWheel"
        :position="ghostFerrisWheel.position"
        :rotation="ghostFerrisWheel.rotation"
        :ghost="true"
      />

      <!-- Ghost pier preview -->
      <SceneryPier
        v-if="ghostPier"
        :position="ghostPier.position"
        :height="ghostPier.height"
        :rotation="ghostPier.rotation"
        :ghost="true"
      />

      <!-- Pier candidates preview (semi-transparent) -->
      <SceneryPier
        v-for="(candidate, i) in pierCandidates"
        :key="`pier-candidate-${i}`"
        :position="candidate.position"
        :height="candidate.height"
        :rotation="candidate.rotation"
        :candidate="true"
      />
    </TresCanvas>
  </div>
</template>

<script setup lang="ts">
import { TresCanvas } from "@tresjs/core";
import { type Camera, Color, type PerspectiveCamera, Raycaster, Vector2, type Vector3 } from "three";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { storeToRefs } from "pinia";
import { OrbitControls } from "@tresjs/cientos";
import NightBloom from "./NightBloom.vue";
import SceneSky from "./SceneSky.vue";
import RailSegment from "../rail/RailSegment.vue";
import RailStation from "../rail/RailStation.vue";
import RailCrossing from "../rail/RailCrossing.vue";
import RailJoints from "../rail/RailJoints.vue";
import StationLevers from "../rail/StationLevers.vue";
import TrainFleet from "../train/TrainFleet.vue";
import SceneryTree from "../scenery/SceneryTree.vue";
import SceneryBuilding from "../scenery/SceneryBuilding.vue";
import SceneryLamp from "../scenery/SceneryLamp.vue";
import SceneryFerrisWheel from "../scenery/SceneryFerrisWheel.vue";
import SceneryPier from "../scenery/SceneryPier.vue";
import { useGameStore } from "../../stores/game";
import { type FollowPose, initialFollowCamera, moveFollowCamera } from "../../utils/followCamera";
import { AREA_LIMIT } from "../../constants/area";
import { SCENE_LIGHTING } from "../../constants/timeOfDay";
import type { Rail } from "../../types/rail";
import type { ScenePointer } from "../../types/train";

interface ClickEvent {
  intersections?: Array<{
    point: { x: number; y: number; z: number };
  }>;
  // Tres の Pointer イベントは point を直接持つ場合がある
  point?: { x: number; y: number; z: number };
}

const store = useGameStore();
const {
  cameraPosition,
  cameraRotation,
  cameraMode,
  correctedRails,
  trees,
  buildings,
  lamps,
  ferrisWheels,
  piers,
  trainPlacement,
  trainGrabbed,
  ghostRail,
  ghostMovedRails,
  ghostClosedRails,
  ghostConversion,
  ghostTree,
  ghostBuilding,
  ghostLamp,
  ghostFerrisWheel,
  ghostPier,
  pierCandidates,
} = storeToRefs(store);

const lighting = computed(() => SCENE_LIGHTING[store.sceneTime]);
const axisLineColor = computed(() => new Color("#888888").multiply(new Color(lighting.value.gridTint)));

const cameraRef = shallowRef<PerspectiveCamera | null>(null);
const orbitControls = useTemplateRef<InstanceType<typeof OrbitControls>>("orbitControlsRef");
const wrapperRef = shallowRef<HTMLElement | null>(null);

// Emits
const emit = defineEmits<{
  planeClick: [event: ClickEvent];
  planePointerMove: [event: ClickEvent];
  railClick: [rail: Rail];
  railPointerMove: [rail: Rail];
  treeClick: [index: number];
  buildingClick: [index: number];
  lampClick: [index: number];
  ferrisWheelClick: [index: number];
  pierClick: [index: number];
  frontLookMove: [dx: number, dy: number];
  scenePointer: [event: ScenePointer];
}>();

// 運転モードのポインタ操作（列車を選ぶ・持ち上げる・置く）。先頭カメラではドラッグを視点操作に使うので送らない
const raycaster = new Raycaster();
const emitScenePointer = (type: ScenePointer["type"], e: PointerEvent) => {
  if (store.gameMode !== "run" || cameraMode.value === "front") return;
  const camera = cameraRef.value;
  const rect = wrapperRef.value?.getBoundingClientRect();
  if (!camera || !rect) return;
  const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  const y = 1 - ((e.clientY - rect.top) / rect.height) * 2;
  raycaster.setFromCamera(new Vector2(x, y), camera);
  emit("scenePointer", {
    type,
    ray: { origin: raycaster.ray.origin.toArray(), direction: raycaster.ray.direction.toArray() },
    x: e.clientX,
    y: e.clientY,
    touch: e.pointerType === "touch",
    primary: e.isPrimary && (type === "move" || e.button === 0),
  });
};

// Event handlers
const onPlaneClick = (event: ClickEvent) => {
  emit("planeClick", event);
};

const onPlanePointerMove = (event: ClickEvent) => {
  emit("planePointerMove", event);
};

const onRailClick = (rail: Rail) => {
  emit("railClick", rail);
};

const onRailPointerMove = (rail: Rail) => {
  emit("railPointerMove", rail);
};

const onTreeClick = (index: number) => {
  emit("treeClick", index);
};

// Front camera look drag
let dragging = false;
let lastX = 0;
let lastY = 0;
const onPointerDown = (e: PointerEvent) => {
  emitScenePointer("down", e);
  // OrbitControls が無効なとき（= front）だけドラッグで視点操作
  if (cameraMode.value !== "front") return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
};
const onPointerMoveScene = (e: PointerEvent) => {
  emitScenePointer("move", e);
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  emit("frontLookMove", dx, dy);
};
const endFrontLook = () => {
  dragging = false;
};
const onPointerUp = (e: PointerEvent) => {
  emitScenePointer("up", e);
  endFrontLook();
};
const onPointerLeave = (e: PointerEvent) => {
  emitScenePointer("cancel", e);
  endFrontLook();
};

// three.js の Euler 回転順を YXZ に設定（前後のピッチが進行方向に対して自然になる）
// TresCanvas の中身はこのコンポーネントの onMounted より後にマウントされるため、ref が入った時点で設定する
watch(cameraRef, (camera) => {
  if (camera) camera.rotation.order = "YXZ";
});

// 車両注視: 列車が動いた分だけカメラも動かす。列車から見た位置は、ドラッグやズームで変えたまま保たれる
let followed: FollowPose | null = null;
watch(
  () => store.followPose,
  (pose) => {
    if (!pose) {
      followed = null;
      return;
    }
    const camera = cameraRef.value;
    const controls = orbitControls.value?.instance;
    if (!camera || !controls) return;
    camera.position.set(
      ...(followed ? moveFollowCamera(camera.position.toArray(), followed, pose) : initialFollowCamera(pose)),
    );
    controls.target.set(...pose.target);
    followed = pose;
  },
  // OrbitControls が作られた後に動かす
  { flush: "post" },
);

const restrictCameraTarget = ({ target, object: camera }: { target: Vector3; object: Camera }) => {
  // follow の注視点は列車の位置そのものなので、制限しない
  if (cameraMode.value !== "orbit") return;
  const before = target.clone();
  // Y方向の移動を禁止（Y=0に固定）、X/Z方向はエリア内に制限
  const limit = AREA_LIMIT * 0.8;
  target.set(Math.max(-limit, Math.min(limit, target.x)), 0, Math.max(-limit, Math.min(limit, target.z)));
  // 注視点を戻した分だけカメラも戻す（注視点だけ止めると、カメラが離れて向きも変わる）
  camera.position.add(target).sub(before);
};

const onBuildingClick = (index: number) => {
  emit("buildingClick", index);
};

const onLampClick = (index: number) => {
  emit("lampClick", index);
};

const onFerrisWheelClick = (index: number) => {
  emit("ferrisWheelClick", index);
};

const onPierClick = (index: number) => {
  emit("pierClick", index);
};
</script>
