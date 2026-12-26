<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    @click="!ghost && $emit('click')"
    :pointer-events="ghost ? 'none' : undefined"
    :render-order="ghost ? 1 : 0"
  >
    <TresMesh :geometry="WHEEL_STAND">
      <TresMeshLambertMaterial color="#EEF1F4" v-bind="fade" />
    </TresMesh>
    <TresMesh :geometry="WHEEL_BASE">
      <TresMeshLambertMaterial color="#B9BEC4" v-bind="fade" />
    </TresMesh>

    <!-- 回る部分。角度は毎フレーム直接書き込む -->
    <TresGroup ref="wheelRef" :position="[0, HUB_HEIGHT, 0]">
      <TresMesh :geometry="WHEEL_RIM">
        <TresMeshLambertMaterial ref="rimRef" color="#F4F6F8" :emissive-intensity="lights.frame" v-bind="fade" />
      </TresMesh>
      <TresMesh v-for="(spokes, i) in WHEEL_SPOKES" :key="`spokes-${i}`" :geometry="spokes">
        <TresMeshLambertMaterial ref="spokeRefs" color="#E3E8EC" :emissive-intensity="lights.frame" v-bind="fade" />
      </TresMesh>
      <TresGroup v-for="(pivot, i) in GONDOLA_PIVOTS" :key="`gondola-${i}`" ref="gondolaRefs" :position="pivot">
        <TresMesh :geometry="GONDOLA_BODY">
          <TresMeshLambertMaterial :color="GONDOLA_COLORS[i % GONDOLA_COLORS.length]" v-bind="fade" />
        </TresMesh>
        <TresMesh :geometry="GONDOLA_WINDOW">
          <TresMeshLambertMaterial
            color="#9CC4DC"
            :emissive="WINDOW_LIGHT_COLOR"
            :emissive-intensity="lights.window"
            v-bind="fade"
          />
        </TresMesh>
      </TresGroup>
    </TresGroup>

    <!-- 骨組みが細くて押しにくいので、削除ツールのときは見えない形で受ける -->
    <TresMesh v-if="!ghost && store.selectedTool === 'delete' && store.gameMode === 'build'" :geometry="WHEEL_HIT_AREA">
      <TresMeshBasicMaterial :transparent="true" :opacity="0" :depth-write="false" />
    </TresMesh>
    <!-- 足元の明かり（街灯のものを広げて、中心を合わせる） -->
    <TresMesh
      v-if="lights.pool > 0"
      :geometry="LIGHT_POOL"
      :scale="[POOL_SCALE, 1, POOL_SCALE]"
      :position="[0, 0, -LAMP_ARM * POOL_SCALE]"
      pointer-events="none"
    >
      <TresMeshBasicMaterial
        ref="poolRef"
        :vertex-colors="true"
        :transparent="true"
        :opacity="lights.pool"
        :blending="AdditiveBlending"
        :depth-write="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { useLoop } from "@tresjs/core";
import { AdditiveBlending, type Group, type MeshBasicMaterial, type MeshLambertMaterial } from "three";
import { computed, shallowRef } from "vue";
import { FERRIS_WHEEL_LIGHTS, WINDOW_LIGHT_COLOR } from "../../constants/timeOfDay";
import { useGameStore } from "../../stores/game";
import type { Vec3 } from "../../types/common";
import {
  GONDOLA_BODY,
  GONDOLA_PIVOTS,
  GONDOLA_WINDOW,
  HUB_HEIGHT,
  WHEEL_BASE,
  WHEEL_HIT_AREA,
  WHEEL_RIM,
  WHEEL_SPOKES,
  WHEEL_STAND,
} from "./ferrisWheelGeometry";
import { LAMP_ARM, LIGHT_POOL } from "./lampGeometry";

defineEmits<{ (e: "click"): void }>();
const { rotation = [0, 0, 0], ghost = false } = defineProps<{
  position: Vec3;
  rotation?: Vec3;
  ghost?: boolean;
}>();

/** 1周にかかる秒数 */
const TURN_SECONDS = 40;
/** 明かりの色がひと回りする秒数 */
const COLOR_SECONDS = 12;
const POOL_SCALE = 2.4;
const GONDOLA_COLORS = ["#E8505B", "#F9A13A", "#F7D34A", "#4DB86A", "#4A90D9", "#9B6BD3"];

const store = useGameStore();
const lights = computed(() => FERRIS_WHEEL_LIGHTS[store.sceneTime]);
const fade = computed(() => ({ transparent: ghost, opacity: ghost ? 0.35 : 1 }));

// useTemplateRef は、開発時に中身まで読み取り専用になり、角度や色を書き込めない
const wheelRef = shallowRef<Group | null>(null);
const gondolaRefs = shallowRef<Group[] | null>(null);
const rimRef = shallowRef<MeshLambertMaterial | null>(null);
const spokeRefs = shallowRef<MeshLambertMaterial[] | null>(null);
const poolRef = shallowRef<MeshBasicMaterial | null>(null);

let elapsed = 0;
useLoop().onBeforeRender(({ delta }) => {
  if (ghost) return;
  elapsed += delta;
  const angle = (elapsed / TURN_SECONDS) * Math.PI * 2;
  if (wheelRef.value) wheelRef.value.rotation.z = angle;
  // 輪と逆に回して、ゴンドラを水平に保つ
  for (const gondola of gondolaRefs.value ?? []) gondola.rotation.z = -angle;

  if (lights.value.frame === 0) return;
  const hue = (elapsed / COLOR_SECONDS) % 1;
  rimRef.value?.emissive.setHSL(hue, 1, 0.5);
  for (const [i, material] of (spokeRefs.value ?? []).entries())
    material.emissive.setHSL((hue + 0.25 + i * 0.5) % 1, 1, 0.5);
  poolRef.value?.color.setHSL(hue, 0.7, 0.6);
});
</script>
