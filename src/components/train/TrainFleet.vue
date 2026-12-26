<template>
  <template v-for="train in store.trains" :key="train.id">
    <!-- 透明かどうかは作るときに決まるため、持ち上げたら作り直す -->
    <Train
      v-if="store.trainPoses[train.id]"
      :key="`${train.id}-${isLifted(train)}`"
      :cars="store.trainPoses[train.id]"
      :colors="train.customization"
      :ghost="isLifted(train)"
      :arrow-color="showsArrow(train) ? '#FF9800' : undefined"
      :spotlight="train.id === store.selectedTrain.id"
      :cab-view="train.id === store.selectedTrain.id && store.cameraMode === 'front'"
    />
  </template>
  <!-- 置いた後の姿のプレビュー。置けない場所では赤くする -->
  <Train
    v-if="store.trainPlacement && store.ghostTrain"
    :cars="store.ghostTrain.cars"
    :colors="
      store.ghostTrain.valid
        ? store.trainPlacement.customization
        : { ...INVALID_COLORS, model: store.trainPlacement.customization.model }
    "
    :ghost="true"
    :arrow-color="store.ghostTrain.valid ? '#FF9800' : '#D50000'"
  />
</template>

<script setup lang="ts">
import Train from "./Train.vue";
import { useGameStore } from "../../stores/game";
import type { Train as TrainState } from "../../types/train";

const store = useGameStore();

const INVALID_COLORS = {
  bodyColor: "#FF1744",
  roofColor: "#D50000",
  stripeColor: "#FF8A80",
  faceColor: "#D50000",
  windowColor: "#FF8A80",
  frontWindowColor: "#FF8A80",
  wheelColor: "#D50000",
};

const isLifted = (train: TrainState) => store.trainPlacement?.trainId === train.id;

// 選んでいる列車がどれで、どちらへ走るかを示す。1編成だけで走っている間は出さない
const showsArrow = (train: TrainState) =>
  store.gameMode === "run" &&
  store.cameraMode !== "front" &&
  !store.trainPlacement &&
  train.id === store.selectedTrain.id &&
  (store.trains.length > 1 || train.status === "stopped");
</script>
