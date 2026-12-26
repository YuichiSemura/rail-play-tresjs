import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { useSaveLoad } from "./useSaveLoad";
import * as g from "../geometry";
import { useGameStore } from "../stores/game";
import { useStorageStore } from "../stores/storage";
import { chain, repeat } from "../testing/helpers";
import type { Pose } from "../types/common";

const straight = (pose: Pose) => g.makeStraight(pose);
const left = (pose: Pose) => g.makeLeftCurve(pose);

const AUTO_KEY = "rail-play-game-data";
const manualKey = (slot: number) => `rail-play-game-data-manual-${slot}`;

let data: Map<string, string>;
let stops: (() => void)[];

/** ページを開いた直後の状態にする（localStorage は残す） */
const openPage = () => {
  setActivePinia(createPinia());
  const store = useGameStore();
  const saveLoad = useSaveLoad();
  stops.push(saveLoad.initSaveLoad().stop);
  return { store, storage: useStorageStore(), saveLoad };
};

/** 変更が自動保存されるまで待つ */
const waitAutoSave = async () => {
  await nextTick();
  vi.advanceTimersByTime(1500);
};

beforeEach(() => {
  data = new Map();
  stops = [];
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  for (const stop of stops) stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("自動保存", () => {
  it("開き直すと、タイトルも含めて元に戻る", async () => {
    const { store } = openPage();
    store.currentTitle = "山手線";
    store.rails = chain([straight, left]);
    store.trees = [{ position: [3, 0, 3] }];
    store.buildings = [{ position: [5, 0, 5], height: 1.8 }];
    store.piers = [{ position: [1, 0, 1] }];
    store.lamps = [{ position: [2, 0, 2], rotation: [0, Math.PI, 0] }];
    store.ferrisWheels = [{ position: [8, 0, 8], rotation: [0, Math.PI / 2, 0] }];
    await waitAutoSave();
    const saved = JSON.parse(JSON.stringify(store.getCurrentState()));

    const reopened = openPage().store;
    expect(reopened.getCurrentState()).toEqual(saved);
    expect(reopened.currentTitle).toBe("山手線");
    expect(reopened.snackbarText).toBe("ゲームデータを復元しました（7個のオブジェクト）");
  });

  it("保存すると、画面に出す情報も更新される", async () => {
    const { store, storage } = openPage();
    expect(storage.infos.auto).toBeNull();
    store.trees = [{ position: [3, 0, 3] }];
    await waitAutoSave();
    expect(storage.infos.auto).toMatchObject({ treesCount: 1, railsCount: 0 });
    store.trees.push({ position: [4, 0, 4] });
    await waitAutoSave();
    expect(storage.infos.auto).toMatchObject({ treesCount: 2 });
  });

  it("続けて変更しても、落ち着いてから1回だけ保存する", async () => {
    const { store } = openPage();
    for (let i = 0; i < 3; i++) {
      store.trees.push({ position: [i, 0, 0] });
      await nextTick();
      vi.advanceTimersByTime(1000);
    }
    expect(data.has(AUTO_KEY)).toBe(false);
    vi.advanceTimersByTime(500);
    expect(JSON.parse(data.get(AUTO_KEY) ?? "").trees).toHaveLength(3);
  });

  it("壊れたデータがあっても開ける", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    data.set(AUTO_KEY, "{");
    const { store } = openPage();
    expect(store.rails).toEqual([]);
    expect(store.snackbarColor).toBe("warning");
    expect(store.snackbarText).toBe("保存データの読み込みに失敗しました");
    expect(error).toHaveBeenCalled();
  });

  it("街灯と観覧車ができる前のデータも開け、確認画面と自動保存も動く", async () => {
    data.set(AUTO_KEY, JSON.stringify({ version: "1.0.0", timestamp: 1, rails: [], trees: [{ position: [3, 0, 3] }] }));
    const { store, storage } = openPage();
    expect(store.trees).toHaveLength(1);
    expect(store.lamps).toEqual([]);
    expect(store.ferrisWheels).toEqual([]);
    store.lamps.push({ position: [1, 0, 1] });
    await waitAutoSave();
    expect(storage.infos.auto).toMatchObject({ treesCount: 1, lampsCount: 1, ferrisWheelsCount: 0 });
  });

  it("完成しているのにロックされていないデータは、ロックして運転モードで開く", () => {
    const rails = chain([straight, ...repeat(4, left), straight, ...repeat(4, left)]);
    data.set(AUTO_KEY, JSON.stringify({ version: "1.0.0", timestamp: 1, rails, gameMode: "build" }));
    const { store } = openPage();
    expect(store.isRailsLocked).toBe(true);
    expect(store.gameMode).toBe("run");
  });
});

describe("すべてクリア", () => {
  it("タイトルも消す。開き直すと、クリア前の自動保存に戻る", async () => {
    const { store, saveLoad } = openPage();
    store.currentTitle = "山手線";
    store.trees = [{ position: [3, 0, 3] }];
    await waitAutoSave();

    saveLoad.clearAllRails();
    expect(store.trees).toEqual([]);
    expect(store.currentTitle).toBe("");
    await waitAutoSave();

    const reopened = openPage().store;
    expect(reopened.trees).toHaveLength(1);
    expect(reopened.currentTitle).toBe("山手線");
  });
});

describe.each([1, 2] as const)("手動保存 %i", (slot) => {
  const other = slot === 1 ? 2 : 1;
  const save = ({ saveLoad }: ReturnType<typeof openPage>) => saveLoad.handleSaveManual(slot);
  const load = ({ saveLoad }: ReturnType<typeof openPage>) => saveLoad.handleLoadManual(slot);

  it("確認してから保存し、復元できる。もう片方には影響しない", () => {
    const page = openPage();
    const { store } = page;
    store.currentTitle = "中央線";
    store.rails = chain([straight, left]);
    const ids = store.rails.map((r) => r.id);

    save(page);
    expect(data.has(manualKey(slot))).toBe(false); // まだ確認していない
    store.executeConfirmAction();
    expect(data.has(manualKey(slot))).toBe(true);
    expect(data.has(manualKey(other))).toBe(false);

    store.rails = [];
    store.currentTitle = "";
    load(page);
    store.executeConfirmAction();
    expect(store.rails.map((r) => r.id)).toEqual(ids);
    expect(store.currentTitle).toBe("中央線");
  });

  it("何も置いていなければ保存せず、データがなければ復元しない", () => {
    const page = openPage();
    save(page);
    expect(page.store.confirmDialog).toBe(false);
    load(page);
    expect(page.store.confirmDialog).toBe(false);
    expect(page.store.snackbarColor).toBe("warning");
  });

  it("確認画面と通知の文言", () => {
    const page = openPage();
    const { store } = page;
    const savedAt = new Date().toLocaleString();
    store.currentTitle = "中央線";
    store.rails = chain([straight, left]);
    store.trees = [{ position: [3, 0, 3] }];

    save(page);
    expect(store.confirmTitle).toBe(`保存${slot}への保存確認`);
    const saving =
      `現在のデータを保存${slot}に保存しますか？<br><br><strong>保存予定のデータ:</strong><br>` +
      '・タイトル: "中央線"<br>・線路: 2本<br>・木: 1本<br>・ビル: 0本<br>・街灯: 0本<br>・観覧車: 0基<br>・橋脚: 0本<br>';
    expect(store.confirmMessage).toBe(saving);
    store.executeConfirmAction();
    expect(store.snackbarText).toBe(`ゲームデータを保存${slot}に保存しました`);

    save(page);
    expect(store.confirmMessage).toBe(
      `${saving}<br><strong>既存の保存${slot}データ（上書きされます）:</strong><br>` +
        `・保存日時: ${savedAt}<br>・タイトル: "中央線"<br>・線路: 2本、木: 1本、ビル: 0本、街灯: 0本、観覧車: 0基、橋脚: 0本`,
    );

    load(page);
    expect(store.confirmTitle).toBe(`保存${slot}データの復元確認`);
    expect(store.confirmMessage).toBe(
      `保存${slot}データを復元しますか？<br><br><strong>復元予定のデータ:</strong><br>・保存日時: ${savedAt}<br>` +
        '・タイトル: "中央線"<br>・線路: 2本<br>・木: 1本<br>・ビル: 0本<br>・街灯: 0本<br>・観覧車: 0基<br>・橋脚: 0本<br>' +
        "<br><strong>現在のデータ（破棄されます）:</strong><br>" +
        '・タイトル: "中央線"<br>・線路: 2本<br>・木: 1本<br>・ビル: 0本<br>・街灯: 0本<br>・観覧車: 0基<br>・橋脚: 0本',
    );
    store.executeConfirmAction();
    expect(store.snackbarText).toBe(`保存${slot}データを復元しました（3個のオブジェクト）`);
  });

  it("データがない、または壊れているときの通知", () => {
    const page = openPage();
    const { store } = page;
    save(page);
    expect(store.snackbarText).toBe("保存するデータがありません");
    load(page);
    expect(store.snackbarText).toBe(`保存${slot}データが見つかりません`);

    vi.spyOn(console, "error").mockImplementation(() => {});
    store.trees = [{ position: [3, 0, 3] }];
    save(page);
    store.executeConfirmAction();
    load(page);
    data.set(manualKey(slot), "{"); // 確認画面を出している間に壊れた場合
    store.executeConfirmAction();
    expect(store.snackbarText).toBe(`保存${slot}データの読み込みに失敗しました`);
    expect(store.trees).toHaveLength(1);
  });

  it("確認画面では、タイトルを HTML として扱わない", () => {
    const page = openPage();
    const { store } = page;
    store.currentTitle = '<img src="x">';
    store.trees = [{ position: [0, 0, 0] }];
    save(page);
    expect(store.confirmMessage).not.toContain("<img");
    store.executeConfirmAction();
    load(page);
    expect(store.confirmMessage).not.toContain("<img");
    expect(store.confirmMessage).toContain("&lt;img");
  });
});
