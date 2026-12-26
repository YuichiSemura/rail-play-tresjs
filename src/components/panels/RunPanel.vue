<template>
  <v-card-text>
    <!-- 列車を線路に置く操作の途中 -->
    <v-alert v-if="store.trainPlacement" type="info" variant="tonal" density="compact" class="mb-3" :icon="false">
      <div class="mb-2">
        {{ store.trainPlacement.trainId ? "持ち上げた列車" : "新しい列車" }}を置く場所の線路をクリックしてください（スマホは、線路をなぞって離した所に置きます）
      </div>
      <div class="d-flex flex-wrap ga-2">
        <v-btn size="small" variant="outlined" @click="emit('flipPlacement')">
          <v-icon class="mr-1">mdi-swap-horizontal</v-icon>向きを反対に
        </v-btn>
        <v-btn size="small" variant="outlined" @click="store.cancelTrainPlacement()">やめる</v-btn>
      </div>
    </v-alert>

    <TrainSelector class="mb-2" />
    <div class="d-flex flex-wrap ga-2 mb-3">
      <v-btn size="small" variant="tonal" :disabled="!canAdd" @click="store.startAddTrain()">
        <v-icon class="mr-1">mdi-plus</v-icon>列車を足す
      </v-btn>
      <v-btn
        size="small"
        variant="tonal"
        :disabled="store.trains.length <= 1"
        @click="store.removeTrain(train.id)"
      >
        <v-icon class="mr-1">mdi-minus</v-icon>列車{{ train.number }}を外す
      </v-btn>
    </div>
    <div v-if="store.trains.length >= store.maxTrains" class="text-body-small text-medium-emphasis mb-3">
      この線路に置けるのは{{ store.maxTrains }}編成までです
    </div>

    <v-divider class="mb-3" />

    <div class="mb-2" aria-live="polite">列車{{ train.number }}: {{ STATUS_TEXT[train.status] }}</div>

    <v-btn
      :color="train.running ? 'error' : 'success'"
      :disabled="!store.canRunTrain"
      @click="store.setTrainRunning(train, !train.running)"
      block
      class="mb-3"
    >
      <v-icon class="mr-1">{{ train.running ? "mdi-stop" : "mdi-play" }}</v-icon>
      {{ train.running ? "停止" : "走らせる" }}
    </v-btn>

    <v-btn
      color="primary"
      :variant="train.reversing ? 'outlined' : 'flat'"
      :disabled="!store.canRunTrain || isLifted"
      @click="store.toggleReverse(train)"
      block
      class="mb-3"
    >
      <v-icon class="mr-1">mdi-swap-horizontal</v-icon>
      {{ train.reversing ? "逆向きを取り消す" : "逆向きにする" }}
    </v-btn>

    <v-btn
      color="primary"
      variant="tonal"
      :disabled="!store.canRunTrain || train.status !== 'stopped' || isLifted"
      @click="store.liftTrain(train)"
      block
    >
      <v-icon class="mr-1">mdi-cursor-move</v-icon>持ち上げて移動
    </v-btn>
    <div class="text-body-small text-medium-emphasis mt-1 mb-3">
      {{
        train.status === "stopped"
          ? "3D の列車を直接ドラッグしても動かせます"
          : "走っている列車は持ち上げられません。先に「停止」で止めてください"
      }}
    </div>

    <v-btn color="secondary" :disabled="!store.canRunTrain || store.trainPlacement !== null" @click="toggleCameraMode" block class="mb-3">
      <v-icon class="mr-1">{{
        store.cameraMode === "orbit" ? "mdi-train" : store.cameraMode === "front" ? "mdi-camera-enhance" : "mdi-orbit"
      }}</v-icon>
      {{ store.cameraMode === "orbit" ? "先頭カメラ" : store.cameraMode === "front" ? "車両注視" : "自由視点" }}
    </v-btn>

    <v-slider v-model="train.speed" :min="0.1" :max="8.0" :step="0.1" label="速度" />

    <v-divider class="mb-3" />

    <v-btn
      v-if="store.trains.length > 1"
      :color="anyRunning ? 'error' : 'success'"
      variant="outlined"
      :disabled="!store.canRunTrain"
      @click="store.setAllTrainsRunning(!anyRunning)"
      block
      class="mb-3"
    >
      {{ anyRunning ? "すべて停止" : "すべて走らせる" }}
    </v-btn>

    <v-switch v-model="store.stopAtStations" color="success" label="駅に止まる" hide-details density="compact" />
  </v-card-text>
</template>

<script setup lang="ts">
import { computed } from "vue";
import TrainSelector from "./TrainSelector.vue";
import { useGameStore } from "../../stores/game";
import { useCameraController } from "../../composables/useCameraController";
import type { TrainStatus } from "../../types/train";

const emit = defineEmits<{ flipPlacement: [] }>();

const store = useGameStore();
const { toggleCameraMode } = useCameraController();

const STATUS_TEXT: Record<TrainStatus, string> = {
  stopped: "停止中",
  running: "走行中",
  stopping: "止まります…",
  reversing: "止まってから逆向きに走ります…",
  station: "駅に停車中",
  waiting: "ほかの列車を待っています（動かないときは、どれかの列車を逆向きにするか、止めて持ち上げてください）",
};

const train = computed(() => store.selectedTrain);
const isLifted = computed(() => store.trainPlacement?.trainId === train.value.id);
const anyRunning = computed(() => store.trains.some((t) => t.running));
const canAdd = computed(
  () => store.canRunTrain && !store.trainPlacement && store.trains.length < store.maxTrains,
);
</script>
