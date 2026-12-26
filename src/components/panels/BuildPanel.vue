<template>
  <v-card-text class="build-panel">
    <!-- 編集: スクロールしても上に残し、いつでも使えるようにする -->
    <section class="edit-bar" aria-label="編集">
      <v-btn
        v-for="tool in EDIT_TOOLS"
        :key="tool.value"
        stacked
        class="edit-btn"
        :color="store.selectedTool === tool.value ? 'primary' : undefined"
        :variant="store.selectedTool === tool.value ? 'elevated' : 'outlined'"
        :aria-pressed="store.selectedTool === tool.value"
        @click="store.selectedTool = tool.value"
      >
        <v-icon size="small">{{ tool.icon }}</v-icon>
        {{ tool.label }}
        <kbd v-if="tool.shortcut" class="key">{{ tool.shortcut }}</kbd>
      </v-btn>
      <v-btn stacked class="edit-btn" color="info" :disabled="!store.canUndo" @click="handleUndo">
        <v-icon size="small">mdi-undo</v-icon>
        元に戻す
        <kbd class="key">Ctrl+Z</kbd>
      </v-btn>
      <v-btn stacked class="edit-btn" color="info" :disabled="!store.canRedo" @click="handleRedo">
        <v-icon size="small">mdi-redo</v-icon>
        やり直す
        <kbd class="key">Ctrl+Y</kbd>
      </v-btn>
    </section>

    <section v-for="group in TOOL_GROUPS" :key="group.title" class="mt-3">
      <h4 class="text-body-medium font-weight-bold mb-1">{{ group.title }}</h4>
      <div class="d-flex flex-wrap tool-list">
        <v-btn
          v-for="tool in group.tools"
          :key="tool.value"
          class="tool-btn"
          :color="store.selectedTool === tool.value ? 'primary' : undefined"
          :variant="store.selectedTool === tool.value ? 'elevated' : 'outlined'"
          :aria-pressed="store.selectedTool === tool.value"
          :disabled="group.placesRail && store.isRailsLocked"
          @click="store.selectedTool = tool.value"
        >
          <v-icon>{{ tool.icon }}</v-icon>
          {{ tool.label }}
          <kbd v-if="tool.shortcut" class="key">{{ tool.shortcut }}</kbd>
        </v-btn>
      </div>
      <div v-if="group.shortcutHint" class="key-hint text-body-small text-medium-emphasis mt-1">
        {{ group.shortcutHint }}
      </div>

      <!-- 選んだツールのオプションは、そのツールのグループのすぐ下に出す -->
      <template v-if="group.tools.some((tool) => tool.value === store.selectedTool)">
        <div v-if="store.selectedTool === 'straight'" class="mt-2">
          <v-btn-toggle
            v-model="store.straightLength"
            mandatory
            density="comfortable"
            color="primary"
            variant="outlined"
          >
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
              <kbd class="key">I</kbd>
            </v-btn>
          </v-btn-toggle>
          <div v-if="store.straightPlacement === 'insert'" class="text-body-small text-medium-emphasis mt-1">
            カーソルに近いつなぎ目にレールを入れ、レールの少ない側をその長さだけずらします（輪の中には入れられません）
          </div>
        </div>

        <div v-if="store.selectedTool === 'curve'" class="mt-2">
          <v-btn-toggle v-model="store.curveRadius" mandatory density="comfortable" color="primary" variant="outlined">
            <v-btn :value="RAIL_CURVE_RADIUS">通常</v-btn>
            <v-btn :value="RAIL_DOUBLE_CURVE_RADIUS">複線外側</v-btn>
          </v-btn-toggle>
          <div v-if="store.curveRadius === RAIL_DOUBLE_CURVE_RADIUS" class="text-body-small text-medium-emphasis mt-1">
            複線の外側に置くカーブです。内側の線路には通常のカーブを置きます
          </div>
        </div>

        <div
          v-if="
            store.selectedTool === 'switch' ||
            store.selectedTool === 'switch-y' ||
            store.selectedTool === 'switch-double'
          "
          class="mt-2"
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

        <div v-if="store.selectedTool === 'u-turn'" class="mt-2 text-body-small text-medium-emphasis">
          複線の端につなぐと、ループを回って隣の線路へ折り返します。隣の線路がまだなければ、カーソルのある側に折り返します
        </div>

        <div
          v-if="store.selectedTool === 'station' || store.selectedTool === 'crossing'"
          class="mt-2 text-body-small text-medium-emphasis"
        >
          明るい色の直線レールをクリックすると{{
            store.selectedTool === "station" ? "駅" : "踏切"
          }}に変わります。もう一度クリックすると直線に戻ります
        </div>
      </template>
    </section>

    <v-alert v-if="store.isRailsLocked" type="success" density="compact" class="mt-4"> 周回線路が完成！ </v-alert>
    <v-alert v-else-if="store.rails.length > 0" type="info" density="compact" class="mt-4">
      線路: {{ store.rails.length }}本配置済み
    </v-alert>

    <v-btn color="warning" @click="clearAllRails()" :disabled="isEmpty" block>
      <v-icon>mdi-delete-sweep</v-icon>
      すべてクリア
    </v-btn>

    <!-- 線路づくりに直接関係しないもの -->
    <v-expansion-panels multiple variant="accordion" class="mt-4">
      <v-expansion-panel title="プリセット線路">
        <v-expansion-panel-text>
          <v-row density="compact" class="pa-2">
            <v-col cols="6">
              <v-btn
                color="secondary"
                @click="createOvalPreset()"
                :disabled="store.rails.length > 0"
                block
                class="mb-2"
              >
                <v-icon size="small">mdi-ellipse-outline</v-icon>
                <span class="text-body-small">オーバル</span>
              </v-btn>
            </v-col>
            <v-col cols="6">
              <v-btn
                color="secondary"
                @click="createSCurvePreset()"
                :disabled="store.rails.length > 0"
                block
                class="mb-2"
              >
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
              <v-btn
                color="secondary"
                @click="loadCurveSlopePreset()"
                :disabled="store.rails.length > 0"
                block
                class="mb-2"
              >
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
            <v-col cols="6">
              <v-btn
                color="secondary"
                @click="createDoubleTrackPreset()"
                :disabled="store.rails.length > 0"
                block
                class="mb-2"
              >
                <v-icon size="small">mdi-arrow-u-down-left</v-icon>
                <span class="text-body-small">複線とUターン</span>
              </v-btn>
            </v-col>
          </v-row>
        </v-expansion-panel-text>
      </v-expansion-panel>
      <v-expansion-panel title="タイトル・保存・復元">
        <v-expansion-panel-text>
          <v-text-field
            v-model="store.currentTitle"
            label="作成中の線路にタイトルを設定"
            placeholder="例: 山手線、中央線、私の線路..."
            density="comfortable"
            variant="outlined"
            class="mb-2"
            clearable
            hide-details
          />
          <div class="text-body-small text-medium-emphasis mb-2">
            ※ タイトルは保存時に記録され、復元時に表示されます
          </div>

          <v-card-subtitle>自動保存状況</v-card-subtitle>
          <v-row density="compact" class="pa-2">
            <v-col cols="12">
              <div v-if="store.saveDataInfo" class="text-body-small text-medium-emphasis mx-2">
                最終自動保存: {{ new Date(store.saveDataInfo.timestamp).toLocaleString() }}<br>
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
              <v-btn color="success" @click="handleSaveManual1()" :disabled="isEmpty" block class="mb-2">
                <v-icon size="small">mdi-content-save</v-icon>
                <span class="text-body-small">保存1</span>
              </v-btn>
            </v-col>
            <v-col cols="6">
              <v-btn color="success" @click="handleSaveManual2()" :disabled="isEmpty" block class="mb-2">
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
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
  </v-card-text>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useGameStore } from "../../stores/game";
import type { ToolType } from "../../types/gameObjects";
import { useStorageStore } from "../../stores/storage";
import { useUndoRedo } from "../../composables/useUndoRedo";
import { usePresets } from "../../composables/usePresets";
import { useSaveLoad } from "../../composables/useSaveLoad";
import { RAIL_CURVE_RADIUS, RAIL_DOUBLE_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../../constants/rail";

type Tool = { value: ToolType; label: string; icon: string; shortcut?: string };
type ToolGroup = {
  title: string;
  /** 新しいレールを置くグループ（周回完成後は使えない） */
  placesRail: boolean;
  shortcutHint?: string;
  tools: Tool[];
};

const EDIT_TOOLS: Tool[] = [
  { value: "none", label: "選択解除", icon: "mdi-cursor-default", shortcut: "Esc" },
  { value: "delete", label: "削除", icon: "mdi-delete" },
];

const TOOL_GROUPS: ToolGroup[] = [
  {
    title: "線路",
    placesRail: true,
    shortcutHint: "Ctrl: 平ら ⇔ スロープ / Shift: 曲線スロープの上り ⇔ 下り",
    tools: [
      { value: "straight", label: "直線", icon: "mdi-minus", shortcut: "S" },
      { value: "curve", label: "カーブ", icon: "mdi-rotate-right", shortcut: "C" },
      { value: "slope", label: "スロープ", icon: "mdi-trending-up" },
      { value: "curve-slope-up", label: "曲線スロープ（上り）", icon: "mdi-elevation-rise" },
      { value: "curve-slope-down", label: "曲線スロープ（下り）", icon: "mdi-elevation-decline" },
    ],
  },
  {
    title: "分岐・複線",
    placesRail: true,
    tools: [
      { value: "switch", label: "片開き", icon: "mdi-source-branch" },
      { value: "switch-y", label: "Y字", icon: "mdi-call-split" },
      { value: "switch-double", label: "単線・複線", icon: "mdi-source-fork" },
      { value: "u-turn", label: "Uターン", icon: "mdi-arrow-u-down-left" },
    ],
  },
  {
    title: "線路を変える",
    placesRail: false,
    tools: [
      { value: "station", label: "駅", icon: "mdi-train" },
      { value: "crossing", label: "踏切", icon: "mdi-boom-gate" },
    ],
  },
  {
    title: "景観",
    placesRail: false,
    tools: [
      { value: "tree", label: "木", icon: "mdi-pine-tree" },
      { value: "building", label: "ビル", icon: "mdi-office-building" },
      { value: "pier", label: "橋脚", icon: "mdi-pillar" },
    ],
  },
];

const store = useGameStore();
const storageStore = useStorageStore();

const { handleUndo, handleRedo } = useUndoRedo();
const {
  createOvalPreset,
  createSCurvePreset,
  createSlopeUpDownCurvesPreset,
  createJunctionStationPreset,
  createDoubleTrackPreset,
  loadCurveSlopePreset,
} = usePresets();
const { storage, clearAllRails, handleSaveManual1, handleSaveManual2, handleLoadManual1, handleLoadManual2 } =
  useSaveLoad();

const isEmpty = computed(
  () =>
    store.rails.length === 0 && store.trees.length === 0 && store.buildings.length === 0 && store.piers.length === 0,
);
const manualSaveInfo1 = computed(() => storageStore.getManualInfo1());
const manualSaveInfo2 = computed(() => storageStore.getManualInfo2());

// 周回状態になった時に線路配置ツールが選択されていたら自動的に木に切り替える
watch(
  () => store.isRailsLocked,
  (isLocked) => {
    if (isLocked) {
      if (
        TOOL_GROUPS.some((group) => group.placesRail && group.tools.some((tool) => tool.value === store.selectedTool))
      ) {
        store.selectedTool = "tree";
      }
    }
  },
);
</script>

<style scoped>
.build-panel {
  padding-top: 0;
}

.edit-bar {
  position: sticky;
  top: 0;
  z-index: 2; /* 下を流れるボタンより前面 */
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 8px 0;
  background: #fff;
  border-bottom: 1px solid rgba(0, 0, 0, 0.12);
}

.edit-btn.v-btn {
  min-width: 0;
  height: 60px;
  padding: 0 2px;
  font-size: 12px;
  letter-spacing: 0;
}

.tool-list {
  gap: 6px;
}

.tool-btn.v-btn {
  padding: 0 10px;
  letter-spacing: 0;
}

.key {
  margin-left: 6px;
  padding: 0 4px;
  border: 1px solid currentColor;
  border-radius: 3px;
  font-family: inherit;
  font-size: 10px;
  line-height: 14px;
  opacity: 0.7;
}

.edit-btn .key {
  margin-left: 0;
  border: none;
}

/* キーボードのない端末ではキーの表示を省く */
@media (hover: none) and (pointer: coarse) {
  .key,
  .key-hint {
    display: none;
  }

  .edit-btn.v-btn {
    height: 48px;
  }
}
</style>
