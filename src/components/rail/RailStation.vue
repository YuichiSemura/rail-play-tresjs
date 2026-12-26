<template>
  <TresGroup
    :position="position"
    :rotation="rotation"
    :scale="scale"
    @pointerdown="!ghost && $emit('click')"
    :render-order="ghost ? 1 : 0"
  >
    <!-- レール部分は rail/RailSegment.vue で描画されるため、ここでは描画しない -->

    <TresGroup :position="[0, 0, 0]" :rotation="[0, Math.PI / 2, 0]">
      <!-- ホーム・ベンチ・看板（隣に線路がある側には出さない） -->
      <TresGroup v-for="x in platformXs" :key="`platform-${x}`" :position="[x, 0, 0]">
        <!-- ホーム -->
        <TresMesh :position="[0, PLATFORM_HEIGHT / 2, 0]">
          <TresBoxGeometry :args="[STATION_PLATFORM_WIDTH, PLATFORM_HEIGHT, RAIL_LENGTH]" />
          <TresMeshLambertMaterial
            :color="PLATFORM_COLOR"
            :emissive="LIGHT_COLOR"
            :emissive-intensity="lights.platform"
            :transparent="ghost"
            :opacity="ghost ? 0.25 : 1"
          />
        </TresMesh>

        <!-- ベンチ -->
        <TresMesh :position="[0, PLATFORM_HEIGHT + BENCH_HEIGHT / 2, -RAIL_LENGTH / 4]" :rotation="[0, Math.PI / 2, 0]">
          <TresBoxGeometry :args="[BENCH_WIDTH, BENCH_HEIGHT, BENCH_DEPTH]" />
          <TresMeshLambertMaterial :color="BENCH_COLOR" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
        </TresMesh>

        <!-- 屋根（ベンチの側）と、その支柱・照明 -->
        <TresMesh :position="[0, ROOF_TOP - ROOF_THICKNESS / 2, ROOF_CENTER]">
          <TresBoxGeometry :args="[ROOF_WIDTH, ROOF_THICKNESS, ROOF_LENGTH]" />
          <TresMeshLambertMaterial :color="ROOF_COLOR" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
        </TresMesh>
        <TresMesh
          v-for="dz in [-ROOF_LENGTH / 3, ROOF_LENGTH / 3]"
          :key="`roof-pole-${dz}`"
          :position="[0, (PLATFORM_HEIGHT + ROOF_TOP - ROOF_THICKNESS) / 2, ROOF_CENTER + dz]"
        >
          <TresCylinderGeometry
            :args="[SIGN_POLE_RADIUS, SIGN_POLE_RADIUS, ROOF_TOP - ROOF_THICKNESS - PLATFORM_HEIGHT]"
          />
          <TresMeshLambertMaterial :color="SIGN_POLE_COLOR" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
        </TresMesh>
        <TresMesh :position="[0, ROOF_TOP - ROOF_THICKNESS - 0.008, ROOF_CENTER]">
          <TresBoxGeometry :args="[0.05, 0.016, ROOF_LENGTH * 0.85]" />
          <TresMeshLambertMaterial
            color="#F5F5F0"
            :emissive="LIGHT_COLOR"
            :emissive-intensity="lights.lamp"
            :transparent="ghost"
            :opacity="ghost ? 0.25 : 1"
          />
        </TresMesh>

        <!-- 看板（支柱） -->
        <TresMesh :position="[0, PLATFORM_HEIGHT + SIGN_POLE_HEIGHT / 2, RAIL_LENGTH / 4]">
          <TresCylinderGeometry :args="[SIGN_POLE_RADIUS, SIGN_POLE_RADIUS, SIGN_POLE_HEIGHT]" />
          <TresMeshLambertMaterial :color="SIGN_POLE_COLOR" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
        </TresMesh>

        <!-- 看板（板） -->
        <TresMesh
          :position="[0, PLATFORM_HEIGHT + SIGN_POLE_HEIGHT - SIGN_HEIGHT / 2, RAIL_LENGTH / 4]"
          :rotation="[0, Math.PI / 2, 0]"
        >
          <TresBoxGeometry :args="[SIGN_WIDTH, SIGN_HEIGHT, SIGN_DEPTH]" />
          <TresMeshLambertMaterial
            :color="SIGN_COLOR"
            :emissive="SIGN_COLOR"
            :emissive-intensity="lights.sign"
            :transparent="ghost"
            :opacity="ghost ? 0.25 : 1"
          />
        </TresMesh>
      </TresGroup>

      <!-- 両側に線路があってホームを出せないとき（3本以上並んだ真ん中など）は、駅と分かるよう線路の間に看板だけを立てる -->
      <TresGroup v-if="platformXs.length === 0" :position="[RAIL_DOUBLE_TRACK_SPACING / 2, 0, RAIL_LENGTH / 4]">
        <TresMesh :position="[0, SIGN_TOP / 2, 0]">
          <TresCylinderGeometry :args="[SIGN_POLE_RADIUS, SIGN_POLE_RADIUS, SIGN_TOP]" />
          <TresMeshLambertMaterial :color="SIGN_POLE_COLOR" :transparent="ghost" :opacity="ghost ? 0.25 : 1" />
        </TresMesh>
        <TresMesh :position="[0, SIGN_TOP - SIGN_HEIGHT / 2, 0]" :rotation="[0, Math.PI / 2, 0]">
          <TresBoxGeometry :args="[SIGN_WIDTH, SIGN_HEIGHT, SIGN_DEPTH]" />
          <TresMeshLambertMaterial
            :color="SIGN_COLOR"
            :emissive="SIGN_COLOR"
            :emissive-intensity="lights.sign"
            :transparent="ghost"
            :opacity="ghost ? 0.25 : 1"
          />
        </TresMesh>
      </TresGroup>
    </TresGroup>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import {
  RAIL_DOUBLE_TRACK_SPACING,
  RAIL_STRAIGHT_FULL_LENGTH,
  STATION_PLATFORM_OFFSET,
  STATION_PLATFORM_WIDTH,
} from "../../constants/rail";
import { STATION_LIGHTS } from "../../constants/timeOfDay";
import { useGameStore } from "../../stores/game";
import type { TracksideLayout } from "../../geometry";
import type { Vec3 } from "../../types/common";

defineEmits<{ (e: "click"): void }>();
const props = withDefaults(
  defineProps<{
    position: Vec3;
    rotation?: Vec3;
    scale?: Vec3;
    ghost?: boolean;
    /** 両側の形（隣に線路がある側はホームを出さない）。省略すると両側ともホームを出す */
    layout?: TracksideLayout;
  }>(),
  { rotation: () => [0, 0, 0], scale: () => [1, 1, 1], ghost: false },
);

// ホームの中心の X 座標。中の group は 90° 回しているので、-Z 側のホームが +X になる
const platformXs = computed(() => {
  const [minusZ, plusZ] = props.layout?.type === "station" ? props.layout.platforms : [true, true];
  return [...(plusZ ? [-STATION_PLATFORM_OFFSET] : []), ...(minusZ ? [STATION_PLATFORM_OFFSET] : [])];
});

const store = useGameStore();
const lights = computed(() => STATION_LIGHTS[store.sceneTime]);

// 線路部分の定数（他のレールと統一）
const RAIL_LENGTH = RAIL_STRAIGHT_FULL_LENGTH; // 通常の線路と同じ長さ

// ホーム部分の定数
const PLATFORM_HEIGHT = 0.15;
const PLATFORM_COLOR = "#E0E0E0";

// ベンチの定数
const BENCH_WIDTH = 0.24;
const BENCH_HEIGHT = 0.05;
const BENCH_DEPTH = 0.05;
const BENCH_COLOR = "#8b4513"; // 茶色

// 屋根の定数。0.5 以上高い線路は駅の上を通れるので（trackside.ts）、それより低くする。列車の幅にはかからない
const ROOF_TOP = 0.48;
const ROOF_THICKNESS = 0.03;
const ROOF_WIDTH = 0.36;
const ROOF_LENGTH = 1.1;
const ROOF_CENTER = -0.4;
const ROOF_COLOR = "#4F8A83";
const LIGHT_COLOR = "#FFE3B0";

// 看板の定数
const SIGN_POLE_HEIGHT = 0.3;
const SIGN_POLE_RADIUS = 0.02;
const SIGN_POLE_COLOR = "#424242";
const SIGN_WIDTH = 0.3;
const SIGN_HEIGHT = 0.12;
const SIGN_DEPTH = 0.05;
const SIGN_COLOR = "#FFFFFF";
const SIGN_TOP = PLATFORM_HEIGHT + SIGN_POLE_HEIGHT; // 地面から看板の上端まで
</script>
