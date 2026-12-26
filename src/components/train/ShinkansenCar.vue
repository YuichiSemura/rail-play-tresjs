<template>
  <!-- 最後尾の車両は鼻を後ろ (-z) へ向ける -->
  <TresGroup :rotation="[0, nose === 'back' ? Math.PI : 0, 0]">
    <TresMesh :geometry="nose ? END_BODY : MIDDLE_BODY">
      <TresMeshLambertMaterial v-bind="material" :color="colors.bodyColor" />
    </TresMesh>
    <template v-if="nose">
      <TresMesh :geometry="WINDSHIELD">
        <TresMeshLambertMaterial v-bind="material" :color="colors.roofColor" :side="DoubleSide" />
      </TresMesh>
      <TresMesh v-for="(p, k) in HEADLIGHTS" :key="k" :position="p">
        <TresSphereGeometry :args="[0.045, 12, 8]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.frontWindowColor" />
      </TresMesh>
    </template>
    <template v-for="side in [1, -1]" :key="side">
      <TresMesh v-for="z in windowZs" :key="z" :position="[side * 0.4, 0.16, z]">
        <TresBoxGeometry :args="[0.02, 0.14, 0.16]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
      </TresMesh>
      <!-- 窓の下の帯 -->
      <TresMesh :position="[side * 0.4, -0.08, (stripeEnd + CAR_BACK) / 2]">
        <TresBoxGeometry :args="[0.02, 0.06, stripeEnd - CAR_BACK]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.roofColor" />
      </TresMesh>
    </template>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { DoubleSide } from "three";
import { CAR_BACK, END_BODY, HEADLIGHTS, MIDDLE_BODY, NOSE_START, WINDSHIELD } from "./shinkansenGeometry";
import type { TrainCustomization } from "../../types/gameObjects";

const { nose } = defineProps<{
  /** 鼻を付ける端（中間車は null） */
  nose: "front" | "back" | null;
  colors: TrainCustomization;
  material: { transparent: boolean; opacity: number };
}>();

const WINDOW_PITCH = 0.32;
// 中間車は全長に、先頭車は鼻の付け根まで窓を並べる
const windowZs = computed(() => {
  const last = nose ? NOSE_START - 0.1 : -CAR_BACK - 0.14;
  const zs: number[] = [];
  for (let z = CAR_BACK + 0.14; z <= last + 1e-6; z += WINDOW_PITCH) zs.push(z);
  return zs;
});
const stripeEnd = computed(() => (nose ? NOSE_START : -CAR_BACK));
</script>
