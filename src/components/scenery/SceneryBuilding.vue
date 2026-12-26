<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    @click="!ghost && $emit('click')"
    :pointer-events="ghost ? 'none' : undefined"
    :render-order="ghost ? 1 : 0"
  >
    <TresMesh v-for="{ part, geometry } in parts" :key="part" :geometry="geometry">
      <TresMeshLambertMaterial
        :color="partColors[part]"
        :emissive="glows[part]?.color ?? '#000000'"
        :emissive-intensity="glows[part]?.intensity ?? 0"
        :transparent="ghost"
        :opacity="ghost ? 0.45 : 1"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { BUILDING_LIGHTS } from "../../constants/timeOfDay";
import { useGameStore } from "../../stores/game";
import type { Vec3 } from "../../types/common";
import type { BuildingKind } from "../../types/gameObjects";
import { type BuildingPart, buildingParts, litVariant } from "./buildingGeometry";

defineEmits<{ (e: "click"): void }>();
const {
  position,
  rotation = [0, 0, 0],
  kind = "office",
  height = 1.8,
  color = "#7FB3D5",
} = defineProps<{
  position: Vec3;
  rotation?: Vec3;
  /** 省略（種類ができる前の保存データ）はオフィス */
  kind?: BuildingKind;
  height?: number;
  color?: string;
  ghost?: boolean;
}>();

const store = useGameStore();

const parts = computed(() => buildingParts(kind, height, litVariant(position)));

const WINDOW_COLOR = "#56758E";
const partColors = computed<Record<BuildingPart, string>>(() => ({
  body: color,
  plain: "#EFE9DC",
  trim: "#B9BEC4",
  glass: WINDOW_COLOR,
  lit: WINDOW_COLOR,
  sign: color,
  beacon: "#C62828",
}));

/** 窓明かりの色 */
const WINDOW_LIGHTS: Record<BuildingKind, string> = {
  office: "#DCE9FF",
  apartment: "#FFC870",
  shop: "#FFE0A0",
  tower: "#FFE6B8",
};

const glows = computed<Partial<Record<BuildingPart, { color: string; intensity: number }>>>(() => {
  const lights = BUILDING_LIGHTS[store.sceneTime];
  return {
    lit: { color: WINDOW_LIGHTS[kind], intensity: lights.window },
    sign: { color, intensity: lights.sign },
    beacon: { color: "#FF0000", intensity: lights.beacon },
  };
});
</script>
