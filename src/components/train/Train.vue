<template>
  <TresGroup v-for="(car, i) in cars" :key="i" :position="car.position" :rotation="[0, car.rotation[1], 0]">
    <TresGroup :rotation="[car.rotation[0], 0, 0]" :scale="[TRAIN_SCALE, TRAIN_SCALE, TRAIN_SCALE]">
      <ShinkansenCar
        v-if="colors.model === 'shinkansen'"
        :nose="carEnd(i)"
        :colors="colors"
        :material="material"
        :lights="lights"
      />
      <CommuterCar v-else :face="carEnd(i)" :colors="colors" :material="material" :lights="lights" />
      <TrainHeadlight
        v-if="i === 0 && lights.beam > 0"
        :color="colors.frontWindowColor"
        :strength="lights.beam"
        :cone="!cabView"
        :spot="spotlight"
      />
      <!-- 連結部の幌: 隣の車両の幌と、すき間の真ん中で重なる -->
      <template v-for="side in [1, -1]" :key="side">
        <TresMesh
          v-if="side === 1 ? i > 0 : i < cars.length - 1"
          :position="[0, -0.03, side * (CAR_BODY_LENGTH / TRAIN_SCALE / 2 + GANGWAY_LENGTH / 2)]"
        >
          <TresBoxGeometry :args="[0.5, 0.62, GANGWAY_LENGTH]" />
          <TresMeshLambertMaterial v-bind="material" color="#2B3036" />
        </TresMesh>
      </template>
      <!-- 進む向きの矢印 -->
      <TresMesh v-if="i === 0 && arrowColor" :position="[0, 1.5, 0]" :rotation="[Math.PI / 2, 0, 0]">
        <TresConeGeometry :args="[0.4, 1.2, 16]" />
        <TresMeshBasicMaterial :color="arrowColor" />
      </TresMesh>
      <TresMesh :position="[WHEEL_X, -0.5, wheelZ(i === 0)]" :rotation="[0, 0, Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[-WHEEL_X, -0.5, wheelZ(i === 0)]" :rotation="[0, 0, -Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[WHEEL_X, -0.5, -wheelZ(i === cars.length - 1)]" :rotation="[0, 0, Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
      <TresMesh :position="[-WHEEL_X, -0.5, -wheelZ(i === cars.length - 1)]" :rotation="[0, 0, -Math.PI / 2]">
        <TresCylinderGeometry :args="[0.2, 0.2, 0.1]" />
        <TresMeshLambertMaterial v-bind="material" :color="colors.wheelColor" />
      </TresMesh>
    </TresGroup>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import CommuterCar from "./CommuterCar.vue";
import ShinkansenCar from "./ShinkansenCar.vue";
import TrainHeadlight from "./TrainHeadlight.vue";
import { CAR_BODY_GAP, CAR_BODY_LENGTH, TRAIN_SCALE } from "../../constants/train";
import { TRAIN_LIGHTS } from "../../constants/timeOfDay";
import { useGameStore } from "../../stores/game";
import type { CarPose } from "../../types/common";
import type { TrainCustomization } from "../../types/gameObjects";

const {
  cars,
  colors,
  ghost = false,
  spotlight = false,
  cabView = false,
} = defineProps<{
  /** 先頭から順の、全車両の姿勢 */
  cars: CarPose[];
  colors: TrainCustomization;
  /** 半透明にする */
  ghost?: boolean;
  /** 先頭車両の上に出す、進む向きの矢印の色（省略すると出さない） */
  arrowColor?: string;
  /** 前照灯で床や線路を照らす */
  spotlight?: boolean;
  /** 先頭カメラで見ている（目の前をさえぎる光の筋を出さない） */
  cabView?: boolean;
}>();

const store = useGameStore();
// プレビューと持ち上げた列車は、置けるかどうかの色が分かるよう、明かりをつけない
const lights = computed(() => TRAIN_LIGHTS[ghost ? "day" : store.sceneTime]);

const material = computed(() => ({ transparent: ghost, opacity: ghost ? 0.45 : 1 }));
/** 編成の外側を向く端（中間車は null）。両端に付け、どちらへ走っても先頭車に見えるようにする */
const carEnd = (i: number) => (i === 0 ? "front" : i === cars.length - 1 ? "back" : null);
// カーブで開く外側もふさがるよう、すき間の半分より少し長くする
const GANGWAY_LENGTH = CAR_BODY_GAP / TRAIN_SCALE / 2 + 0.05;
// 車輪は車体の下に収める
const WHEEL_X = 0.26;
// 鼻のある側の車輪は、細くなる手前まで車体の中央へ寄せる
const wheelZ = (atNose: boolean) => (colors.model === "shinkansen" && atNose ? 0.5 : 0.8);
</script>
