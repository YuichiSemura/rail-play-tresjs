<template>
  <!-- 夕日は、初期の視点から見て正面の奥に沈む -->
  <Sky v-if="store.sceneTime === 'evening'" :azimuth="225" :elevation="0.8" :turbidity="6" />
  <TresMesh v-else :geometry="store.sceneTime === 'night' ? NIGHT_DOME : DAY_DOME" pointer-events="none">
    <TresMeshBasicMaterial :vertex-colors="true" :side="BackSide" :depth-write="false" :tone-mapped="false" />
  </TresMesh>

  <template v-if="store.sceneTime === 'night'">
    <TresPoints :geometry="STARS" pointer-events="none">
      <TresPointsMaterial
        :vertex-colors="true"
        :size="2"
        :size-attenuation="false"
        :depth-write="false"
        :tone-mapped="false"
      />
    </TresPoints>
    <TresMesh :position="MOON_POSITION" pointer-events="none">
      <TresSphereGeometry :args="[14, 32, 32]" />
      <TresMeshBasicMaterial color="#FFF6D8" :tone-mapped="false" />
    </TresMesh>
  </template>
</template>

<script setup lang="ts">
import { BackSide } from "three";
import { Sky } from "@tresjs/cientos";
import { useGameStore } from "../../stores/game";
import { DAY_DOME, MOON_POSITION, NIGHT_DOME, STARS } from "./skyGeometry";

const store = useGameStore();
</script>
