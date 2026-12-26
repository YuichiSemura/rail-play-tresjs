<template>
  <TresGroup>
    <!-- レールのつなぎ目: レールより一回り太い濃い色の帯（クリックはレールに通す） -->
    <TresMesh
      v-for="joint in joints"
      :key="joint.key"
      :position="joint.position"
      :rotation="[0, joint.heading, 0]"
      :ref="disableRaycast"
    >
      <TresBoxGeometry :args="[JOINT_LENGTH, JOINT_HEIGHT, JOINT_WIDTH]" />
      <TresMeshLambertMaterial :color="JOINT_COLOR" />
    </TresMesh>
  </TresGroup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import * as THREE from "three";
import { useGameStore } from "../../stores/game";
import { RAIL_HEIGHT, RAIL_THICKNESS } from "../../constants/rail";
import type { Vec3 } from "../../types/common";

const JOINT_LENGTH = 0.08;
const JOINT_HEIGHT = RAIL_HEIGHT + 0.03;
const JOINT_WIDTH = RAIL_THICKNESS + 0.06;
const JOINT_COLOR = "#2B3A67";

// :raycast で渡すと Tres がメソッド呼び出しとして扱うため、オブジェクトに直接設定する
const disableRaycast = (el: unknown) => {
  if (el instanceof THREE.Object3D) el.raycast = () => {};
};

const store = useGameStore();

// つながっているポートの組ごとに1つ（あそびで閉じた結合部は2点の中間に置く）
const joints = computed(() => {
  const { ports, partner } = store.trackGraph;
  return ports.flatMap((port, i) => {
    const j = partner[i];
    if (j < i) return [];
    const other = ports[j].point;
    return [
      {
        key: `${port.rail.id}-${port.side}`,
        position: [
          (port.point[0] + other[0]) / 2,
          (port.point[1] + other[1]) / 2 + RAIL_HEIGHT / 2,
          (port.point[2] + other[2]) / 2,
        ] as Vec3,
        heading: port.heading,
      },
    ];
  });
});
</script>
