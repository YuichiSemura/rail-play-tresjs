import { defineStore } from "pinia";
import { watch } from "vue";
import type { Rail } from "../types/rail";
import type { Vec3, GameMode } from "../types/common";
import type { BuildingData, FerrisWheelData, LampData } from "../types/gameObjects";
import type { SavedTrain } from "../types/train";

export type SaveData = {
  version: string;
  timestamp: number;
  title?: string;
  rails: Rail[];
  trees: Array<{ position: Vec3; rotation?: Vec3 }>;
  buildings: BuildingData[];
  lamps: LampData[];
  ferrisWheels: FerrisWheelData[];
  piers: Array<{ position: Vec3; height?: number; rotation?: Vec3 }>;
  gameMode?: GameMode;
  isRailsLocked?: boolean;
  /** 省略は、列車を保存する前のデータ */
  trains?: SavedTrain[];
};

export type SavePayload = Omit<SaveData, "version" | "timestamp">;

/** 手動保存の番号 */
export type ManualSlot = 1 | 2;
/** 保存先 */
export type SaveSlot = "auto" | ManualSlot;

/** 画面に出す、保存データの情報 */
export type SaveInfo = {
  timestamp: number;
  version: string;
  title?: string;
  railsCount: number;
  treesCount: number;
  buildingsCount: number;
  lampsCount: number;
  ferrisWheelsCount: number;
  piersCount: number;
  trainsCount: number;
};

const SAVE_VERSION = "1.0.0";

/** 保存先ごとの localStorage のキーと、メッセージでの呼び方 */
const SLOTS: Record<SaveSlot, { key: string; saveTarget: string; dataName: string; restoredName: string }> = {
  auto: { key: "rail-play-game-data", saveTarget: "", dataName: "保存データ", restoredName: "ゲームデータ" },
  1: {
    key: "rail-play-game-data-manual-1",
    saveTarget: "保存1に",
    dataName: "保存1データ",
    restoredName: "保存1データ",
  },
  2: {
    key: "rail-play-game-data-manual-2",
    saveTarget: "保存2に",
    dataName: "保存2データ",
    restoredName: "保存2データ",
  },
};

/** 線路・木・ビル・街灯・観覧車・橋脚の合計 */
export const countObjects = (
  data: Pick<SaveData, "rails" | "trees" | "buildings" | "lamps" | "ferrisWheels" | "piers">,
) =>
  data.rails.length +
  data.trees.length +
  data.buildings.length +
  data.lamps.length +
  data.ferrisWheels.length +
  data.piers.length;

const toSaveInfo = (data: SaveData): SaveInfo => ({
  timestamp: data.timestamp,
  version: data.version,
  title: data.title,
  railsCount: data.rails?.length ?? 0,
  treesCount: data.trees?.length ?? 0,
  buildingsCount: data.buildings?.length ?? 0,
  lampsCount: data.lamps?.length ?? 0,
  ferrisWheelsCount: data.ferrisWheels?.length ?? 0,
  piersCount: data.piers?.length ?? 0,
  trainsCount: data.trains?.length ?? 0,
});

export const useStorageStore = defineStore("storage", {
  state: () => ({
    infos: { auto: null, 1: null, 2: null } as Record<SaveSlot, SaveInfo | null>,
  }),
  actions: {
    save(slot: SaveSlot, payload: SavePayload) {
      if (countObjects(payload) === 0) {
        return { ok: false as const, message: "保存するデータがありません" };
      }

      const data: SaveData = { ...payload, version: SAVE_VERSION, timestamp: Date.now() };
      localStorage.setItem(SLOTS[slot].key, JSON.stringify(data));
      this.infos[slot] = toSaveInfo(data);
      return { ok: true as const, message: `ゲームデータを${SLOTS[slot].saveTarget}保存しました`, data };
    },

    load(slot: SaveSlot) {
      const { key, dataName, restoredName } = SLOTS[slot];
      const str = localStorage.getItem(key);
      if (!str) return { ok: false as const, message: `${dataName}が見つかりません` };
      try {
        const data = JSON.parse(str) as SaveData;
        this.infos[slot] = toSaveInfo(data);
        return { ok: true as const, message: `${restoredName}を復元しました`, data };
      } catch (e) {
        console.error(`Failed to parse save data (${key})`, e);
        return { ok: false as const, message: `${dataName}の読み込みに失敗しました` };
      }
    },

    has(slot: SaveSlot) {
      return localStorage.getItem(SLOTS[slot].key) !== null;
    },

    /** 保存データの情報。まだ読んでいなければ localStorage から読む */
    getInfo(slot: SaveSlot) {
      if (!this.infos[slot] && this.has(slot)) this.load(slot);
      return this.infos[slot];
    },

    /**
     * 自動保存を開始します。返された stop() を呼ぶと解除できます。
     * getPayload はリアクティブな参照から保存対象を組み立てて返してください。
     */
    startAutoSave(getPayload: () => SavePayload, opts?: { debounceMs?: number; immediate?: boolean }) {
      const debounceMs = opts?.debounceMs ?? 1500;
      const immediate = opts?.immediate ?? false;

      let timer: number | undefined;
      const schedule = () => {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          try {
            const result = this.save("auto", getPayload());
            console.log("Auto save result:", result.message);
          } catch (e) {
            // ここでは通知しない（UI 側で明示保存時のみ通知）
            console.error("Auto save failed", e);
          }
        }, debounceMs);
      };

      const stop = watch(
        () => getPayload(),
        () => schedule(),
        { deep: true, immediate },
      );

      return { stop };
    },
  },
});
