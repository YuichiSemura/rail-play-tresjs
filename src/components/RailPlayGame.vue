<template>
  <div class="rail-play-container">
    <!-- 背面100%表示のRailPlayScene -->
    <div class="scene-background">
      <RailPlayScene
        @plane-click="onPlaneClick"
        @plane-pointer-move="onPlanePointerMove"
        @rail-click="onRailClick"
        @rail-pointer-move="onRailPointerMove"
        @tree-click="onTreeClick"
        @building-click="onBuildingClick"
        @lamp-click="onLampClick"
        @ferris-wheel-click="onFerrisWheelClick"
        @pier-click="onPierClick"
        @front-look-move="onFrontLookMove"
        @scene-pointer="onScenePointer"
      />
    </div>

    <!-- 前面オーバーレイのサイドバー。スマホでは画面の下から引き出すシートになり、閉じてもつまみが残る -->
    <div
      v-if="sidebarOpen || isPhone"
      ref="sidebar"
      class="sidebar-overlay"
      :class="{ 'is-closed': !sidebarOpen }"
      :style="sheetStyle"
    >
      <button
        v-if="isPhone"
        type="button"
        class="sheet-handle"
        :aria-expanded="sidebarOpen"
        :aria-label="sidebarOpen ? 'メニューを閉じる' : 'メニューを開く'"
        v-on="handleListeners"
      >
        <span class="sheet-grip" />
        <span v-if="!sidebarOpen" class="sheet-label">メニュー</span>
      </button>
      <v-card class="sidebar-card" :inert="isPhone && !sidebarOpen">
        <div class="sidebar-header">
          <div class="panel-row">
            <v-btn
              v-if="gameMode !== 'customize'"
              :color="gameMode === 'run' ? 'success' : 'primary'"
              @click="toggleGameMode"
              :disabled="gameMode === 'build' && !canRunTrain"
            >
              <v-icon>{{ gameMode === "build" ? "mdi-play" : "mdi-wrench" }}</v-icon>
              {{ gameMode === "build" ? "運転" : "配置" }}
            </v-btn>
            <v-btn color="secondary" @click="toggleCustomizeMode">
              <v-icon>{{ gameMode === "customize" ? "mdi-arrow-left" : "mdi-palette" }}</v-icon>
              {{ gameMode === "customize" ? "戻る" : "カスタム" }}
            </v-btn>
            <v-btn color="info" @click="helpDialog = true">
              <v-icon>mdi-help-circle</v-icon>
              ヘルプ
            </v-btn>
            <v-spacer />
            <v-btn v-if="!isPhone" icon variant="text" @click="sidebarOpen = false" :aria-label="'サイドバーを閉じる'">
              <v-icon>mdi-close</v-icon>
            </v-btn>
          </div>
          <h3 class="sidebar-title">{{ getModeTitle(gameMode) }}</h3>
        </div>

        <div class="sidebar-content">
          <BuildPanel v-if="gameMode === 'build'" />

          <RunPanel v-else-if="gameMode === 'run'" @flip-placement="flipPlacement" />

          <CustomizePanel v-else-if="gameMode === 'customize'" />
        </div>
        <div class="sidebar-footer panel-note">
          ソースコードの参照・バグ報告:
          <a href="https://github.com/YuichiSemura/rail-play-tresjs" target="_blank" rel="noopener"
            >YuichiSemura/rail-play-tresjs</a
          >
        </div>
      </v-card>
    </div>

    <!-- 遊び方説明モーダル -->
    <HelpDialog v-model="helpDialog" />

    <!-- 通知用スナックバー -->
    <v-snackbar v-model="snackbar" :color="snackbarColor" timeout="3000" location="top">
      {{ snackbarText }}
      <template v-slot:actions>
        <v-btn color="white" variant="text" @click="snackbar = false"> 閉じる </v-btn>
      </template>
    </v-snackbar>

    <!-- 確認ダイアログ -->
    <v-dialog v-model="confirmDialog" max-width="500">
      <v-card>
        <v-card-title>{{ confirmTitle }}</v-card-title>
        <v-card-text>
          <div v-html="confirmMessage"></div>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn color="secondary" @click="confirmDialog = false">キャンセル</v-btn>
          <v-btn color="primary" @click="store.executeConfirmAction()">実行</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, watch, onUnmounted, onMounted, useTemplateRef } from "vue";
import { useDisplay } from "vuetify";
import { storeToRefs } from "pinia";
import { useGameStore } from "../stores/game";
import { isFullStraight, canPlaceRail, generatePierCandidates, findNearestPierCandidate } from "../geometry";
import { createRail } from "../composables/createRail";
import { useGhostPreview } from "../composables/useGhostPreview";
import { useTrainRunner } from "../composables/useTrainRunner";
import { useTrainPlacement } from "../composables/useTrainPlacement";
import { useCameraController } from "../composables/useCameraController";
import { useUndoRedo } from "../composables/useUndoRedo";
import { useKeyboardShortcuts } from "../composables/useKeyboardShortcuts";
import { useSaveLoad } from "../composables/useSaveLoad";
import { useSheetDrag } from "../composables/useSheetDrag";
import { hasObjectAt, snapToGrid } from "../utils/math";
import RailPlayScene from "./scene/RailPlayScene.vue";
import BuildPanel from "./panels/BuildPanel.vue";
import RunPanel from "./panels/RunPanel.vue";
import CustomizePanel from "./panels/CustomizePanel.vue";
import type { Rail } from "../types/rail";
import { isRailTool } from "../types/gameObjects";
import type { GameMode, Vec3 } from "../types/common";
import HelpDialog from "./panels/HelpDialog.vue";

const sidebarOpen = defineModel<boolean>("sidebarOpen", { required: true });

// スマホ（下の CSS の max-width: 767.98px と同じ幅）では、つまみで開閉する
const { width } = useDisplay();
const isPhone = computed(() => width.value < 768);
const { sheetStyle, handleListeners } = useSheetDrag(sidebarOpen, useTemplateRef<HTMLElement>("sidebar"));

// ストア
const store = useGameStore();
const {
  rails,
  trees,
  buildings,
  lamps,
  ferrisWheels,
  piers,
  gameMode,
  selectedTool,
  isRailsLocked,
  helpDialog,
  cameraMode,
  snackbar,
  snackbarText,
  snackbarColor,
  confirmDialog,
  confirmTitle,
  confirmMessage,
  canRunTrain,
} = storeToRefs(store);

// クリックイベントの重複処理を防ぐためのデバウンス
let lastClickTime = 0;
const CLICK_DEBOUNCE_MS = 100;

// カメラ制御（composable）
const { handleTrainPose, updateFrontLook } = useCameraController();

interface ClickEvent {
  intersections?: Array<{
    point: { x: number; y: number; z: number };
  }>;
  point?: { x: number; y: number; z: number };
}

// ゴーストプレビューロジック（composable）
const {
  rotatePlacement,
  resetPlacementRotation,
  updateGhost,
  updatePierCandidates,
  updatePointer,
  getPlacementRotation,
} = useGhostPreview();

// 列車走行ロジック（composable）
const trainRunner = useTrainRunner();

// 列車を選ぶ・持ち上げる・線路に置く操作（composable）
const { onScenePointer, flipPlacement, consumedClick } = useTrainPlacement(trainRunner);

// Register train pose callback for camera following
trainRunner.onTrainPose(handleTrainPose);

// 履歴管理（Undo/Redo）
const { saveToHistory } = useUndoRedo();

// キーボードショートカット（composable）
useKeyboardShortcuts({ rotatePlacement, resetPlacementRotation, flipTrainPlacement: flipPlacement });

const addTreeAt = (x: number, z: number) => {
  const px = snapToGrid(x);
  const pz = snapToGrid(z);
  if (!trees.value.some((t) => Math.hypot(t.position[0] - px, t.position[2] - pz) < 0.1)) {
    saveToHistory();
    trees.value.push({ position: [px, 0, pz], rotation: [0, getPlacementRotation(), 0] });
  }
};

const addBuildingAt = (x: number, z: number) => {
  const px = snapToGrid(x);
  const pz = snapToGrid(z);
  if (!hasObjectAt(buildings.value, px, pz)) {
    saveToHistory();
    buildings.value.push({ position: [px, 0, pz], ...store.nextBuilding, rotation: [0, getPlacementRotation(), 0] });
    store.rollNextBuilding();
    updateGhost();
  }
};

const addLampAt = (x: number, z: number) => {
  const px = snapToGrid(x);
  const pz = snapToGrid(z);
  if (!hasObjectAt(lamps.value, px, pz)) {
    saveToHistory();
    lamps.value.push({ position: [px, 0, pz], rotation: [0, getPlacementRotation(), 0] });
    updateGhost();
  }
};

const addFerrisWheelAt = (x: number, z: number) => {
  const px = snapToGrid(x);
  const pz = snapToGrid(z);
  if (!hasObjectAt(ferrisWheels.value, px, pz)) {
    saveToHistory();
    ferrisWheels.value.push({ position: [px, 0, pz], rotation: [0, getPlacementRotation(), 0] });
    updateGhost();
  }
};

const addPierAt = (x: number, z: number) => {
  const candidates = generatePierCandidates(store.correctedRails);
  const clickPos: Vec3 = [x, 0, z];
  const nearestCandidate = findNearestPierCandidate(clickPos, candidates);

  if (!nearestCandidate) {
    store.showNotification("橋脚を配置できる線路接続点が範囲内にありません", "warning");
    return;
  }

  const existing = piers.value.find(
    (p) => Math.hypot(p.position[0] - nearestCandidate.position[0], p.position[2] - nearestCandidate.position[2]) < 0.1,
  );

  if (existing) {
    store.showNotification("この位置には既に橋脚が配置されています", "warning");
    return;
  }

  const pierHeight = Math.max(0.7, nearestCandidate.railHeight);
  saveToHistory();
  piers.value.push({
    position: nearestCandidate.position,
    height: pierHeight,
    rotation: [0, nearestCandidate.rotation, 0],
  });
  store.showNotification("橋脚を配置しました", "success");
};

// 直線レールを駅・踏切に変える（すでに同じ種類なら直線に戻す）。周回が完成した後でもできる
const convertRail = (rail: Rail | null) => {
  if (selectedTool.value !== "station" && selectedTool.value !== "crossing") return;
  if (!rail || !isFullStraight(rail)) {
    store.showNotification(
      `${selectedTool.value === "station" ? "駅" : "踏切"}にできるのは、長さ1の直線レールだけです`,
      "warning",
    );
    return;
  }
  saveToHistory();
  store.convertRail(rail.id, selectedTool.value);
};

// つなぎ目に直線レールを挿入し、片側の線路をずらす
const insertStraightAt = (x: number, z: number) => {
  const plan = store.planStraightInsertion(x, z);
  if ("error" in plan) {
    store.showNotification(plan.error, "warning");
    return;
  }
  const moved = new Map(plan.moved.map((r) => [r.id, r]));
  saveToHistory();
  rails.value = [...rails.value.map((r) => moved.get(r.id) ?? r), plan.inserted];
  piers.value = plan.piers;
  store.isLoopComplete();
  store.notifyLoopCloseIssue();
};

const onPlaneClick = (event: ClickEvent) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "none") return;

  const now = Date.now();
  if (now - lastClickTime < CLICK_DEBOUNCE_MS) {
    return;
  }
  lastClickTime = now;

  const intersect = event.intersections?.[0];
  const pointLike = intersect?.point ?? event.point;
  if (!pointLike) return;

  const point = pointLike;
  updatePointer(point.x, point.z);

  const tool = selectedTool.value;
  if (isRailTool(tool)) {
    if (isRailsLocked.value) {
      store.showNotification(
        "周回線路が完成しています。新しい線路を配置するには「すべてクリア」を実行してください。",
        "warning",
      );
      return;
    }

    if (tool === "straight" && store.straightPlacement === "insert") {
      insertStraightAt(point.x, point.z);
      return;
    }

    const newRail = createRail(store, tool, point.x, point.z);
    if ("error" in newRail) {
      store.showNotification(newRail.error, "warning");
      return;
    }

    if (!canPlaceRail(newRail)) {
      store.showNotification("レールがエリア外に出るため配置できません", "warning");
      return;
    }

    saveToHistory();
    rails.value.push(newRail);
    store.isLoopComplete();
    store.notifyLoopCloseIssue();
    return;
  }
  if (selectedTool.value === "tree") {
    addTreeAt(point.x, point.z);
    return;
  }
  if (selectedTool.value === "building") {
    addBuildingAt(point.x, point.z);
    return;
  }
  if (selectedTool.value === "lamp") {
    addLampAt(point.x, point.z);
    return;
  }
  if (selectedTool.value === "ferris-wheel") {
    addFerrisWheelAt(point.x, point.z);
    return;
  }
  if (selectedTool.value === "pier") {
    addPierAt(point.x, point.z);
    return;
  }
  if (selectedTool.value === "station" || selectedTool.value === "crossing") {
    convertRail(store.nearestConvertibleRail(point.x, point.z));
    return;
  }
};

const onPlanePointerMove = (event: ClickEvent) => {
  const intersect = event.intersections?.[0];
  const pointLike = intersect?.point ?? event.point;
  if (!pointLike) return;
  updatePointer(pointLike.x, pointLike.z);
  store.hoveredRailId = store.nearestConvertibleRail(pointLike.x, pointLike.z)?.id ?? null;
};

const onRailPointerMove = (rail: Rail) => {
  store.hoveredRailId = rail.id;
};

const onRailClick = (rail: Rail) => {
  // 運転中は分岐レールをクリックすると進む向きが切り替わる
  if (gameMode.value === "run" && rail.type === "switch") {
    if (consumedClick()) return; // 列車を持ち上げた・置いたクリック
    store.toggleSwitch(rail.id);
    return;
  }
  if (gameMode.value !== "build") return;

  if (selectedTool.value === "station" || selectedTool.value === "crossing") {
    store.hoveredRailId = rail.id;
    convertRail(rail);
    return;
  }

  if (selectedTool.value === "delete") {
    // 線路が2つに分かれるレールは、間を詰めて1つのままにする（詰められなければ削除しない）
    const plan = store.planRemoval(rail.id);
    if ("error" in plan) {
      store.showNotification(plan.error, "warning");
      return;
    }
    saveToHistory();
    rails.value = plan.rails;
    piers.value = plan.piers;
    if (plan.moved.length === 0) {
      isRailsLocked.value = false;
      return;
    }
    // 間を詰めたあとも周回のままなら、ロックしたままにする
    if (!store.isLoopComplete()) isRailsLocked.value = false;
    store.notifyLoopCloseIssue();
  }
};

const onTreeClick = (index: number) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "delete") {
    saveToHistory();
    trees.value.splice(index, 1);
  }
};

const onBuildingClick = (index: number) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "delete") {
    saveToHistory();
    buildings.value.splice(index, 1);
  }
};

const onLampClick = (index: number) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "delete") {
    saveToHistory();
    lamps.value.splice(index, 1);
  }
};

const onFerrisWheelClick = (index: number) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "delete") {
    saveToHistory();
    ferrisWheels.value.splice(index, 1);
  }
};

const onPierClick = (index: number) => {
  if (gameMode.value !== "build") return;
  if (selectedTool.value === "delete") {
    saveToHistory();
    piers.value.splice(index, 1);
  }
};

const toggleGameMode = () => {
  if (gameMode.value === "build" && canRunTrain.value) {
    gameMode.value = "run";
  } else if (gameMode.value === "run") {
    gameMode.value = "build";
  }
};

// 先頭カメラ視点 微調整ドラッグ
const onFrontLookMove = (dx: number, dy: number) => {
  if (cameraMode.value === "front") updateFrontLook(dx, dy);
};

// セーブ/ロード/クリア（composable）
const { initSaveLoad } = useSaveLoad();

// モード切替とカスタマイズ関数
const getModeTitle = (mode: GameMode) => {
  switch (mode) {
    case "build":
      return "レール配置モード";
    case "run":
      return "運転モード";
    case "customize":
      return "電車カスタマイズモード";
    default:
      return "";
  }
};

// カスタマイズから戻る先（運転中に色を変えても、配置モードに移って列車が止まることがないようにする）
let modeBeforeCustomize: GameMode = "build";
const toggleCustomizeMode = () => {
  if (gameMode.value === "customize") {
    gameMode.value = modeBeforeCustomize === "run" && canRunTrain.value ? "run" : "build";
  } else {
    modeBeforeCustomize = gameMode.value;
    gameMode.value = "customize";
  }
};

// ツールやモード変更、レール本数の変化でプレビューを更新
watch(selectedTool, () => {
  updateGhost();
  updatePierCandidates();
});
watch(gameMode, () => {
  updateGhost();
  updatePierCandidates();
});
watch(
  () => store.switchFacing,
  () => updateGhost(),
);
watch(
  () => store.buildingChoice,
  () => {
    store.rollNextBuilding();
    updateGhost();
  },
);
watch([() => store.straightLength, () => store.straightPlacement, () => store.curveRadius], () => updateGhost());
watch(
  () => rails.value.length,
  () => {
    updateGhost();
    updatePierCandidates();
  },
);

// 運転モード → 配置モードに切り替わったらカメラを自由視点へ戻す
watch(gameMode, (mode, prev) => {
  if (mode === "build" && prev === "run") {
    store.resetToOrbit();
  }
});

onMounted(() => {
  // セーブ/ロード初期化（自動復元＋自動保存開始）
  const { stop } = initSaveLoad();
  onUnmounted(() => stop());
});
</script>

<style scoped>
/* 新しいレイアウト用のスタイル */
.rail-play-container {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.scene-background {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 1;
  background: #e6f4ff; /* 薄い空色 */
}

.sidebar-overlay {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 120; /* ハンバーガーボタン(50) より前面 */
  width: 91.666vw; /* スマホ: 11/12 = 91.666% */
  height: 100vh;
  pointer-events: none; /* カード以外はクリックを透過 */
}

/* タブレット以上で幅を段階的に調整 */
@media (min-width: 768px) {
  .sidebar-overlay {
    width: 50vw; /* タブレット: 6/12 = 50% */
  }
}

@media (min-width: 1024px) {
  .sidebar-overlay {
    width: 33.333vw; /* デスクトップ小: 4/12 = 33.333% */
  }
}

@media (min-width: 1280px) {
  .sidebar-overlay {
    width: 25vw; /* デスクトップ大: 3/12 = 25% (最大) */
  }
}

.sidebar-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  max-height: 100vh;
  pointer-events: all; /* カード内はクリック有効 */
  background: rgba(255, 255, 255, 0.85); /* より透明な背景 */
  backdrop-filter: blur(2px); /* 背景ぼかし効果 */
}

.sidebar-header {
  flex: none;
  padding: 12px 16px 0;
}

.sidebar-title {
  margin-top: 12px;
  font-size: 18px;
  line-height: 24px;
}

.sidebar-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

/* スマホ: 上半分で線路を見ながら置けるよう、画面の下に出す。見出しごとスクロールさせて表示を広く使う */
@media (max-width: 767.98px) {
  .sidebar-overlay {
    --sheet-handle-height: 40px;
    display: flex;
    flex-direction: column;
    top: auto;
    bottom: 0;
    width: 100%;
    height: calc(45dvh + var(--sheet-handle-height));
    transition: transform 0.25s ease-out;
  }

  .sidebar-overlay.is-closed {
    transform: translateY(calc(100% - var(--sheet-handle-height)));
  }

  .sheet-handle {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: var(--sheet-handle-height);
    border: none;
    border-radius: 16px 16px 0 0;
    background: rgba(255, 255, 255, 0.95);
    box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.15);
    pointer-events: all;
    touch-action: none; /* 縦に引いたとき、ページのスクロールや再読み込みにしない */
    user-select: none;
    -webkit-user-select: none;
  }

  .sheet-grip {
    width: 40px;
    height: 5px;
    border-radius: 3px;
    background: rgba(0, 0, 0, 0.35);
  }

  .sheet-label {
    font-size: 13px;
    font-weight: 700;
    line-height: 16px;
  }

  .sidebar-card {
    display: block;
    flex: 1 1 0;
    height: auto;
    min-height: 0;
    max-height: none;
    border-radius: 0;
    box-shadow: none;
    overflow-y: auto;
    background: rgba(255, 255, 255, 0.95);
  }

  .sidebar-content {
    overflow: visible;
  }

  .sidebar-header {
    padding-top: 4px;
  }
}

@media (max-width: 767.98px) and (prefers-reduced-motion: reduce) {
  .sidebar-overlay {
    transition: none;
  }
}

.sidebar-footer {
  flex: 0 0 auto;
  padding: 8px 16px;
  border-top: 1px solid rgba(0, 0, 0, 0.12);
}

.sidebar-footer a {
  color: #1976d2;
  text-decoration: none;
}

.sidebar-footer a:hover {
  text-decoration: underline;
}
</style>
