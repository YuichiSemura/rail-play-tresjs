<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    :scale="scale"
    @click="!ghost && $emit('click')"
    :pointer-events="ghost ? 'none' : undefined"
    :render-order="ghost ? 1 : 0"
  >
    <TresMesh :position="[0, height / 2, 0]">
      <TresBoxGeometry :args="[width, height, depth]" />
      <TresMeshLambertMaterial :color="color" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
    </TresMesh>
    <TresMesh :position="[0, height + 0.05, 0]">
      <TresBoxGeometry :args="[width * 1.02, 0.1, depth * 1.02]" />
      <TresMeshLambertMaterial color="#CCCCCC" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import type { Vec3 } from "../../types/common";
defineEmits<{ (e: "click"): void }>();
const {
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  width = 0.9,
  depth = 0.9,
  height = 1.8,
  color = "#7FB3D5",
} = defineProps<{
  position: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  width?: number;
  depth?: number;
  height?: number;
  color?: string;
  ghost?: boolean;
}>();
</script>
