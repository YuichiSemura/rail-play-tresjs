<template>
  <!-- 最後尾の車両は前面を後ろ (-z) へ向ける -->
  <TresGroup :rotation="[0, face === 'back' ? Math.PI : 0, 0]">
    <TresMesh v-for="{ part, geometry } in face ? END_PARTS : MIDDLE_PARTS" :key="part" :geometry="geometry">
      <TresMeshLambertMaterial
        v-bind="material"
        :color="partColors[part]"
        :emissive="glows[part]?.color ?? '#000000'"
        :emissive-intensity="glows[part]?.intensity ?? 0"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { END_PARTS, MIDDLE_PARTS, type CommuterPart } from "./commuterGeometry";
import { TAIL_LIGHT_COLOR, WINDOW_LIGHT_COLOR, type TrainLights } from "../../constants/timeOfDay";
import type { TrainCustomization } from "../../types/gameObjects";

const { face, colors, lights } = defineProps<{
  /** 運転台を付ける端（中間車は null） */
  face: "front" | "back" | null;
  colors: TrainCustomization;
  material: { transparent: boolean; opacity: number };
  lights: TrainLights;
}>();

/** 最後尾の灯りは、尾灯にする */
const lamp = computed(() =>
  lights.tail > 0 && face === "back"
    ? { color: TAIL_LIGHT_COLOR, intensity: lights.tail }
    : { color: colors.frontWindowColor, intensity: lights.lamp },
);

const glows = computed<Partial<Record<CommuterPart, { color: string; intensity: number }>>>(() => ({
  window: { color: WINDOW_LIGHT_COLOR, intensity: lights.window },
  light: lamp.value,
  sign: { color: colors.frontWindowColor, intensity: lights.lamp },
}));

const partColors = computed<Record<CommuterPart, string | undefined>>(() => ({
  body: colors.bodyColor,
  line: colors.stripeColor,
  roof: colors.roofColor,
  face: colors.faceColor,
  window: colors.windowColor,
  light: lamp.value.color,
  sign: colors.frontWindowColor,
  glass: "#10161D",
  under: "#565E66",
}));
</script>
