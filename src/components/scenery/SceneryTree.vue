<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    :scale="scale"
    @click="!ghost && $emit('click')"
    :pointer-events="ghost ? 'none' : undefined"
    :render-order="ghost ? 1 : 0"
  >
    <TresMesh :position="[0, trunkHeight / 2, 0]">
      <TresCylinderGeometry :args="[trunkRadius, trunkRadius, trunkHeight, 8]" />
      <TresMeshLambertMaterial color="#8B5A2B" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
    </TresMesh>
    <TresMesh :position="[0, trunkHeight + foliageRadius * 0.9, 0]">
      <TresSphereGeometry :args="[foliageRadius, 12, 12]" />
      <TresMeshLambertMaterial color="#2E8B57" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import type { Vec3 } from "../../types/common";
defineEmits<{ (e: "click"): void }>();
const {
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  trunkHeight = 0.6,
  trunkRadius = 0.08,
  foliageRadius = 0.45,
} = defineProps<{
  position: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  trunkHeight?: number;
  trunkRadius?: number;
  foliageRadius?: number;
  ghost?: boolean;
}>();
</script>
