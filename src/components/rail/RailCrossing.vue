<template>
  <TresGroup :position="position" :rotation="rotation" :render-order="ghost ? 1 : 0" :scale="[scale, scale, scale]">
    <!-- ローカル座標: X=線路方向, Z=道路方向（線路に直交） -->
    <TresGroup v-for="{ key, x, z } in sides" :key="key" :position="[x, 0, z]">
      <!-- ポール（黄黒縞をリングで近似） -->
      <TresMesh v-for="seg in poleSegments" :key="`pole-${seg.i}`" :position="[0, seg.y, 0]">
        <TresCylinderGeometry :args="[poleRadius, poleRadius, seg.h, 12]" />
        <TresMeshLambertMaterial v-bind="material(seg.isBlack ? poleBlack : poleYellow)" />
      </TresMesh>

      <!-- 基礎（コンクリート台） -->
      <TresMesh :position="[0, baseH / 2, 0]">
        <TresCylinderGeometry :args="[baseR, baseR, baseH, 6]" />
        <TresMeshLambertMaterial v-bind="material('#cfcfcf', '#bdbdbd')" />
      </TresMesh>

      <!-- 制御箱 -->
      <TresMesh :position="[0, controlBoxY, 0]">
        <TresBoxGeometry :args="[0.26, 0.22, 0.12]" />
        <TresMeshLambertMaterial v-bind="material('#555555', '#666666')" />
      </TresMesh>

      <!-- 赤色灯＆ブラケット（線路と反対の側） -->
      <TresGroup :position="[0, poleLightY, 0]" :rotation="[0, Math.PI, 0]">
        <!-- ブラケット -->
        <TresMesh :position="[0, 0, (Math.sign(x) * bracketLen) / 2]">
          <TresBoxGeometry :args="[0.06, 0.06, bracketLen]" />
          <TresMeshLambertMaterial v-bind="material(poleBlack)" />
        </TresMesh>
        <!-- ライト -->
        <TresMesh
          v-for="(lightX, i) in [-lightSpan / 2, lightSpan / 2]"
          :key="`light-${lightX}`"
          :position="[lightX, 0, Math.sign(x) * bracketLen]"
        >
          <TresSphereGeometry :args="[lightRadius, 16, 16]" />
          <TresMeshLambertMaterial
            v-bind="material(flash === i ? '#ff3333' : LIGHT_OFF_COLOR, '#aa4444')"
            emissive="#ff0000"
            :emissive-intensity="flash === i ? 0.8 : 0"
          />
          <TresSprite v-if="flash === i" :scale="[GLOW_SIZE, GLOW_SIZE, 1]" pointer-events="none">
            <TresSpriteMaterial :map="LAMP_GLOW" color="#ff2020" :transparent="true" :depth-write="false" />
          </TresSprite>
        </TresMesh>
      </TresGroup>

      <!-- クロスバック（×印）: 右上がりと右下がりの板 -->
      <TresGroup :position="[0, crossbuckY, 0]">
        <TresGroup v-for="tilt in [Math.PI / 4, -Math.PI / 4]" :key="`board-${tilt}`" :rotation="[0, 0, tilt]">
          <TresMesh>
            <TresBoxGeometry :args="[boardLen, boardWid, boardThk]" />
            <TresMeshLambertMaterial v-bind="material(poleYellow, '#ffe08a')" />
          </TresMesh>
          <TresMesh
            v-for="stripeX in boardStripeOffsets"
            :key="`stripe-${stripeX}`"
            :position="[stripeX, 0, boardThk / 2 + 0.001]"
          >
            <TresBoxGeometry :args="[boardStripeLen, boardWid * 0.9, boardThk * 1.02]" />
            <TresMeshLambertMaterial v-bind="material(poleBlack, '#6b6b6b')" />
          </TresMesh>
        </TresGroup>
      </TresGroup>

      <!-- 遮断桿: 線路に沿って、向かいの柱の側へ延ばす。外側の group で、付け根を中心に先を持ち上げる -->
      <TresGroup
        :position="[0, barrierHeightLocal, Math.sign(x) * GATE_OFFSET]"
        :rotation="[0, 0, -Math.sign(x) * armAngle]"
      >
        <TresGroup :rotation="[0, -Math.PI / 2, 0]">
          <!-- ベース（黄） -->
          <TresMesh :position="[0, 0, (Math.sign(x) * gateLength) / 2]">
            <TresBoxGeometry :args="[gateThickness, gateThickness, gateLength]" />
            <TresMeshLambertMaterial v-bind="material(poleYellow, '#ffe08a')" />
          </TresMesh>
          <!-- ウェイトボックス -->
          <TresMesh :position="[0, -0.1, Math.sign(x) * weightOffset]">
            <TresBoxGeometry :args="[gateThickness * 0.2, gateThickness * 0.9, gateThickness * 2.8]" />
            <TresMeshLambertMaterial v-bind="material(poleYellow, '#ffe08a')" />
          </TresMesh>
          <!-- 黒ストライプ -->
          <TresMesh
            v-for="distance in gateStripes"
            :key="`gate-stripe-${distance}`"
            :position="[0, 0, Math.sign(x) * distance]"
          >
            <TresBoxGeometry :args="[gateThickness * 1.02, gateThickness * 1.02, gateStripeLen]" />
            <TresMeshLambertMaterial v-bind="material(poleBlack, '#6b6b6b')" />
          </TresMesh>
        </TresGroup>
      </TresGroup>
    </TresGroup>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useLoop } from "@tresjs/core";
import { MathUtils } from "three";
import { CROSSING_POLE_OFFSET, RAIL_STRAIGHT_HALF_LENGTH } from "../../constants/rail";
import { LAMP_GLOW } from "./lampGlow";
import type { TracksideLayout } from "../../geometry";
import type { Vec3 } from "../../types/common";

const props = withDefaults(
  defineProps<{
    position: Vec3;
    rotation?: Vec3;
    ghost?: boolean;
    /** 両側の形（隣に線路があるとき、柱・遮断機をずらす・出さない）。省略すると両側とも標準の位置 */
    layout?: TracksideLayout;
    poleHeight?: number;
    poleRadius?: number;
    gateLength?: number;
    gateThickness?: number;
    /** 列車が近づいているとき、2つの赤色灯のうち光っているほう（省略すると両方消灯し、遮断機を上げる） */
    flash?: 0 | 1;
    /**
     * コンポーネント全体のスケール。1で等倍。
     * 既定で約2/3（以前の表示の2倍）。
     */
    scale?: number;
  }>(),
  {
    rotation: () => [0, 0, 0],
    ghost: false,
    poleHeight: 1.6,
    poleRadius: 0.06,
    gateLength: 2.2,
    gateThickness: 0.1,
    scale: 2 / 3,
  },
);

// 色
const poleYellow = "#ffd04a";
const poleBlack = "#333333";
/** ゴーストは半透明にし、ghostColor があればその色にする */
const material = (color: string, ghostColor = color) =>
  props.ghost ? { color: ghostColor, transparent: true, opacity: 0.35 } : { color, transparent: false, opacity: 1 };

/**
 * 設備を立てる場所（線路をはさんで対角の2か所。隣の踏切に任せて出さない側は除く）
 * layout の shifts は [-Z 側, +Z 側]。赤色灯と遮断桿の向きは、x の符号で決まる
 */
const sides = computed(() => {
  const shifts = props.layout?.type === "crossing" ? props.layout.shifts : [0, 0];
  return [
    { key: "+z", x: -RAIL_STRAIGHT_HALF_LENGTH, sign: 1, shift: shifts[1] },
    { key: "-z", x: RAIL_STRAIGHT_HALF_LENGTH, sign: -1, shift: shifts[0] },
  ].flatMap(({ key, x, sign, shift }) =>
    shift === null ? [] : [{ key, x, z: (sign * (CROSSING_POLE_OFFSET + shift)) / props.scale }],
  );
});
const poleLightY = computed(() => props.poleHeight * 0.55);

// 遮断桿: 点滅している間は下ろし、消えたら上げる
const GATE_OPEN_ANGLE = Math.PI / 2 - 0.2;
const GATE_MOVE_TIME = 1.2; // 上げ下げにかかる秒数
const GATE_OFFSET = 0.13; // 上げたときに×印の板や赤色灯と重ならないよう、柱から線路の側へずらす
const gateOpening = ref(props.flash === undefined ? 1 : 0); // 0: 下りている 〜 1: 上がっている
const armAngle = computed(() => GATE_OPEN_ANGLE * MathUtils.smoothstep(gateOpening.value, 0, 1));
useLoop().onBeforeRender(({ delta }) => {
  const target = props.flash === undefined ? 1 : 0;
  if (gateOpening.value === target) return;
  const step = delta / GATE_MOVE_TIME;
  gateOpening.value = target === 1 ? Math.min(1, gateOpening.value + step) : Math.max(0, gateOpening.value - step);
});

// ライトとブラケット
const lightRadius = 0.08;
const lightSpan = 0.36; // ライト間隔（X方向）
const LIGHT_OFF_COLOR = "#8e2626"; // 点滅が分かるよう、消えているときは暗くする
const GLOW_SIZE = 0.7;
const bracketLen = 0.04; // ポールからの張り出し

// 基礎・制御箱・クロスバック
const baseR = 0.16;
const baseH = 0.14;
const controlBoxY = 0.4;

const crossbuckY = computed(() => props.poleHeight * 0.82);
const boardLen = 0.85;
const boardWid = 0.14;
const boardThk = 0.02;
const boardStripeLen = 0.12;
const boardStripeOffsets = computed(() => {
  const n = 4; // 黒ストライプ本数
  const start = -boardLen / 2 + boardStripeLen / 2 + 0.02;
  const pitch = boardStripeLen * 2;
  return Array.from({ length: n }, (_, i) => start + i * pitch);
});

// ポール縞（リングで近似）
const poleSegments = computed(() => {
  const ringH = 0.18;
  const n = Math.ceil(props.poleHeight / ringH);
  const arr = [] as Array<{ i: number; y: number; h: number; isBlack: boolean }>;
  for (let i = 0; i < n; i++) {
    const h = i === n - 1 ? props.poleHeight - ringH * (n - 1) : ringH;
    const y = ringH * i + h / 2; // groundから
    arr.push({ i, y, h, isBlack: i % 2 === 1 });
  }
  return arr;
});

// 遮断桿のストライプ
const gateStripeLen = 0.3;
const stripeStart = 0.35; // 付け根付近は黄色を残す
const weightOffset = 1.05;
/** 付け根からの距離 */
const gateStripes = computed(() => {
  const distances: number[] = [];
  const start = stripeStart + gateStripeLen / 2;
  for (let d = start; d <= props.gateLength - gateStripeLen / 2; d += gateStripeLen * 2) distances.push(d);
  return distances;
});

// スケールしても遮断桿の世界高さを維持するためのローカルY位置
const barrierHeightLocal = (props.poleHeight / 2) * props.scale;
</script>
