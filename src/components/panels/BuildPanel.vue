<template>
  <div class="build-panel">
    <!-- 編集: 下をスクロールしても上に残し、いつでも使えるようにする -->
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
        <v-icon>{{ tool.icon }}</v-icon>
        {{ tool.label }}
        <kbd v-if="tool.shortcut" class="key">{{ tool.shortcut }}</kbd>
      </v-btn>
      <v-btn stacked class="edit-btn" variant="outlined" :disabled="!store.canUndo" @click="handleUndo">
        <v-icon>mdi-undo</v-icon>
        元に戻す
        <kbd class="key">Ctrl+Z</kbd>
      </v-btn>
      <v-btn stacked class="edit-btn" variant="outlined" :disabled="!store.canRedo" @click="handleRedo">
        <v-icon>mdi-redo</v-icon>
        やり直す
        <kbd class="key">Ctrl+Y</kbd>
      </v-btn>
    </section>

    <div class="panel build-tools">
      <section v-for="group in TOOL_GROUPS" :key="group.title" class="panel-section">
        <h4 class="panel-heading">{{ group.title }}</h4>
        <div class="panel-row">
          <v-btn
            v-for="tool in group.tools"
            :key="tool.value"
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
        <template v-for="tool in group.tools" :key="tool.value">
          <div v-if="tool.shortcutHint && tool.value === store.selectedTool" class="key-hint panel-note">
            {{ tool.shortcutHint }}
          </div>
        </template>

        <!-- 選んだツールのオプションは、そのツールのグループのすぐ下に出す -->
        <template v-if="group.tools.some((tool) => tool.value === store.selectedTool)">
          <div v-if="store.selectedTool === 'straight'" class="panel-section">
            <v-btn-toggle v-model="store.straightLength" mandatory color="primary" variant="outlined">
              <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH">1</v-btn>
              <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH / 2">1/2</v-btn>
              <v-btn :value="RAIL_STRAIGHT_FULL_LENGTH / 4">1/4</v-btn>
            </v-btn-toggle>
            <v-btn-toggle v-model="store.straightPlacement" mandatory color="primary" variant="outlined">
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
            <div v-if="store.straightPlacement === 'insert'" class="panel-note">
              カーソルに近いつなぎ目にレールを入れ、レールの少ない側をその長さだけずらします（輪の中には入れられません）
            </div>
          </div>

          <div v-if="store.selectedTool === 'curve'" class="panel-section">
            <v-btn-toggle v-model="store.curveRadius" mandatory color="primary" variant="outlined">
              <v-btn :value="RAIL_CURVE_RADIUS">通常</v-btn>
              <v-btn :value="RAIL_DOUBLE_CURVE_RADIUS">複線外側</v-btn>
            </v-btn-toggle>
            <div v-if="store.curveRadius === RAIL_DOUBLE_CURVE_RADIUS" class="panel-note">
              複線の外側に置くカーブです。内側の線路には通常のカーブを置きます
            </div>
          </div>

          <div
            v-if="
              store.selectedTool === 'switch' ||
              store.selectedTool === 'switch-y' ||
              store.selectedTool === 'switch-double'
            "
            class="panel-section"
          >
            <v-btn-toggle v-model="store.switchFacing" mandatory color="primary" variant="outlined">
              <v-btn value="diverge">
                <v-icon>mdi-call-split</v-icon>
                分かれる
              </v-btn>
              <v-btn value="merge">
                <v-icon>mdi-call-merge</v-icon>
                合流する
              </v-btn>
            </v-btn-toggle>
            <div class="panel-note">左右はカーソルのある側で決まります</div>
          </div>

          <div v-if="store.selectedTool === 'u-turn'" class="panel-note">
            複線の端につなぐと、ループを回って隣の線路へ折り返します。隣の線路がまだなければ、カーソルのある側に折り返します
          </div>

          <div v-if="store.selectedTool === 'building'" class="panel-section">
            <div class="panel-row">
              <v-btn
                v-for="choice in BUILDING_CHOICES"
                :key="choice.value"
                :color="store.buildingChoice === choice.value ? 'primary' : undefined"
                :variant="store.buildingChoice === choice.value ? 'tonal' : 'outlined'"
                :aria-pressed="store.buildingChoice === choice.value"
                @click="store.buildingChoice = choice.value"
              >
                <v-icon>{{ choice.icon }}</v-icon>
                {{ choice.label }}
              </v-btn>
            </div>
            <div class="panel-note">
              正面の向きは、置く前に R / E キーで変えられます。運転モードで夕方か夜にすると、窓に明かりがつきます
            </div>
          </div>

          <div v-if="store.selectedTool === 'lamp'" class="panel-note">
            腕の向きは、置く前に R / E キーで変えられます。運転モードで夕方か夜にすると、足元を照らします
          </div>

          <div v-if="store.selectedTool === 'ferris-wheel'" class="panel-note">
            正面の向きは、置く前に R / E キーで変えられます。運転モードで夕方か夜にすると、色を変えながら光ります
          </div>

          <div v-if="store.selectedTool === 'station' || store.selectedTool === 'crossing'" class="panel-note">
            明るい色の直線レールをクリックすると{{
              store.selectedTool === "station" ? "駅" : "踏切"
            }}に変わります。もう一度クリックすると直線に戻ります
          </div>
        </template>
      </section>

      <section class="panel-section">
        <v-alert v-if="store.isRailsLocked" type="success" density="compact"> 周回線路が完成！ </v-alert>
        <v-alert v-else-if="store.rails.length > 0" type="info" density="compact">
          線路: {{ store.rails.length }}本配置済み
        </v-alert>

        <v-btn color="warning" @click="clearAllRails()" :disabled="isEmpty" block>
          <v-icon>mdi-delete-sweep</v-icon>
          すべてクリア
        </v-btn>
      </section>

      <!-- 線路づくりに直接関係しないもの -->
      <v-expansion-panels multiple flat variant="accordion">
        <v-expansion-panel title="プリセット線路">
          <v-expansion-panel-text>
            <div class="panel-grid">
              <v-btn color="secondary" @click="createOvalPreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-ellipse-outline</v-icon>
                オーバル
              </v-btn>
              <v-btn color="secondary" @click="createSCurvePreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-axis-z-rotate-clockwise</v-icon>
                S字
              </v-btn>
              <v-btn color="secondary" @click="createSlopeUpDownCurvesPreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-trending-up</v-icon>
                スロープ
              </v-btn>
              <v-btn color="secondary" @click="loadCurveSlopePreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-file-document-outline</v-icon>
                曲線スロープ
              </v-btn>
              <v-btn color="secondary" @click="createJunctionStationPreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-source-branch</v-icon>
                分岐駅と高架
              </v-btn>
              <v-btn color="secondary" @click="createDoubleTrackPreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-arrow-u-down-left</v-icon>
                複線とUターン
              </v-btn>
              <v-btn color="secondary" @click="loadNightCityPreset()" :disabled="store.rails.length > 0">
                <v-icon>mdi-city-variant</v-icon>
                夜景の街
              </v-btn>
            </div>
          </v-expansion-panel-text>
        </v-expansion-panel>
        <v-expansion-panel title="タイトル・保存・復元">
          <v-expansion-panel-text>
            <section class="panel-section">
              <v-text-field
                v-model="store.currentTitle"
                label="作成中の線路にタイトルを設定"
                placeholder="例: 山手線、中央線、私の線路..."
                clearable
              />
              <div class="panel-note">※ タイトルは保存時に記録され、復元時に表示されます</div>
            </section>

            <section class="panel-section">
              <h4 class="panel-heading">自動保存状況</h4>
              <div v-if="storage.infos.auto" class="panel-note">
                最終自動保存: {{ new Date(storage.infos.auto.timestamp).toLocaleString() }}<br>
                線路{{ storage.infos.auto.railsCount }}本、木{{ storage.infos.auto.treesCount }}本、ビル{{
                  storage.infos.auto.buildingsCount
                }}本、街灯{{ storage.infos.auto.lampsCount }}本、観覧車{{
                  storage.infos.auto.ferrisWheelsCount
                }}基、橋脚{{ storage.infos.auto.piersCount }}本<template v-if="storage.infos.auto.trainsCount > 0"
                  >、列車{{ storage.infos.auto.trainsCount }}編成</template
                >
              </div>
              <div v-else class="panel-note">まだ自動保存されていません</div>
            </section>

            <section class="panel-section">
              <h4 class="panel-heading">手動保存・復元</h4>
              <div class="panel-grid">
                <v-btn color="success" @click="handleSaveManual(1)" :disabled="isEmpty">
                  <v-icon>mdi-content-save</v-icon>
                  保存1
                </v-btn>
                <v-btn color="success" @click="handleSaveManual(2)" :disabled="isEmpty">
                  <v-icon>mdi-content-save</v-icon>
                  保存2
                </v-btn>
                <v-btn color="warning" @click="handleLoadManual(1)" :disabled="!storage.has(1)">
                  <v-icon>mdi-upload</v-icon>
                  復元1
                </v-btn>
                <v-btn color="warning" @click="handleLoadManual(2)" :disabled="!storage.has(2)">
                  <v-icon>mdi-upload</v-icon>
                  復元2
                </v-btn>
              </div>
              <div v-if="manualSaveInfo1" class="panel-note">
                保存1: {{ new Date(manualSaveInfo1.timestamp).toLocaleString() }}
                <span v-if="manualSaveInfo1.title">"{{ manualSaveInfo1.title }}"</span>
                (線路{{ manualSaveInfo1.railsCount }}本)
              </div>
              <div v-if="manualSaveInfo2" class="panel-note">
                保存2: {{ new Date(manualSaveInfo2.timestamp).toLocaleString() }}
                <span v-if="manualSaveInfo2.title">"{{ manualSaveInfo2.title }}"</span>
                (線路{{ manualSaveInfo2.railsCount }}本)
              </div>
            </section>
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useGameStore } from "../../stores/game";
import type { BuildingKind, ToolType } from "../../types/gameObjects";
import { BUILDING_KINDS } from "../../constants/scenery";
import { countObjects } from "../../stores/storage";
import { useUndoRedo } from "../../composables/useUndoRedo";
import { usePresets } from "../../composables/usePresets";
import { useSaveLoad } from "../../composables/useSaveLoad";
import { RAIL_CURVE_RADIUS, RAIL_DOUBLE_CURVE_RADIUS, RAIL_STRAIGHT_FULL_LENGTH } from "../../constants/rail";

type Tool = {
  value: ToolType;
  label: string;
  icon: string;
  shortcut?: string;
  /** 選択中だけ出す、Ctrl / Shift の説明 */
  shortcutHint?: string;
};
type ToolGroup = {
  title: string;
  /** 新しいレールを置くグループ（周回完成後は使えない） */
  placesRail: boolean;
  tools: Tool[];
};

const EDIT_TOOLS: Tool[] = [
  { value: "none", label: "選択解除", icon: "mdi-cursor-default", shortcut: "Esc" },
  { value: "delete", label: "削除", icon: "mdi-delete", shortcut: "D" },
];

const TOOL_GROUPS: ToolGroup[] = [
  {
    title: "線路",
    placesRail: true,
    tools: [
      { value: "straight", label: "直線", icon: "mdi-minus", shortcut: "S", shortcutHint: "Ctrl: 直線 ⇔ スロープ" },
      {
        value: "curve",
        label: "カーブ",
        icon: "mdi-rotate-right",
        shortcut: "C",
        shortcutHint: "Ctrl: カーブ ⇔ 曲線スロープ / Shift: 通常 ⇔ 複線外側",
      },
      { value: "slope", label: "スロープ", icon: "mdi-trending-up", shortcutHint: "Ctrl: 直線 ⇔ スロープ" },
      {
        value: "curve-slope-up",
        label: "曲線スロープ（上り）",
        icon: "mdi-elevation-rise",
        shortcutHint: "Ctrl: カーブ ⇔ 曲線スロープ / Shift: 上り ⇔ 下り",
      },
      {
        value: "curve-slope-down",
        label: "曲線スロープ（下り）",
        icon: "mdi-elevation-decline",
        shortcutHint: "Ctrl: カーブ ⇔ 曲線スロープ / Shift: 上り ⇔ 下り",
      },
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
      { value: "lamp", label: "街灯", icon: "mdi-outdoor-lamp" },
      { value: "ferris-wheel", label: "観覧車", icon: "mdi-ferris-wheel" },
      { value: "pier", label: "橋脚", icon: "mdi-pillar" },
    ],
  },
];

const BUILDING_CHOICES: { value: BuildingKind | "random"; label: string; icon: string }[] = [
  { value: "random", label: "おまかせ", icon: "mdi-dice-multiple" },
  ...(Object.keys(BUILDING_KINDS) as BuildingKind[]).map((value) => ({ value, ...BUILDING_KINDS[value] })),
];

const store = useGameStore();

const { handleUndo, handleRedo } = useUndoRedo();
const {
  createOvalPreset,
  createSCurvePreset,
  createSlopeUpDownCurvesPreset,
  createJunctionStationPreset,
  createDoubleTrackPreset,
  loadCurveSlopePreset,
  loadNightCityPreset,
} = usePresets();
const { storage, clearAllRails, handleSaveManual, handleLoadManual } = useSaveLoad();

const isEmpty = computed(() => countObjects(store) === 0);
const manualSaveInfo1 = computed(() => storage.getInfo(1));
const manualSaveInfo2 = computed(() => storage.getInfo(2));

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
/* 編集ボタンは固定し、その下だけをスクロールさせる */
.build-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.edit-bar {
  flex: none;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--item-gap);
  padding: 12px var(--panel-gap);
  border-bottom: 1px solid rgba(0, 0, 0, 0.12);
}

.build-tools {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.edit-btn.v-btn {
  height: 60px;
  padding: 0 2px;
  font-size: 12px;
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

/* スマホではサイドバー全体がスクロールするので、編集ボタンは上に貼り付ける */
@media (max-width: 767.98px) {
  .build-panel {
    display: block;
  }

  .edit-bar {
    position: sticky;
    top: 0;
    z-index: 2; /* 下を流れるボタンより前面 */
    background: #f7fbf7; /* サイドバー（白 95%）に芝生が透けた色。下を流れるボタンは透かさない */
  }

  .build-tools {
    overflow: visible;
  }
}
</style>
