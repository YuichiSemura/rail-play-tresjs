<template>
  <!-- 最後尾の車両は鼻を後ろ (-z) へ向ける -->
  <TresGroup :rotation="[0, nose === 'back' ? Math.PI : 0, 0]">
    <TresMesh :geometry="body.upper">
      <TresMeshLambertMaterial v-bind="material" :color="colors.roofColor" />
    </TresMesh>
    <TresMesh :geometry="body.lower">
      <TresMeshLambertMaterial v-bind="material" :color="colors.bodyColor" />
    </TresMesh>
    <TresMesh v-for="(stripe, k) in body.stripes" :key="k" :geometry="stripe">
      <TresMeshLambertMaterial v-bind="material" :color="colors.stripeColor" />
    </TresMesh>
    <TresMesh :geometry="nose ? END_SKIRT : MIDDLE_SKIRT">
      <TresMeshLambertMaterial v-bind="material" :color="SKIRT_COLOR" />
    </TresMesh>
    <template v-if="nose">
      <TresMesh :geometry="WINDSHIELD">
        <TresMeshLambertMaterial v-bind="material" :color="GLASS_COLOR" :side="DoubleSide" />
      </TresMesh>
      <TresMesh v-for="(rim, k) in HEADLIGHT_RIMS" :key="`rim-${k}`" :geometry="rim">
        <TresMeshLambertMaterial v-bind="material" :color="GLASS_COLOR" />
      </TresMesh>
      <TresMesh v-for="(light, k) in HEADLIGHTS" :key="`light-${k}`" :geometry="light">
        <TresMeshLambertMaterial
          v-bind="material"
          :color="colors.frontWindowColor"
          :emissive="colors.frontWindowColor"
          :emissive-intensity="0.6"
        />
      </TresMesh>
    </template>
    <template v-for="side in [1, -1]" :key="side">
      <!-- 窓まわりの黒い帯。窓を1本の線に見せる -->
      <TresMesh :position="[side * 0.4, 0.16, (sideEnd + CAR_BACK) / 2]">
        <TresBoxGeometry :args="[0.02, 0.2, sideEnd - CAR_BACK]" />
        <TresMeshLambertMaterial v-bind="material" :color="GLASS_COLOR" />
      </TresMesh>
      <TresMesh v-for="z in windowZs" :key="z" :position="[side * 0.41, 0.16, z]">
        <TresBoxGeometry :args="[0.02, 0.12, 0.18]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
      </TresMesh>
    </template>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { DoubleSide } from "three";
import {
  CAR_BACK,
  END_BODY,
  END_SKIRT,
  HEADLIGHT_RIMS,
  HEADLIGHTS,
  MIDDLE_BODY,
  MIDDLE_SKIRT,
  NOSE_START,
  WINDSHIELD,
} from "./shinkansenGeometry";
import type { TrainCustomization } from "../../types/gameObjects";

const { nose } = defineProps<{
  /** 鼻を付ける端（中間車は null） */
  nose: "front" | "back" | null;
  colors: TrainCustomization;
  material: { transparent: boolean; opacity: number };
}>();

/** 運転席の窓と、窓まわりの色（どの配色でも黒っぽくして引き締める） */
const GLASS_COLOR = "#1B222C";
const SKIRT_COLOR = "#6B747E";

const body = computed(() => (nose ? END_BODY : MIDDLE_BODY));

const WINDOW_PITCH = 0.32;
// 中間車は全長に、先頭車は鼻の付け根まで窓を並べる
const windowZs = computed(() => {
  const last = nose ? NOSE_START - 0.1 : -CAR_BACK - 0.14;
  const zs: number[] = [];
  for (let z = CAR_BACK + 0.14; z <= last + 1e-6; z += WINDOW_PITCH) zs.push(z);
  return zs;
});
const sideEnd = computed(() => (nose ? NOSE_START : -CAR_BACK));
</script>
