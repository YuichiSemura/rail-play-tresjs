// テスト用の補助関数
import { createRenderer } from "vue";
import { useRailsGeometry } from "../composables/useRailsGeometry";
import type { Pose } from "../types/common";
import type { Rail } from "../types/rail";

const geometry = useRailsGeometry();

/** 前のレールの終端に、次のレールを順につなぐ */
export const chain = (makers: ((pose: Pose) => Rail)[], start: Pose = { point: [0, 0, 0], theta: 0 }): Rail[] => {
  let pose = start;
  return makers.map((make) => {
    const rail = make(pose);
    pose = geometry.poseFromRailEnd(rail);
    return rail;
  });
};

export const repeat = <T>(n: number, value: T): T[] => Array.from({ length: n }, () => value);

/** onUnmounted を使う composable を、画面を描かないコンポーネントの中で動かす */
export const withSetup = <T>(composable: () => T): { result: T; unmount: () => void } => {
  type Node = { parent: Node | null };
  const node = (): Node => ({ parent: null });
  const { createApp } = createRenderer<Node, Node>({
    createElement: node,
    createText: node,
    createComment: node,
    insert: (el, parent) => {
      el.parent = parent;
    },
    remove: () => {},
    patchProp: () => {},
    setText: () => {},
    setElementText: () => {},
    parentNode: (el) => el.parent,
    nextSibling: () => null,
  });
  let result: T | undefined;
  const app = createApp({
    setup() {
      result = composable();
      return () => null;
    },
  });
  app.mount(node());
  return { result: result as T, unmount: () => app.unmount() };
};
