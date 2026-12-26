<template>
  <TresGroup v-for="(car, i) in cars" :key="i" :position="car.position" :rotation="[0, car.rotation[1], 0]">
    <TresGroup :rotation="[car.rotation[0], 0, 0]" :scale="[TRAIN_SCALE, TRAIN_SCALE, TRAIN_SCALE]">
      <ShinkansenCar
        v-if="colors.model === 'shinkansen'"
        :nose="i === 0 ? 'front' : i === cars.length - 1 ? 'back' : null"
        :colors="colors"
        :material="material"
      />
      <template v-else>
        <TresMesh>
          <TresBoxGeometry :args="[0.8, 0.8, 2.2]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.bodyColor" />
        </TresMesh>
        <TresMesh :position="[0, 0.5, 0]">
          <TresBoxGeometry :args="[0.9, 0.2, 2.3]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.roofColor" />
        </TresMesh>
        <TresMesh :position="[0, 0.2, 1.0]">
          <TresBoxGeometry :args="[0.6, 0.4, 0.05]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <TresMesh :position="[0, 0.2, -1.0]">
          <TresBoxGeometry :args="[0.6, 0.4, 0.05]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <TresMesh :position="[0.42, 0.2, 0.5]">
          <TresBoxGeometry :args="[0.05, 0.3, 0.4]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <TresMesh :position="[0.42, 0.2, -0.5]">
          <TresBoxGeometry :args="[0.05, 0.3, 0.4]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <TresMesh :position="[-0.42, 0.2, 0.5]">
          <TresBoxGeometry :args="[0.05, 0.3, 0.4]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <TresMesh :position="[-0.42, 0.2, -0.5]">
          <TresBoxGeometry :args="[0.05, 0.3, 0.4]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.windowColor" />
        </TresMesh>
        <!-- 運転席の窓: 両端の車両の外側だけに付け、どちらへ走っても先頭車に見えるようにする -->
        <TresMesh v-if="i === 0" :position="[0, 0.2, 1.1]">
          <TresBoxGeometry :args="[0.5, 0.3, 0.05]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.frontWindowColor" />
        </TresMesh>
        <TresMesh v-if="i === cars.length - 1" :position="[0, 0.2, -1.1]">
          <TresBoxGeometry :args="[0.5, 0.3, 0.05]" />
          <TresMeshLambertMaterial v-bind="material" :color="colors.frontWindowColor" />
        </TresMesh>
      </template>
      <!-- 進む向きの矢印 -->
      <TresMesh v-if="i === 0 && arrowColor" :position="[0, 1.5, 0]" :rotation="[Math.PI / 2, 0, 0]">
        <TresConeGeometry :args="[0.4, 1.2, 16]" />
        <TresMeshBasicMaterial :color="arrowColor" />
      </TresMesh>
      <TresMesh :position="[wheelX, -0.5, wheelZ(i === 0)]" :rotation="[0, 0, Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[-wheelX, -0.5, wheelZ(i === 0)]" :rotation="[0, 0, -Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[wheelX, -0.5, -wheelZ(i === cars.length - 1)]" :rotation="[0, 0, Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[-wheelX, -0.5, -wheelZ(i === cars.length - 1)]" :rotation="[0, 0, -Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
    </TresGroup>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import ShinkansenCar from "./ShinkansenCar.vue";
import { TRAIN_SCALE } from "../../constants/train";
import type { CarPose } from "../../types/common";
import type { TrainCustomization } from "../../types/gameObjects";

const {
  cars,
  colors,
  ghost = false,
} = defineProps<{
  /** 先頭から順の、全車両の姿勢 */
  cars: CarPose[];
  colors: TrainCustomization;
  /** 半透明にする */
  ghost?: boolean;
  /** 先頭車両の上に出す、進む向きの矢印の色（省略すると出さない） */
  arrowColor?: string;
}>();

const material = computed(() => ({ transparent: ghost, opacity: ghost ? 0.45 : 1 }));
// 新幹線は車輪を車体の下に収め、細い鼻の横からはみ出さないようにする
const wheelX = computed(() => (colors.model === "shinkansen" ? 0.26 : 0.5));
// 鼻のある側の車輪は、細くなる手前まで車体の中央へ寄せる
const wheelZ = (atNose: boolean) => (colors.model === "shinkansen" && atNose ? 0.5 : 0.8);
</script>
