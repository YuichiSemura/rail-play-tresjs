<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    @click="!ghost && $emit('click')"
    :pointer-events="ghost ? 'none' : undefined"
    :render-order="ghost ? 1 : 0"
  >
    <TresMesh :geometry="LAMP_POST">
      <TresMeshLambertMaterial color="#4A555E" :transparent="ghost" :opacity="ghost ? 0.35 : 1" />
    </TresMesh>
    <TresMesh :geometry="LAMP_BULB">
      <TresMeshLambertMaterial
        color="#F2EEDF"
        :emissive="LIGHT_COLOR"
        :emissive-intensity="lights.bulb"
        :transparent="ghost"
        :opacity="ghost ? 0.35 : 1"
      />
    </TresMesh>
    <!-- 柱が細くて押しにくいので、削除ツールのときは見えない太い柱で受ける -->
    <TresMesh v-if="!ghost && store.selectedTool === 'delete' && store.gameMode === 'build'" :geometry="LAMP_HIT_AREA">
      <TresMeshBasicMaterial :transparent="true" :opacity="0" :depth-write="false" />
    </TresMesh>
    <!-- 足元の明かり -->
    <TresMesh v-if="lights.pool > 0" :geometry="LIGHT_POOL" pointer-events="none">
      <TresMeshBasicMaterial
        :color="LIGHT_COLOR"
        :vertex-colors="true"
        :transparent="true"
        :opacity="lights.pool"
        :blending="AdditiveBlending"
        :depth-write="false"
      />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { AdditiveBlending } from "three";
import { STREET_LIGHTS } from "../../constants/timeOfDay";
import { useGameStore } from "../../stores/game";
import type { Vec3 } from "../../types/common";
import { LAMP_BULB, LAMP_HIT_AREA, LAMP_POST, LIGHT_POOL } from "./lampGeometry";

defineEmits<{ (e: "click"): void }>();
const { rotation = [0, 0, 0] } = defineProps<{
  position: Vec3;
  rotation?: Vec3;
  ghost?: boolean;
}>();

const LIGHT_COLOR = "#FFD08A";

const store = useGameStore();
const lights = computed(() => STREET_LIGHTS[store.sceneTime]);
</script>
