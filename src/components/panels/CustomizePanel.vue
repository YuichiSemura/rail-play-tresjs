<template>
  <v-card-text>
    <TrainSelector v-if="store.trains.length > 1" class="mb-4" />

    <section>
      <h4 class="text-body-medium font-weight-bold mb-2">車両のかたち</h4>
      <v-btn-toggle
        v-model="customization.model"
        mandatory
        divided
        variant="outlined"
        color="primary"
        class="model-toggle"
      >
        <v-btn v-for="m in MODELS" :key="m.value" :value="m.value" class="flex-grow-1">
          <v-icon start>{{ m.icon }}</v-icon>{{ m.label }}
        </v-btn>
      </v-btn-toggle>
    </section>

    <section class="mt-5">
      <h4 class="text-body-medium font-weight-bold mb-2">色</h4>
      <div v-for="field in COLOR_FIELDS" :key="field.key" class="color-row">
        <label :for="`color-${field.key}`" class="text-body-medium">{{ field.label[customization.model] }}</label>
        <input :id="`color-${field.key}`" v-model="customization[field.key]" type="color" class="color-picker">
        <v-text-field
          v-model="customization[field.key]"
          :aria-label="`${field.label[customization.model]}の色コード`"
          density="compact"
          hide-details
          variant="outlined"
        />
      </div>
    </section>

    <section class="mt-5">
      <h4 class="text-body-medium font-weight-bold mb-2">プリセット</h4>
      <div class="preset-grid">
        <v-btn
          v-for="preset in TRAIN_COLOR_PRESETS"
          :key="preset.key"
          :color="preset.button"
          @click="applyPreset(preset)"
        >
          <v-icon start size="small">{{ preset.key === "default" ? "mdi-restore" : "mdi-palette" }}</v-icon>
          <span class="text-body-small">{{ preset.label }}</span>
        </v-btn>
      </div>
    </section>
  </v-card-text>
</template>

<script setup lang="ts">
import { computed } from "vue";
import TrainSelector from "./TrainSelector.vue";
import { useGameStore } from "../../stores/game";
import { TRAIN_COLOR_PRESETS } from "../../constants/train";
import type { TrainCustomization, TrainModel } from "../../types/gameObjects";

const store = useGameStore();

const customization = computed(() => store.selectedTrain.customization);

const MODELS: { value: TrainModel; label: string; icon: string }[] = [
  { value: "commuter", label: "通勤電車", icon: "mdi-train" },
  { value: "shinkansen", label: "新幹線", icon: "mdi-train-variant" },
];

// 同じ色でも、車両のかたちによって塗る場所が違う
const COLOR_FIELDS: { key: Exclude<keyof TrainCustomization, "model">; label: Record<TrainModel, string> }[] = [
  { key: "bodyColor", label: { commuter: "車体", shinkansen: "車体" } },
  { key: "roofColor", label: { commuter: "屋根", shinkansen: "帯・運転席の窓" } },
  { key: "windowColor", label: { commuter: "窓", shinkansen: "窓" } },
  { key: "frontWindowColor", label: { commuter: "運転席の窓", shinkansen: "ライト" } },
  { key: "wheelColor", label: { commuter: "車輪", shinkansen: "車輪" } },
];

const applyPreset = (preset: (typeof TRAIN_COLOR_PRESETS)[number]) => {
  store.selectedTrain.customization = { model: customization.value.model, ...preset.colors };
  store.showNotification(`${preset.label}プリセットを適用しました`, "success");
};
</script>

<style scoped>
.model-toggle {
  display: flex;
  width: 100%;
}

.color-row {
  display: grid;
  grid-template-columns: 1fr auto 7.5rem;
  align-items: center;
  gap: 8px;
}

.color-row + .color-row {
  margin-top: 8px;
}

.color-picker {
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid rgba(0, 0, 0, 0.2);
  border-radius: 6px;
  background: none;
  cursor: pointer;
}

.color-picker::-webkit-color-swatch-wrapper {
  padding: 2px;
}

.color-picker::-webkit-color-swatch {
  border: none;
  border-radius: 4px;
}

.preset-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
</style>
