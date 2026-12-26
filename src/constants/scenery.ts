import type { BuildingData, BuildingKind } from "../types/gameObjects";

/** ビルの種類ごとの、置くときに選ばれる高さと色 */
export const BUILDING_KINDS: Record<
  BuildingKind,
  { label: string; icon: string; heights: number[]; colors: string[] }
> = {
  office: {
    label: "オフィス",
    icon: "mdi-office-building",
    heights: [1.5, 2.1, 2.7],
    colors: ["#7FB3D5", "#85C1E9", "#5DADE2", "#A9CCE3", "#5499C7"],
  },
  apartment: {
    label: "マンション",
    icon: "mdi-home-city",
    heights: [1.5, 1.8, 2.4],
    colors: ["#C98B6B", "#D9B48F", "#B5654A", "#A8B08C", "#C7A7A0"],
  },
  shop: {
    label: "商店",
    icon: "mdi-storefront",
    heights: [0.9, 1.2],
    colors: ["#E53935", "#FB8C00", "#1E88E5", "#43A047", "#D81B60"],
  },
  tower: {
    label: "タワー",
    icon: "mdi-city",
    heights: [3.9, 4.5, 5.1],
    colors: ["#A3B8C8", "#B4B9CC", "#C9C6BE"],
  },
};

const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

export type BuildingStyle = Required<Pick<BuildingData, "kind" | "height" | "color">>;

/** 置くビルの高さと色を選ぶ。種類が random なら、種類も選ぶ */
export const pickBuilding = (choice: BuildingKind | "random"): BuildingStyle => {
  const kind = choice === "random" ? pick(Object.keys(BUILDING_KINDS) as BuildingKind[]) : choice;
  const { heights, colors } = BUILDING_KINDS[kind];
  return { kind, height: pick(heights), color: pick(colors) };
};
