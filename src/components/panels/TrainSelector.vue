<template>
  <div class="panel-row">
    <v-btn
      v-for="train in store.trains"
      :key="train.id"
      :variant="train.id === store.selectedTrain.id ? 'flat' : 'outlined'"
      :color="train.id === store.selectedTrain.id ? 'primary' : undefined"
      :aria-pressed="train.id === store.selectedTrain.id"
      @click="store.selectedTrainId = train.id"
    >
      <span class="train-color mr-2" :style="{ background: trainSwatch(train.customization) }" />
      列車{{ train.number }}
    </v-btn>
  </div>
</template>

<script setup lang="ts">
import { useGameStore } from "../../stores/game";
import { trainSwatch } from "../../constants/train";

const store = useGameStore();
</script>

<style scoped>
.train-color {
  width: 14px;
  height: 14px;
  border: 1px solid #fff;
  border-radius: 50%;
}
</style>
