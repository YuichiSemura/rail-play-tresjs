import { computed } from "vue";
import { useGameStore } from "../stores/game";
import { countObjects, useStorageStore, type ManualSlot, type SaveInfo, type SaveSlot } from "../stores/storage";
import type { Rail } from "../types/rail";
import type { GameMode } from "../types/common";
import type { TreeData, BuildingData, FerrisWheelData, LampData, PierData } from "../types/gameObjects";
import type { SavedTrain } from "../types/train";

/** 確認ダイアログは HTML として表示するので、ユーザーが入力した文字はエスケープする */
const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * セーブ/ロード/クリア/自動保存を管理するcomposable
 * ストアの状態を直接参照する
 */
export function useSaveLoad() {
  const store = useGameStore();
  const storage = useStorageStore();

  /** 保存データを読み込んで復元し、結果を通知する */
  const loadGameData = (slot: SaveSlot) => {
    const res = storage.load(slot);
    if (!res.ok) {
      store.showNotification(res.message, "warning");
      return;
    }
    restoreFromSaveData(res.data);
    store.showNotification(`${res.message}（${countObjects(store)}個のオブジェクト）`, "success");
  };

  const clearAllRails = () => {
    store.rails = [];
    store.trees = [];
    store.buildings = [];
    store.lamps = [];
    store.ferrisWheels = [];
    store.piers = [];
    store.currentTitle = "";
    store.isRailsLocked = false;
    store.gameMode = "build";
    store.resetTrains();
    store.incrementTrainKey();
    store.resetGhosts();
    store.resetToOrbit();
    store.clearHistory();
  };

  /** 保存ペイロードを組み立てる共通ヘルパー */
  const buildPayload = () => ({
    title: store.currentTitle || undefined,
    rails: store.rails,
    trees: store.trees,
    buildings: store.buildings,
    lamps: store.lamps,
    ferrisWheels: store.ferrisWheels,
    piers: store.piers,
    gameMode: store.gameMode,
    isRailsLocked: store.isRailsLocked,
    trains: store.captureTrains(),
  });

  /** 保存確認メッセージの組み立て */
  const buildSaveMessage = (slotLabel: string, existingData: SaveInfo | null) => {
    let message = `現在のデータを${slotLabel}に保存しますか？<br><br>`;
    message += "<strong>保存予定のデータ:</strong><br>";
    if (store.currentTitle) {
      message += `・タイトル: "${escapeHtml(store.currentTitle)}"<br>`;
    }
    message += `・線路: ${store.rails.length}本<br>`;
    message += `・木: ${store.trees.length}本<br>`;
    message += `・ビル: ${store.buildings.length}本<br>`;
    message += `・街灯: ${store.lamps.length}本<br>`;
    message += `・観覧車: ${store.ferrisWheels.length}基<br>`;
    message += `・橋脚: ${store.piers.length}本<br>`;
    message += `・列車: ${store.trains.length}編成<br>`;

    if (existingData) {
      message += `<br><strong>既存の${slotLabel}データ（上書きされます）:</strong><br>`;
      message += `・保存日時: ${new Date(existingData.timestamp).toLocaleString()}<br>`;
      if (existingData.title) {
        message += `・タイトル: "${escapeHtml(existingData.title)}"<br>`;
      }
      message += `・線路: ${existingData.railsCount}本、木: ${existingData.treesCount}本、ビル: ${existingData.buildingsCount}本、街灯: ${existingData.lampsCount}本、観覧車: ${existingData.ferrisWheelsCount}基、橋脚: ${existingData.piersCount}本`;
      if (existingData.trainsCount > 0) message += `、列車: ${existingData.trainsCount}編成`;
    }
    return message;
  };

  /** ロード確認メッセージの組み立て */
  const buildLoadMessage = (slotLabel: string, saveInfo: SaveInfo) => {
    let message = `${slotLabel}データを復元しますか？<br><br>`;
    message += "<strong>復元予定のデータ:</strong><br>";
    message += `・保存日時: ${new Date(saveInfo.timestamp).toLocaleString()}<br>`;
    if (saveInfo.title) {
      message += `・タイトル: "${escapeHtml(saveInfo.title)}"<br>`;
    }
    message += `・線路: ${saveInfo.railsCount}本<br>`;
    message += `・木: ${saveInfo.treesCount}本<br>`;
    message += `・ビル: ${saveInfo.buildingsCount}本<br>`;
    message += `・街灯: ${saveInfo.lampsCount}本<br>`;
    message += `・観覧車: ${saveInfo.ferrisWheelsCount}基<br>`;
    message += `・橋脚: ${saveInfo.piersCount}本<br>`;
    if (saveInfo.trainsCount > 0) message += `・列車: ${saveInfo.trainsCount}編成<br>`;

    if (countObjects(store) > 0) {
      message += "<br><strong>現在のデータ（破棄されます）:</strong><br>";
      if (store.currentTitle) {
        message += `・タイトル: "${escapeHtml(store.currentTitle)}"<br>`;
      }
      message += `・線路: ${store.rails.length}本<br>`;
      message += `・木: ${store.trees.length}本<br>`;
      message += `・ビル: ${store.buildings.length}本<br>`;
      message += `・街灯: ${store.lamps.length}本<br>`;
      message += `・観覧車: ${store.ferrisWheels.length}基<br>`;
      message += `・橋脚: ${store.piers.length}本`;
      // 列車を保存する前のデータなら、今の列車が残る
      if (saveInfo.trainsCount > 0) message += `<br>・列車: ${store.trains.length}編成`;
    }
    return message;
  };

  /** ロード後の状態復元共通処理 */
  const restoreFromSaveData = (saveData: {
    rails?: Rail[];
    trees?: TreeData[];
    buildings?: BuildingData[];
    lamps?: LampData[];
    ferrisWheels?: FerrisWheelData[];
    piers?: PierData[];
    gameMode?: string;
    isRailsLocked?: boolean;
    title?: string;
    trains?: SavedTrain[];
  }) => {
    store.rails = (saveData.rails || []) as Rail[];
    store.trees = (saveData.trees || []) as TreeData[];
    store.buildings = (saveData.buildings || []) as BuildingData[];
    store.lamps = saveData.lamps || [];
    store.ferrisWheels = saveData.ferrisWheels || [];
    store.piers = (saveData.piers || []) as PierData[];
    store.gameMode = (saveData.gameMode || "build") as GameMode;
    store.isRailsLocked = saveData.isRailsLocked || false;
    store.currentTitle = saveData.title || "";
    if (saveData.trains?.length) store.restoreTrains(saveData.trains);
    // 完成しているのにロックされていない保存データは、ここでロックして運転モードにする
    store.isLoopComplete();

    store.incrementTrainKey();
    store.resetGhosts();
    store.resetToOrbit();
  };

  const handleSaveManual = (slot: ManualSlot) => {
    if (countObjects(store) === 0) {
      store.showNotification("保存するデータがありません", "warning");
      return;
    }

    const message = buildSaveMessage(`保存${slot}`, storage.getInfo(slot));
    store.showConfirmDialog(`保存${slot}への保存確認`, message, () => {
      const res = storage.save(slot, buildPayload());
      store.showNotification(res.message, res.ok ? "success" : "warning");
    });
  };

  const handleLoadManual = (slot: ManualSlot) => {
    const saveInfo = storage.getInfo(slot);
    if (!saveInfo) {
      store.showNotification(`保存${slot}データが見つかりません`, "warning");
      return;
    }

    const message = buildLoadMessage(`保存${slot}`, saveInfo);
    store.showConfirmDialog(`保存${slot}データの復元確認`, message, () => loadGameData(slot));
  };

  /** 止まっている列車の場所。走っている間は毎フレーム変わるので、自動保存のきっかけにしない */
  const stoppedPositions = computed(() =>
    JSON.stringify(store.trains.map((t) => t.status === "stopped" && store.trainPoses[t.id]?.[0])),
  );

  /** onMounted 内で呼ぶ初期化処理 */
  const initSaveLoad = () => {
    if (storage.has("auto")) {
      loadGameData("auto");
    }

    const getPayload = () => {
      void stoppedPositions.value; // 列車を置いた・止まったときも保存する
      return buildPayload();
    };
    return storage.startAutoSave(getPayload, { debounceMs: 1500, immediate: false });
  };

  return {
    storage,
    clearAllRails,
    handleSaveManual,
    handleLoadManual,
    initSaveLoad,
  };
}
