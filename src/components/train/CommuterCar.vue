<template>
  <!-- 最後尾の車両は前面を後ろ (-z) へ向ける -->
  <TresGroup :rotation="[0, face === 'back' ? Math.PI : 0, 0]">
    <TresMesh v-for="{ part, geometry } in face ? END_PARTS : MIDDLE_PARTS" :key="part" :geometry="geometry">
      <TresMeshLambertMaterial
        v-bind="material"
        :color="partColors[part]"
        :emissive="part === 'light' ? partColors.light : '#000000'"
        :emissive-intensity="0.6"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { END_PARTS, MIDDLE_PARTS, type CommuterPart } from "./commuterGeometry";
import type { TrainCustomization } from "../../types/gameObjects";

const { colors } = defineProps<{
  /** 運転台を付ける端（中間車は null） */
  face: "front" | "back" | null;
  colors: TrainCustomization;
  material: { transparent: boolean; opacity: number };
}>();

const partColors = computed<Record<CommuterPart, string | undefined>>(() => ({
  body: colors.bodyColor,
  line: colors.stripeColor,
  roof: colors.roofColor,
  face: colors.faceColor,
  window: colors.windowColor,
  light: colors.frontWindowColor,
  glass: "#10161D",
  under: "#565E66",
}));
</script>
