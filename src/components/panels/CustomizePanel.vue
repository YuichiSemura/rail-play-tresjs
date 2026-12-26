<template>
  <v-card-text>
    <TrainSelector v-if="store.trains.length > 1" class="mb-4" />

    <v-card-subtitle>電車の色設定</v-card-subtitle>

    <div class="mb-4">
      <v-label class="mb-2">車体色</v-label>
      <div class="d-flex align-center">
        <input type="color" v-model="bodyColor" class="color-picker mr-3" />
        <v-text-field v-model="bodyColor" hide-details variant="outlined" style="max-width: 120px" />
      </div>
    </div>

    <div class="mb-4">
      <v-label class="mb-2">屋根色</v-label>
      <div class="d-flex align-center">
        <input type="color" v-model="roofColor" class="color-picker mr-3" />
        <v-text-field v-model="roofColor" hide-details variant="outlined" style="max-width: 120px" />
      </div>
    </div>

    <div class="mb-4">
      <v-label class="mb-2">窓色</v-label>
      <div class="d-flex align-center">
        <input type="color" v-model="windowColor" class="color-picker mr-3" />
        <v-text-field v-model="windowColor" hide-details variant="outlined" style="max-width: 120px" />
      </div>
    </div>

    <div class="mb-4">
      <v-label class="mb-2">車輪色</v-label>
      <div class="d-flex align-center">
        <input type="color" v-model="wheelColor" class="color-picker mr-3" />
        <v-text-field v-model="wheelColor" hide-details variant="outlined" style="max-width: 120px" />
      </div>
    </div>

    <v-divider class="my-4" />

    <v-card-subtitle>プリセット</v-card-subtitle>
    <v-row density="compact">
      <v-col v-for="preset in TRAIN_COLOR_PRESETS" :key="preset.key" cols="6">
        <v-btn :color="preset.button" @click="applyPreset(preset)" block class="mb-2">
          <v-icon size="small">{{ preset.key === "default" ? "mdi-restore" : "mdi-palette" }}</v-icon>
          <span class="text-body-small">{{ preset.label }}</span>
        </v-btn>
      </v-col>
    </v-row>
  </v-card-text>
</template>

<script setup lang="ts">
import { computed } from "vue";
import TrainSelector from "./TrainSelector.vue";
import { useGameStore } from "../../stores/game";
import { TRAIN_COLOR_PRESETS } from "../../constants/train";

const store = useGameStore();

// v-model bridges for each field
const bodyColor = computed({
  get: () => store.selectedTrain.customization.bodyColor,
  set: (v: string) => { store.selectedTrain.customization.bodyColor = v; },
});
const roofColor = computed({
  get: () => store.selectedTrain.customization.roofColor,
  set: (v: string) => { store.selectedTrain.customization.roofColor = v; },
});
const windowColor = computed({
  get: () => store.selectedTrain.customization.windowColor,
  set: (v: string) => { store.selectedTrain.customization.windowColor = v; },
});
const wheelColor = computed({
  get: () => store.selectedTrain.customization.wheelColor,
  set: (v: string) => { store.selectedTrain.customization.wheelColor = v; },
});

const applyPreset = (preset: (typeof TRAIN_COLOR_PRESETS)[number]) => {
  store.selectedTrain.customization = { ...preset.colors };
  store.showNotification(`${preset.label}プリセットを適用しました`, "success");
};
</script>

<style scoped>
.color-picker {
  width: 40px;
  height: 32px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}
</style>
