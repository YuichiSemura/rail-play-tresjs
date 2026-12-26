<template>
  <div class="panel">
    <TrainSelector v-if="store.trains.length > 1" />

    <section class="panel-section">
      <h4 class="panel-heading">車両のかたち</h4>
      <v-btn-toggle
        :model-value="customization.model"
        mandatory
        divided
        variant="outlined"
        color="primary"
        class="model-toggle"
        @update:model-value="changeModel"
      >
        <v-btn v-for="m in MODELS" :key="m.value" :value="m.value" class="flex-grow-1">
          <v-icon>{{ m.icon }}</v-icon>{{ m.label }}
        </v-btn>
      </v-btn-toggle>
    </section>

    <section class="panel-section">
      <h4 class="panel-heading">色</h4>
      <div v-for="field in COLOR_FIELDS[customization.model]" :key="field.key" class="color-row">
        <label :for="`color-${field.key}`">{{ field.label }}</label>
        <input :id="`color-${field.key}`" v-model="customization[field.key]" type="color" class="color-picker">
        <v-text-field v-model="customization[field.key]" :aria-label="`${field.label}の色コード`" />
      </div>
    </section>

    <section class="panel-section">
      <h4 class="panel-heading">プリセット</h4>
      <div class="panel-grid">
        <v-btn
          v-for="preset in COLOR_PRESETS[customization.model]"
          :key="preset.key"
          :color="preset.button"
          @click="applyPreset(preset)"
        >
          <v-icon>{{ preset === COLOR_PRESETS[customization.model][0] ? "mdi-restore" : "mdi-palette" }}</v-icon>
          {{ preset.label }}
        </v-btn>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import TrainSelector from "./TrainSelector.vue";
import { useGameStore } from "../../stores/game";
import { SHINKANSEN_COLOR_PRESETS, TRAIN_COLOR_PRESETS } from "../../constants/train";
import type { TrainCustomization, TrainModel } from "../../types/gameObjects";

const store = useGameStore();

const customization = computed(() => store.selectedTrain.customization);

const MODELS: { value: TrainModel; label: string; icon: string }[] = [
  { value: "commuter", label: "通勤電車", icon: "mdi-train" },
  { value: "shinkansen", label: "新幹線", icon: "mdi-train-variant" },
];

// 同じ色でも、車両のかたちによって塗る場所が違う
const COLOR_FIELDS: Record<TrainModel, { key: Exclude<keyof TrainCustomization, "model">; label: string }[]> = {
  commuter: [
    { key: "stripeColor", label: "ラインカラー" },
    { key: "bodyColor", label: "車体" },
    { key: "faceColor", label: "前面" },
    { key: "roofColor", label: "屋根" },
    { key: "windowColor", label: "窓" },
    { key: "frontWindowColor", label: "ライト" },
    { key: "wheelColor", label: "車輪" },
  ],
  shinkansen: [
    { key: "roofColor", label: "上部・鼻" },
    { key: "stripeColor", label: "帯" },
    { key: "bodyColor", label: "下部" },
    { key: "windowColor", label: "窓" },
    { key: "frontWindowColor", label: "ライト" },
    { key: "wheelColor", label: "車輪" },
  ],
};

const COLOR_PRESETS = { commuter: TRAIN_COLOR_PRESETS, shinkansen: SHINKANSEN_COLOR_PRESETS };

type ColorPreset = (typeof COLOR_PRESETS)[TrainModel][number];

// 塗り分けが違うので、かたちを変えたら、そのかたちの最初の配色にする
const changeModel = (model: TrainModel) => {
  store.selectedTrain.customization = { model, ...COLOR_PRESETS[model][0].colors };
};

const applyPreset = (preset: ColorPreset) => {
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
  gap: var(--item-gap);
}

.color-picker {
  width: var(--control-height);
  height: var(--control-height);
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
</style>
