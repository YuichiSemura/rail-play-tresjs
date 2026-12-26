<template>
  <v-card-text>
    <v-card-subtitle>操作</v-card-subtitle>
    <!-- v-btn-toggle は内部が単行スクロールのため折り返しできず項目が欠けるケースがある。
         v-item-group + v-item + v-btn 構成に置換し、flex-wrap で全項目を表示する。 -->
    <v-item-group v-model="store.selectedTool" mandatory class="d-flex flex-wrap pa-2" style="gap: 8px">
      <v-item value="none" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-cursor-default</v-icon>
          なし
        </v-btn>
      </v-item>
      <v-item value="straight" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-minus</v-icon>
          直線
        </v-btn>
      </v-item>
      <v-item value="curve" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-rotate-right</v-icon>
          カーブ
        </v-btn>
      </v-item>
      <v-item value="slope" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-trending-up</v-icon>
          スロープ
        </v-btn>
      </v-item>
      <v-item value="curve-slope-up" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-elevation-rise</v-icon>
          曲線スロープ（上り）
        </v-btn>
      </v-item>
      <v-item value="curve-slope-down" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-elevation-decline</v-icon>
          曲線スロープ（下り）
        </v-btn>
      </v-item>
      <v-item value="crossing" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-boom-gate</v-icon>
          踏切
        </v-btn>
      </v-item>
      <v-item value="station" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-train</v-icon>
          駅
        </v-btn>
      </v-item>
      <v-item value="switch" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-source-branch</v-icon>
          分岐（片開き）
        </v-btn>
      </v-item>
      <v-item value="switch-y" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-call-split</v-icon>
          分岐（Y字）
        </v-btn>
      </v-item>
      <v-item value="switch-double" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-source-fork</v-icon>
          分岐（単線・複線）
        </v-btn>
      </v-item>
      <v-item value="u-turn" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
          :disabled="store.isRailsLocked"
        >
          <v-icon>mdi-arrow-u-down-left</v-icon>
          Uターン
        </v-btn>
      </v-item>
      <v-item value="tree" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-pine-tree</v-icon>
          木
        </v-btn>
      </v-item>
      <v-item value="building" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-office-building</v-icon>
          ビル
        </v-btn>
      </v-item>
      <v-item value="pier" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-pillar</v-icon>
          橋脚
        </v-btn>
      </v-item>
      <v-item value="delete" v-slot="{ isSelected, toggle }">
        <v-btn
          :color="isSelected ? 'primary' : undefined"
          :variant="isSelected ? 'elevated' : 'outlined'"
          @click="toggle"
        >
          <v-icon>mdi-delete</v-icon>
          削除
        </v-btn>
      </v-item>
    </v-item-group>

    <div v-if="store.selectedTool === 'straight'" class="px-2 pb-2">
      <v-btn-toggle v-model="store.straightLength" mandatory density="comfortable" color="primary" variant="outlined">
        <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH">1</v-btn>
        <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH / 2">1/2</v-btn>
        <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH / 4">1/4</v-btn>
      </v-btn-toggle>
      <v-btn-toggle
        v-model="store.straightPlacement"
        mandatory
        density="comfortable"
        color="primary"
        variant="outlined"
        class="mt-2"
      >
        <v-btn value="extend">
          <v-icon>mdi-arrow-right</v-icon>
          端につなぐ
        </v-btn>
        <v-btn value="insert">
          <v-icon>mdi-arrow-expand-horizontal</v-icon>
          間に挿入
        </v-btn>
      </v-btn-toggle>
      <div v-if="store.straightPlacement === 'insert'" class="text-body-small text-medium-emphasis mt-1">
        カーソルに近いつなぎ目にレールを入れ、レールの少ない側をその長さだけずらします（輪の中には入れられません）
      </div>
    </div>

    <div v-if="store.selectedTool === 'curve'" class="px-2 pb-2">
      <v-btn-toggle v-model="store.curveRadius" mandatory density="comfortable" color="primary" variant="outlined">
        <v-btn :value="RAIL_CURVE_RADIUS">通常</v-btn>
        <v-btn :value="RAIL_DOUBLE_CURVE_RADIUS">複線外側</v-btn>
      </v-btn-toggle>
      <div v-if="store.curveRadius === RAIL_DOUBLE_CURVE_RADIUS" class="text-body-small text-medium-emphasis mt-1">
        複線の外側に置くカーブです。内側の線路には通常のカーブを置きます
      </div>
    </div>

    <div
      v-if="store.selectedTool === 'switch' || store.selectedTool === 'switch-y' || store.selectedTool === 'switch-double'"
      class="px-2 pb-2"
    >
      <v-btn-toggle v-model="store.switchFacing" mandatory density="comfortable" color="primary" variant="outlined">
        <v-btn value="diverge">
          <v-icon>mdi-call-split</v-icon>
          分かれる
        </v-btn>
        <v-btn value="merge">
          <v-icon>mdi-call-merge</v-icon>
          合流する
        </v-btn>
      </v-btn-toggle>
      <div class="text-body-small text-medium-emphasis mt-1">左右はカーソルのある側で決まります</div>
    </div>

    <div v-if="store.selectedTool === 'u-turn'" class="px-2 pb-2 text-body-small text-medium-emphasis">
      複線の端につなぐと、ループを回って隣の線路へ折り返します。隣の線路がまだなければ、カーソルのある側に折り返します
    </div>

    <div
      v-if="store.selectedTool === 'station' || store.selectedTool === 'crossing'"
      class="px-2 pb-2 text-body-small text-medium-emphasis"
    >
      明るい色の直線レールをクリックすると{{ store.selectedTool === "station" ? "駅" : "踏切" }}に変わります。もう一度クリックすると直線に戻ります
    </div>

    <!-- rotate ツール削除 -->

    <v-divider class="my-4" />

    <v-card-subtitle>履歴操作</v-card-subtitle>
    <v-row density="compact" class="pa-2">
      <v-col cols="6">
        <v-btn color="info" @click="handleUndo" :disabled="!store.canUndo" block class="mb-2">
          <v-icon size="small">mdi-undo</v-icon>
          <span class="text-body-small">元に戻す (Ctrl+Z)</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn color="info" @click="handleRedo" :disabled="!store.canRedo" block class="mb-2">
          <v-icon size="small">mdi-redo</v-icon>
          <span class="text-body-small">やり直す (Ctrl+Shift+Z)</span>
        </v-btn>
      </v-col>
    </v-row>

    <v-divider class="my-4" />

    <v-text-field
      v-model="store.currentTitle"
      label="作成中の線路にタイトルを設定"
      placeholder="例: 山手線、中央線、私の線路..."
      density="comfortable"
      variant="outlined"
      class="mx-2 mb-2"
      clearable
      hide-details
    />
    <div class="text-body-small text-medium-emphasis mx-2 mb-2">※ タイトルは保存時に記録され、復元時に表示されます</div>

    <v-alert v-if="store.isRailsLocked" type="success" class="mt-4"> 周回線路が完成！ </v-alert>

    <v-alert v-else-if="store.rails.length > 0" type="info" class="mt-4"> 線路: {{ store.rails.length }}本配置済み </v-alert>

    <v-divider class="my-4" />

    <v-card-subtitle>プリセット線路</v-card-subtitle>
    <v-row density="compact" class="pa-2">
      <v-col cols="6">
        <v-btn color="secondary" @click="createOvalPreset()" :disabled="store.rails.length > 0" block class="mb-2">
          <v-icon size="small">mdi-ellipse-outline</v-icon>
          <span class="text-body-small">オーバル</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn color="secondary" @click="createSCurvePreset()" :disabled="store.rails.length > 0" block class="mb-2">
          <v-icon size="small">mdi-axis-z-rotate-clockwise</v-icon>
          <span class="text-body-small">S字</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn
          color="secondary"
          @click="createSlopeUpDownCurvesPreset()"
          :disabled="store.rails.length > 0"
          block
          class="mb-2"
        >
          <v-icon size="small">mdi-trending-up</v-icon>
          <span class="text-body-small">スロープ</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn color="secondary" @click="loadCurveSlopePreset()" :disabled="store.rails.length > 0" block class="mb-2">
          <v-icon size="small">mdi-file-document-outline</v-icon>
          <span class="text-body-small">曲線スロープ</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn
          color="secondary"
          @click="createJunctionStationPreset()"
          :disabled="store.rails.length > 0"
          block
          class="mb-2"
        >
          <v-icon size="small">mdi-source-branch</v-icon>
          <span class="text-body-small">分岐駅と高架</span>
        </v-btn>
      </v-col>
      <v-col cols="12">
        <v-btn
          color="warning"
          @click="clearAllRails()"
          :disabled="store.rails.length === 0 && store.trees.length === 0 && store.buildings.length === 0 && store.piers.length === 0"
          block
        >
          <v-icon>mdi-delete-sweep</v-icon>
          すべてクリア
        </v-btn>
      </v-col>
    </v-row>

    <v-divider class="my-4" />

    <v-card-subtitle>自動保存状況</v-card-subtitle>
    <v-row density="compact" class="pa-2">
      <v-col cols="12">
        <div v-if="store.saveDataInfo" class="text-body-small text-medium-emphasis mx-2">
          最終自動保存: {{ new Date(store.saveDataInfo.timestamp).toLocaleString() }}<br />
          線路{{ store.saveDataInfo.railsCount }}本、木{{ store.saveDataInfo.treesCount }}本、ビル{{
            store.saveDataInfo.buildingsCount
          }}本、橋脚{{ store.saveDataInfo.piersCount }}本
        </div>
        <div v-else class="text-body-small text-medium-emphasis mx-2">まだ自動保存されていません</div>
      </v-col>
    </v-row>

    <v-card-subtitle>手動保存・復元</v-card-subtitle>
    <v-row density="compact" class="pa-2">
      <v-col cols="6">
        <v-btn
          color="success"
          @click="handleSaveManual1()"
          :disabled="store.rails.length === 0 && store.trees.length === 0 && store.buildings.length === 0 && store.piers.length === 0"
          block
          class="mb-2"
        >
          <v-icon size="small">mdi-content-save</v-icon>
          <span class="text-body-small">保存1</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn
          color="success"
          @click="handleSaveManual2()"
          :disabled="store.rails.length === 0 && store.trees.length === 0 && store.buildings.length === 0 && store.piers.length === 0"
          block
          class="mb-2"
        >
          <v-icon size="small">mdi-content-save</v-icon>
          <span class="text-body-small">保存2</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn color="orange" @click="handleLoadManual1()" :disabled="!storage.hasManual1()" block class="mb-2">
          <v-icon size="small">mdi-upload</v-icon>
          <span class="text-body-small">復元1</span>
        </v-btn>
      </v-col>
      <v-col cols="6">
        <v-btn color="orange" @click="handleLoadManual2()" :disabled="!storage.hasManual2()" block class="mb-2">
          <v-icon size="small">mdi-upload</v-icon>
          <span class="text-body-small">復元2</span>
        </v-btn>
      </v-col>
      <v-col cols="12">
        <div v-if="manualSaveInfo1" class="text-body-small text-medium-emphasis mx-2">
          保存1: {{ new Date(manualSaveInfo1.timestamp).toLocaleString() }}
          <span v-if="manualSaveInfo1.title">"{{ manualSaveInfo1.title }}"</span>
          (線路{{ manualSaveInfo1.railsCount }}本)
        </div>
        <div v-if="manualSaveInfo2" class="text-body-small text-medium-emphasis mx-2">
          保存2: {{ new Date(manualSaveInfo2.timestamp).toLocaleString() }}
          <span v-if="manualSaveInfo2.title">"{{ manualSaveInfo2.title }}"</span>
          (線路{{ manualSaveInfo2.railsCount }}本)
        </div>
      </v-col>
    </v-row>

    <v-divider class="my-4" />
  </v-card-text>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useGameStore } from "../../stores/game";
import { useStorageStore } from "../../stores/storage";
import { useUndoRedo } from "../../composables/useUndoRedo";
import { usePresets } from "../../composables/usePresets";
import { useSaveLoad } from "../../composables/useSaveLoad";
import { RAIL_CURVE_RADIUS, RAIL_DOUBLE_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../../constants/rail";

const store = useGameStore();
const storageStore = useStorageStore();

const { handleUndo, handleRedo } = useUndoRedo();
const {
  createOvalPreset,
  createSCurvePreset,
  createSlopeUpDownCurvesPreset,
  createJunctionStationPreset,
  loadCurveSlopePreset,
} = usePresets();
const {
  storage,
  clearAllRails,
  handleSaveManual1,
  handleSaveManual2,
  handleLoadManual1,
  handleLoadManual2,
} = useSaveLoad();

const manualSaveInfo1 = computed(() => storageStore.getManualInfo1());
const manualSaveInfo2 = computed(() => storageStore.getManualInfo2());

// 周回状態になった時に線路配置ツールが選択されていたら自動的に木に切り替える
watch(
  () => store.isRailsLocked,
  (isLocked) => {
    if (isLocked) {
      const railTools = [
        "straight",
        "curve",
        "slope",
        "curve-slope-up",
        "curve-slope-down",
        "switch",
        "switch-y",
        "switch-double",
        "u-turn",
      ];
      if (railTools.includes(store.selectedTool)) {
        store.selectedTool = "tree";
      }
    }
  }
);
</script>
