<template>
  <!-- TresCanvas (v5) は DOM のポインタイベントを外へ流さないため、ラッパーで受ける -->
  <div
    style="width: 100%; height: 100%"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMoveScene"
    @pointerup="onPointerUp"
    @pointerleave="onPointerUp"
  >
    <TresCanvas :alpha="true">
      <Sky />
      <!-- Main Camera (orbit / front 共用) -->
      <TresPerspectiveCamera
        ref="cameraRef"
        :position="cameraPosition"
        :rotation="cameraRotation"
        :fov="cameraMode === 'orbit' ? 50 : 70"
      />

      <!-- Controls (orbit と follow モード時) -->
      <OrbitControls
        v-if="cameraMode === 'orbit' || cameraMode === 'follow'"
        ref="orbitControlsRef"
        :target="cameraMode === 'follow' ? followTarget : undefined"
        :maxPolarAngle="Math.PI / 2 - 0.005"
        :minDistance="3"
        :maxDistance="cameraMode === 'follow' ? 6 : 70"
        :minAzimuthAngle="-Infinity"
        :maxAzimuthAngle="Infinity"
        :minPolarAngle="0"
        :enablePan="true"
        @change="restrictCameraTarget"
      />

      <!-- Lights -->
      <TresAmbientLight :intensity="0.5" />
      <TresDirectionalLight :position="[10, 10, 5]" :intensity="1" cast-shadow />

      <!-- Floor -->
      <TresMesh
        :rotation="[-Math.PI / 2, 0, 0]"
        :position="[0, -0.01, 0]"
        @click="onPlaneClick"
        @pointermove="onPlanePointerMove"
      >
        <TresPlaneGeometry :args="[50, 50]" />
        <TresMeshLambertMaterial color="#90EE90" :side="2" />
      </TresMesh>

      <!-- Grid helpers (just above the floor) - unified color -->
      <!-- Minor grid: 1u step -->
      <TresGridHelper :args="[50, 50, '#888888', '#888888']" :position="[0, -0.005, 0]" />
      <!-- Major grid: 2u step (double overlay for stronger look) -->
      <TresGridHelper :args="[50, 25, '#888888', '#888888']" :position="[0, -0.004, 0]" />
      <TresGridHelper :args="[50, 25, '#888888', '#888888']" :position="[0, -0.003, 0]" />

      <!-- Axis-aligned grid lines (X/Z at 0) -->
      <!-- X-axis grid line at Z=0 -->
      <TresMesh :position="[0, -0.002, 0]">
        <TresBoxGeometry :args="[50, 0.001, 0.04]" />
        <TresMeshBasicMaterial color="#888888" />
      </TresMesh>
      <!-- Z-axis grid line at X=0 -->
      <TresMesh :position="[0, -0.002, 0]">
        <TresBoxGeometry :args="[0.04, 0.001, 50]" />
        <TresMeshBasicMaterial color="#888888" />
      </TresMesh>

      <!-- Origin: axes + small marker -->
      <TresAxesHelper :args="[3]" :position="[0, 0, 0]" />
      <TresMesh :position="[0, 0.05, 0]">
        <TresSphereGeometry :args="[0.07, 16, 16]" />
        <TresMeshStandardMaterial color="#FFD700" />
      </TresMesh>

      <!-- Rails -->
      <RailSegment v-for="rail in correctedRails" :key="rail.id" :rail="rail" @click="onRailClick" @pointermove="onRailPointerMove" />
      <RailJoints />

      <!-- Station platforms are rendered inside RailSegment component -->

      <!-- Train -->
      <Train :cars="carTransforms" :customization="trainCustomization" />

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
        :height="b.height"
        :color="b.color"
        :rotation="b.rotation"
        @click="onBuildingClick(i)"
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

      <!-- 駅・踏切に変えたときのプレビュー（クリックとポインタ移動は下のレールに通す） -->
      <TresGroup v-if="ghostConversion" pointer-events="none">
        <RailStation
          v-if="ghostConversion.type === 'station'"
          :position="ghostConversion.rail.position"
          :rotation="ghostConversion.rail.rotation"
          :ghost="true"
        />
        <RailCrossing
          v-else
          :position="ghostConversion.rail.position"
          :rotation="ghostConversion.rail.rotation"
          :ghost="true"
        />
      </TresGroup>

      <!-- Ghost tree/building preview -->
      <SceneryTree v-if="ghostTree" :position="ghostTree.position" :rotation="ghostTree.rotation" :ghost="true" />
      <SceneryBuilding
        v-if="ghostBuilding"
        :position="ghostBuilding.position"
        :height="ghostBuilding.height"
        :color="ghostBuilding.color"
        :rotation="ghostBuilding.rotation"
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
import { shallowRef, watch } from "vue";
import { storeToRefs } from "pinia";
import { OrbitControls, Sky } from "@tresjs/cientos";
import RailSegment from "../rail/RailSegment.vue";
import RailStation from "../rail/RailStation.vue";
import RailCrossing from "../rail/RailCrossing.vue";
import RailJoints from "../rail/RailJoints.vue";
import Train from "../train/Train.vue";
import SceneryTree from "../scenery/SceneryTree.vue";
import SceneryBuilding from "../scenery/SceneryBuilding.vue";
import SceneryPier from "../scenery/SceneryPier.vue";
import { useGameStore } from "../../stores/game";
import { AREA_LIMIT } from "../../constants/area";
import type { Rail } from "../../types/rail";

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
  followTarget,
  correctedRails,
  trees,
  buildings,
  piers,
  carTransforms,
  trainCustomization,
  ghostRail,
  ghostMovedRails,
  ghostConversion,
  ghostTree,
  ghostBuilding,
  ghostPier,
  pierCandidates,
} = storeToRefs(store);

const cameraRef = shallowRef<any>(null);

// Emits
const emit = defineEmits<{
  planeClick: [event: ClickEvent];
  planePointerMove: [event: ClickEvent];
  railClick: [rail: Rail];
  railPointerMove: [rail: Rail];
  treeClick: [index: number];
  buildingClick: [index: number];
  pierClick: [index: number];
  frontLookStart: [];
  frontLookMove: [dx: number, dy: number];
  frontLookEnd: [];
}>();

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
  // OrbitControls が無効なとき（= front）だけドラッグで視点操作
  if (cameraMode.value !== "front") return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  emit("frontLookStart");
};
const onPointerMoveScene = (e: PointerEvent) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  emit("frontLookMove", dx, dy);
};
const onPointerUp = () => {
  if (!dragging) return;
  dragging = false;
  emit("frontLookEnd");
};

// three.js の Euler 回転順を YXZ に設定（前後のピッチが進行方向に対して自然になる）
// TresCanvas の中身はこのコンポーネントの onMounted より後にマウントされるため、ref が入った時点で設定する
watch(cameraRef, (camRef) => {
  // Tres のカメラは内部 three の Camera を保持している
  const cam = camRef?.instance || camRef;
  if (cam && cam.rotation) {
    cam.rotation.order = "YXZ";
  }
});

const restrictCameraTarget = (controls: any) => {
  // Y方向の移動を禁止（Y=0に固定）
  if (controls.target.y !== 0) {
    controls.target.y = 0;
  }

  // X/Z方向をエリア内に制限
  controls.target.x = Math.max(-AREA_LIMIT * 0.8, Math.min(AREA_LIMIT * 0.8, controls.target.x));
  controls.target.z = Math.max(-AREA_LIMIT * 0.8, Math.min(AREA_LIMIT * 0.8, controls.target.z));
};

const onBuildingClick = (index: number) => {
  emit("buildingClick", index);
};

const onPierClick = (index: number) => {
  emit("pierClick", index);
};
</script>
