<template>
  <!-- ゴーストはレイキャスト対象から外し、床へのクリック・ポインタ移動を遮らない -->
  <TresGroup ref="root" @click="onClick" @pointermove="onPointerMove" :pointer-events="ghost ? 'none' : undefined">
    <TresMesh v-if="shape" :geometry="shape.geometry" :position="shape.position" :rotation="shape.rotation">
      <TresMeshLambertMaterial :color="railColor" :transparent="ghost" :opacity="ghost ? 0.35 : 1" :side="2" />
    </TresMesh>

    <RailStation
      v-if="rail.type === 'station'"
      :position="rail.position"
      :rotation="rail.rotation"
      :ghost="ghost"
      :layout="store.tracksideLayouts.get(rail.id)"
    />
    <RailCrossing
      v-else-if="rail.type === 'crossing'"
      :position="rail.position"
      :rotation="rail.rotation"
      :ghost="ghost"
      :flash="!ghost && store.ringingCrossingIds.has(rail.id) ? store.crossingPhase : undefined"
      :layout="store.tracksideLayouts.get(rail.id)"
    />

    <!-- Switch rail: 直線・カーブの2本を重ねて描く。進まない側は灰色にし、進む側を少し上に描いて重なりのちらつきを防ぐ -->
    <TresGroup v-for="path in switchPaths" :key="path.to" :position="[0, path.active ? 0.004 : 0, 0]">
      <RailSegment :rail="path.rail" :ghost="ghost" :inactive="!path.active" />
    </TresGroup>
  </TresGroup>
</template>

<script setup lang="ts">
import type { Rail } from "../../types/rail";
import { computed, shallowRef, watchEffect } from "vue";
import RailStation from "./RailStation.vue";
import RailCrossing from "./RailCrossing.vue";
import { useGameStore } from "../../stores/game";
import { switchPath } from "../../geometry";
import { makeRailShape, type RailShape } from "./railShape";

const props = defineProps<{
  rail: Rail;
  ghost?: boolean;
  /** 分岐レールのうち、今は進まない側 */
  inactive?: boolean;
}>();

const emit = defineEmits<{
  click: [rail: Rail];
  pointermove: [rail: Rail];
}>();

const onClick = () => {
  if (props.ghost) return;
  emit("click", props.rail);
};

const onPointerMove = () => {
  if (props.ghost) return;
  emit("pointermove", props.rail);
};

const store = useGameStore();

const railColor = computed(() => {
  if (props.ghost) return "#6AA0FF";
  // 削除ツールの選択中は、クリックで消えるレールを赤、間を詰めるためにずれるレールをオレンジにする
  if (store.removalPreview.id === props.rail.id) return "#E53935";
  if (store.closedRailIds.has(props.rail.id)) return "#FFB300";
  if (props.inactive) return "#9AA4B8";
  // 駅・踏切ツールの選択中は、変えられるレールを明るくし、クリックで変わるレールを目立たせる
  if (store.convertibleRailIds.has(props.rail.id)) {
    return store.hoveredConversionIds.has(props.rail.id) ? "#FFB300" : "#5CC8FF";
  }
  return "#4169E1";
});

// 分岐レールの2本の通り道（start → end / start → branch）
const switchPaths = computed(() => {
  const rail = props.rail;
  if (rail.type !== "switch") return [];
  const selected = store.switchStates[rail.id] ?? "end";
  return (["end", "branch"] as const).map((to) => ({ to, rail: switchPath(rail, to), active: to === selected }));
});

const shape = shallowRef<RailShape | null>(null);
watchEffect((onCleanup) => {
  const next = props.rail.type === "switch" ? null : makeRailShape(props.rail);
  shape.value = next;
  // 形状が変わったときと、レールが消えたときに破棄する
  onCleanup(() => next?.geometry.dispose());
});
</script>
