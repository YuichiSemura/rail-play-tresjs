<template>
  <!-- 先頭車両の座標（+z が前、縮尺 TRAIN_SCALE の中）に置く。光の届く距離は縮尺の影響を受けない -->
  <TresMesh v-if="cone" :geometry="BEAM" :position="[0, -0.14, 1.15]" pointer-events="none">
    <TresMeshBasicMaterial
      :color="color"
      :vertex-colors="true"
      :transparent="true"
      :opacity="0.07 * strength"
      :blending="AdditiveBlending"
      :depth-write="false"
    />
  </TresMesh>
  <template v-if="spot">
    <primitive :object="target" :position="[0, -2.2, 12]" />
    <TresSpotLight
      :position="[0, 0.6, 1.2]"
      :target="target"
      :color="color"
      :intensity="18 * strength"
      :distance="9"
      :angle="0.42"
      :penumbra="0.8"
      :decay="1.4"
    />
  </template>
</template>

<script setup lang="ts">
import { AdditiveBlending, Object3D } from "three";
import { BEAM } from "./headlightBeam";

defineProps<{
  color: string;
  strength: number;
  /** 空中に見える光の筋を出す */
  cone: boolean;
  /** 床や線路を実際に照らす（重いので、1編成だけにする） */
  spot: boolean;
}>();

const target = new Object3D();
</script>
