<template>
  <div class="panel">
    <!-- 列車を線路に置く操作の途中 -->
    <v-alert v-if="store.trainPlacement" type="info" variant="tonal" density="compact" :icon="false">
      <div class="placement-text">
        {{
          store.trainPlacement.trainId ? "持ち上げた列車" : "新しい列車"
        }}を置く場所の線路をクリックしてください（スマホは、線路をなぞって離した所に置きます）
      </div>
      <div class="panel-row">
        <v-btn variant="outlined" @click="emit('flipPlacement')">
          <v-icon>mdi-swap-horizontal</v-icon>向きを反対に
        </v-btn>
        <v-btn variant="outlined" @click="store.cancelTrainPlacement()">やめる</v-btn>
      </div>
    </v-alert>

    <v-btn-toggle
      v-model="store.timeOfDay"
      mandatory
      divided
      variant="outlined"
      color="primary"
      class="time-toggle"
      aria-label="時間帯"
    >
      <v-btn v-for="t in TIMES_OF_DAY" :key="t.value" :value="t.value" class="flex-grow-1">
        <v-icon>{{ t.icon }}</v-icon>{{ t.label }}
      </v-btn>
    </v-btn-toggle>
    <v-switch
      v-if="store.timeOfDay === 'night'"
      v-model="store.bloomEnabled"
      label="光のにじみ（動きが重いときはオフに）"
      color="primary"
      density="compact"
      hide-details
    />

    <section class="panel-section">
      <div class="d-flex align-center">
        <span class="panel-heading">列車 {{ store.trains.length }} / {{ store.maxTrains }}</span>
        <v-spacer />
        <v-btn variant="tonal" :disabled="!canAdd" @click="store.startAddTrain()">
          <v-icon>mdi-plus</v-icon>足す
        </v-btn>
      </div>
      <div v-if="store.maxTrains < MAX_TRAINS" class="panel-note">
        線路を長くすると、{{ MAX_TRAINS }}編成まで置けます
      </div>

      <!-- 列車ごとの操作。押した列車がカメラと矢印の対象になる -->
      <v-sheet
        v-for="train in store.trains"
        :key="train.id"
        border
        rounded
        class="train-card"
        :class="{ selected: train.id === store.selectedTrain.id }"
        @click="store.selectedTrainId = train.id"
      >
        <div class="d-flex align-center ga-2">
          <span class="train-color" :style="{ background: trainSwatch(train.customization) }" />
          <span class="panel-heading text-no-wrap">列車{{ train.number }}</span>
          <span class="panel-note flex-grow-1" aria-live="polite">
            {{ STATUS_TEXT[train.status] }}
          </span>
          <v-btn
            icon="mdi-close"
            variant="text"
            :disabled="store.trains.length <= 1"
            :aria-label="`列車${train.number}を外す`"
            @click.stop="store.removeTrain(train.id)"
          />
        </div>
        <div v-if="train.status === 'waiting'" class="panel-note">
          動かないときは、どれかの列車を逆向きにするか、止めて持ち上げてください
        </div>
        <div v-if="train.status === 'station'" class="panel-note">
          駅の「とまれ」を押して「すすめ」にすると発車します
        </div>

        <div class="panel-row train-actions">
          <v-btn
            variant="flat"
            :color="train.running ? 'error' : 'success'"
            :disabled="!store.canRunTrain"
            @click="store.setTrainRunning(train, !train.running)"
          >
            <v-icon>{{ train.running ? "mdi-stop" : "mdi-play" }}</v-icon>
            {{ train.running ? "停止" : "走らせる" }}
          </v-btn>
          <v-btn
            color="primary"
            :variant="train.reversing ? 'outlined' : 'tonal'"
            :disabled="!store.canRunTrain || isLifted(train)"
            @click="store.toggleReverse(train)"
          >
            <v-icon>mdi-swap-horizontal</v-icon>
            {{ train.reversing ? "取り消す" : "逆向き" }}
          </v-btn>
          <v-btn
            variant="tonal"
            :disabled="!store.canRunTrain || train.status !== 'stopped' || isLifted(train)"
            @click="store.liftTrain(train)"
          >
            <v-icon>mdi-cursor-move</v-icon>持ち上げる
          </v-btn>
        </div>

        <div class="d-flex align-center">
          <span class="row-label">速度</span>
          <v-slider
            v-model="train.speed"
            :min="0.1"
            :max="8.0"
            :step="0.1"
            class="mx-2"
            :aria-label="`列車${train.number}の速度`"
          />
          <span class="row-value">{{ train.speed.toFixed(1) }}×</span>
        </div>

        <div class="d-flex align-center">
          <span class="row-label">車両</span>
          <v-btn
            icon="mdi-minus"
            variant="tonal"
            class="ml-2"
            :disabled="train.cars <= MIN_CAR_COUNT || isLifted(train)"
            :aria-label="`列車${train.number}の車両を減らす`"
            @click="train.cars--"
          />
          <span class="row-value text-center mx-1">{{ train.cars }}両</span>
          <v-btn
            icon="mdi-plus"
            variant="tonal"
            :disabled="train.cars >= MAX_CAR_COUNT || isLifted(train)"
            :aria-label="`列車${train.number}の車両を増やす`"
            @click="train.cars++"
          />
        </div>
      </v-sheet>
      <div class="panel-note">止まっている列車は、3D の列車をドラッグしても動かせます</div>
      <div v-if="store.stationPlatforms.length > 0" class="panel-note">
        駅の「すすめ」を押すと「とまれ」に変わり、列車がその駅で止まります
      </div>
    </section>

    <v-divider />

    <div class="panel-row">
      <v-btn
        color="secondary"
        :disabled="!store.canRunTrain || store.trainPlacement !== null"
        @click="store.toggleCameraMode()"
      >
        <v-icon>{{
          store.cameraMode === "orbit" ? "mdi-train" : store.cameraMode === "front" ? "mdi-camera-enhance" : "mdi-orbit"
        }}</v-icon>
        {{ store.cameraMode === "orbit" ? "先頭カメラ" : store.cameraMode === "front" ? "車両注視" : "自由視点" }}
      </v-btn>
      <v-btn
        v-if="store.trains.length > 1"
        :color="anyRunning ? 'error' : 'success'"
        variant="outlined"
        :disabled="!store.canRunTrain"
        @click="store.setAllTrainsRunning(!anyRunning)"
      >
        {{ anyRunning ? "すべて停止" : "すべて走らせる" }}
      </v-btn>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useGameStore } from "../../stores/game";
import { MAX_CAR_COUNT, MAX_TRAINS, MIN_CAR_COUNT, trainSwatch } from "../../constants/train";
import { TIMES_OF_DAY } from "../../constants/timeOfDay";
import type { Train, TrainStatus } from "../../types/train";

const emit = defineEmits<{ flipPlacement: [] }>();

const store = useGameStore();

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
.placement-text {
  margin-bottom: var(--item-gap);
}
.time-toggle {
  display: flex;
  width: 100%;
}
.train-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 12px;
  background: transparent;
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
}
.row-value {
  flex: none;
  min-width: 2.8em;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
