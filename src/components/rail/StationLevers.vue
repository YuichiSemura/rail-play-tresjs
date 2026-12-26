<template>
  <!-- ホームごとの「とまれ／すすめ」。3D の列車やレールより優先して押せるよう、DOM のボタンを重ねる -->
  <template v-if="store.gameMode === 'run' && !store.trainPlacement">
    <Html
      v-for="platform in store.stationPlatforms"
      :key="platform.railIds.join()"
      :position="platform.leverPosition"
      center
    >
      <!-- 列車を選ぶ・視点を動かす操作に伝えない -->
      <button
        type="button"
        class="station-lever"
        :class="{ stop: isStop(platform) }"
        :aria-label="`駅: ${isStop(platform) ? 'とまれ。押すと、すすめ' : 'すすめ。押すと、とまれ'}に変わります`"
        @pointerdown.stop
        @click.stop="store.toggleStation(platform)"
      >
        {{ isStop(platform) ? "とまれ" : "すすめ" }}
      </button>
    </Html>
  </template>
</template>

<script setup lang="ts">
import { Html } from "@tresjs/cientos";
import { useGameStore } from "../../stores/game";
import type { StationPlatform } from "../../geometry";

const store = useGameStore();

const isStop = (platform: StationPlatform) => store.stopRailIds.has(platform.railIds[0]);
</script>

<!-- ボタンは Html が別の場所に描くため、scoped にしない -->
<style>
.station-lever {
  min-width: 60px;
  min-height: 32px;
  padding: 0 10px;
  border: 2px solid #fff;
  border-radius: 16px;
  background: #2e7d32;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
}
.station-lever.stop {
  background: #c62828;
}
.station-lever:focus-visible {
  outline: 3px solid #1976d2;
  outline-offset: 2px;
}
</style>
