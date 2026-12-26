<template>
  <v-card-text>
    <!-- 列車を線路に置く操作の途中 -->
    <v-alert v-if="store.trainPlacement" type="info" variant="tonal" density="compact" class="mb-3" :icon="false">
      <div class="mb-2">
        {{
          store.trainPlacement.trainId ? "持ち上げた列車" : "新しい列車"
        }}を置く場所の線路をクリックしてください（スマホは、線路をなぞって離した所に置きます）
      </div>
      <div class="d-flex flex-wrap ga-2">
        <v-btn size="small" variant="outlined" @click="emit('flipPlacement')">
          <v-icon class="mr-1">mdi-swap-horizontal</v-icon>向きを反対に
        </v-btn>
        <v-btn size="small" variant="outlined" @click="store.cancelTrainPlacement()">やめる</v-btn>
      </div>
    </v-alert>

    <div class="d-flex align-center mb-1">
      <span class="font-weight-medium">列車 {{ store.trains.length }} / {{ store.maxTrains }}</span>
      <v-spacer />
      <v-btn size="small" variant="tonal" :disabled="!canAdd" @click="store.startAddTrain()">
        <v-icon start>mdi-plus</v-icon>足す
      </v-btn>
    </div>
    <div v-if="store.maxTrains < MAX_TRAINS" class="text-body-small text-medium-emphasis mb-2">
      線路を長くすると、{{ MAX_TRAINS }}編成まで置けます
    </div>

    <!-- 列車ごとの操作。押した列車がカメラと矢印の対象になる -->
    <v-sheet
      v-for="train in store.trains"
      :key="train.id"
      border
      rounded
      class="train-card pa-2 mb-2"
      :class="{ selected: train.id === store.selectedTrain.id }"
      @click="store.selectedTrainId = train.id"
    >
      <div class="d-flex align-center ga-2">
        <span class="train-color" :style="{ background: train.customization.bodyColor }" />
        <span class="font-weight-medium text-no-wrap">列車{{ train.number }}</span>
        <span class="text-body-small text-medium-emphasis flex-grow-1" aria-live="polite">
          {{ STATUS_TEXT[train.status] }}
        </span>
        <v-btn
          icon="mdi-close"
          size="x-small"
          variant="text"
          :disabled="store.trains.length <= 1"
          :aria-label="`列車${train.number}を外す`"
          @click.stop="store.removeTrain(train.id)"
        />
      </div>
      <div v-if="train.status === 'waiting'" class="text-body-small text-medium-emphasis">
        動かないときは、どれかの列車を逆向きにするか、止めて持ち上げてください
      </div>

      <div class="d-flex flex-wrap ga-1 my-1">
        <v-btn
          size="small"
          variant="flat"
          :color="train.running ? 'error' : 'success'"
          :disabled="!store.canRunTrain"
          @click="store.setTrainRunning(train, !train.running)"
        >
          <v-icon start>{{ train.running ? "mdi-stop" : "mdi-play" }}</v-icon>
          {{ train.running ? "停止" : "走らせる" }}
        </v-btn>
        <v-btn
          size="small"
          color="primary"
          :variant="train.reversing ? 'outlined' : 'tonal'"
          :disabled="!store.canRunTrain || isLifted(train)"
          @click="store.toggleReverse(train)"
        >
          <v-icon start>mdi-swap-horizontal</v-icon>
          {{ train.reversing ? "取り消す" : "逆向き" }}
        </v-btn>
        <v-btn
          size="small"
          variant="tonal"
          :disabled="!store.canRunTrain || train.status !== 'stopped' || isLifted(train)"
          @click="store.liftTrain(train)"
        >
          <v-icon start>mdi-cursor-move</v-icon>持ち上げる
        </v-btn>
      </div>

      <div class="d-flex align-center">
        <span class="row-label">速度</span>
        <v-slider
          v-model="train.speed"
          :min="0.1"
          :max="8.0"
          :step="0.1"
          hide-details
          density="compact"
          class="mx-2"
          :aria-label="`列車${train.number}の速度`"
        />
        <span class="row-value">{{ train.speed.toFixed(1) }}×</span>
      </div>

      <div class="d-flex align-center">
        <span class="row-label">車両</span>
        <v-btn
          icon="mdi-minus"
          size="x-small"
          variant="tonal"
          class="ml-2"
          :disabled="train.cars <= MIN_CAR_COUNT || isLifted(train)"
          :aria-label="`列車${train.number}の車両を減らす`"
          @click="train.cars--"
        />
        <span class="row-value text-center mx-1">{{ train.cars }}両</span>
        <v-btn
          icon="mdi-plus"
          size="x-small"
          variant="tonal"
          :disabled="train.cars >= MAX_CAR_COUNT || isLifted(train)"
          :aria-label="`列車${train.number}の車両を増やす`"
          @click="train.cars++"
        />
      </div>

      <v-switch v-model="train.stopAtStations" color="success" label="駅に止まる" hide-details density="compact" />
    </v-sheet>
    <div class="text-body-small text-medium-emphasis mb-3">止まっている列車は、3D の列車をドラッグしても動かせます</div>

    <v-divider class="mb-3" />

    <div class="d-flex flex-wrap ga-2 mb-2">
      <v-btn
        size="small"
        color="secondary"
        :disabled="!store.canRunTrain || store.trainPlacement !== null"
        @click="toggleCameraMode"
      >
        <v-icon start>{{
          store.cameraMode === "orbit" ? "mdi-train" : store.cameraMode === "front" ? "mdi-camera-enhance" : "mdi-orbit"
        }}</v-icon>
        {{ store.cameraMode === "orbit" ? "先頭カメラ" : store.cameraMode === "front" ? "車両注視" : "自由視点" }}
      </v-btn>
      <v-btn
        v-if="store.trains.length > 1"
        size="small"
        :color="anyRunning ? 'error' : 'success'"
        variant="outlined"
        :disabled="!store.canRunTrain"
        @click="store.setAllTrainsRunning(!anyRunning)"
      >
        {{ anyRunning ? "すべて停止" : "すべて走らせる" }}
      </v-btn>
    </div>
  </v-card-text>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useGameStore } from "../../stores/game";
import { useCameraController } from "../../composables/useCameraController";
import { MAX_CAR_COUNT, MAX_TRAINS, MIN_CAR_COUNT } from "../../constants/train";
import type { Train, TrainStatus } from "../../types/train";

const emit = defineEmits<{ flipPlacement: [] }>();

const store = useGameStore();
const { toggleCameraMode } = useCameraController();

const STATUS_TEXT: Record<TrainStatus, string> = {
  stopped: "停止中",
  running: "走行中",
  stopping: "止まります…",
  reversing: "止まってから逆向きに…",
  station: "駅に停車中",
  waiting: "ほかの列車を待っています",
};

const isLifted = (train: Train) => store.trainPlacement?.trainId === train.id;
const anyRunning = computed(() => store.trains.some((t) => t.running));
const canAdd = computed(() => store.canRunTrain && !store.trainPlacement && store.trains.length < store.maxTrains);
</script>

<style scoped>
.train-card {
  cursor: pointer;
}
.train-card.selected {
  box-shadow: 0 0 0 2px rgb(var(--v-theme-primary));
}
.train-color {
  flex: none;
  width: 14px;
  height: 14px;
  border: 1px solid rgba(0, 0, 0, 0.3);
  border-radius: 50%;
}
.row-label {
  flex: none;
  width: 2.5em;
  font-size: 0.875rem;
}
.row-value {
  flex: none;
  min-width: 2.8em;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
