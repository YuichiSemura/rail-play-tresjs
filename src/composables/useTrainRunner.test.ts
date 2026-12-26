import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { usePresets } from "./usePresets";
import { useRailsGeometry } from "./useRailsGeometry";
import { useTrainRunner } from "./useTrainRunner";
import { useGameStore } from "../stores/game";
import { chain, repeat, withSetup } from "../testing/helpers";
import { CAR_LENGTH_WORLD, CAR_SPACING, TRAIN_GAP } from "../constants/train";
import type { Pose, Vec3 } from "../types/common";
import type { Train } from "../types/train";
import type { Rail, SwitchRail } from "../types/rail";

const g = useRailsGeometry();
const straight = (pose: Pose) => g.makeStraight(pose);
const station = (pose: Pose) => g.makeStation(pose);
const left = (pose: Pose) => g.makeLeftCurve(pose);

const DT = 1 / 60;

let store: ReturnType<typeof useGameStore>;
let runner: ReturnType<typeof useTrainRunner>;
let unmount: () => void;

beforeEach(() => {
  setActivePinia(createPinia());
  store = useGameStore();
  ({ result: runner, unmount } = withSetup(useTrainRunner));
});
afterEach(() => unmount());

const setRails = async (rails: Rail[]) => {
  store.rails = rails;
  store.isLoopComplete();
  await nextTick();
  runner.tick(0); // 列車を線路に置く
};

/** seconds 秒だけ進める。毎フレーム each を呼ぶ */
const run = (seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / DT; i++) {
    runner.tick(DT);
    each?.();
  }
};

const cars = (train: Train): Vec3[] => store.trainPoses[train.id].map((c) => c.position);
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const nearestCars = (a: Train, b: Train) => Math.min(...cars(a).flatMap((p) => cars(b).map((q) => distance(p, q))));

/** 直線4本ずつのオーバル（1周 ≈ 28.6） */
const longOval = () => chain([...repeat(4, straight), ...repeat(4, left), ...repeat(4, straight), ...repeat(4, left)]);
/** 駅2本が連結したオーバル。駅の全体は x = 0 〜 4 */
const stationOval = () => chain([station, station, ...repeat(4, left), straight, straight, ...repeat(4, left)]);

/** x, z に最も近い線路の点に、編成の中央を合わせて置く */
const placeAt = (train: Train, x: number, z: number, flipped = false) => {
  const sample = runner.track.trackSamples.value.reduce((a, b) =>
    distance(b.pose.position, [x, 0, z]) < distance(a.pose.position, [x, 0, z]) ? b : a,
  );
  runner.placeTrain(train.id, runner.track.makeRouteAt(sample, flipped, train.cars));
};

describe("走る・止まる", () => {
  it("走らせると進み、止めると減速して止まる", async () => {
    await setRails(longOval());
    const train = store.selectedTrain;
    const before = cars(train)[0];
    run(1);
    expect(cars(train)[0]).toEqual(before);

    store.setTrainRunning(train, true);
    run(3);
    expect(train.status).toBe("running");
    expect(distance(cars(train)[0], before)).toBeGreaterThan(0.5);

    store.setTrainRunning(train, false);
    runner.tick(DT);
    expect(train.status).toBe("stopping");
    run(3);
    expect(train.status).toBe("stopped");
  });

  it("逆向きにすると、止まってから車両の並びが入れ替わる", async () => {
    await setRails(longOval());
    const train = store.selectedTrain;
    const before = cars(train);
    store.toggleReverse(train);
    runner.tick(DT);
    const after = cars(train);
    expect(train.reversing).toBe(false);
    after.forEach((p, i) => {
      expect(distance(p, before[before.length - 1 - i])).toBeLessThan(1e-6);
    });
  });

  it("配置モードに戻すと、その場で止まる", async () => {
    await setRails(longOval());
    const train = store.selectedTrain;
    store.setTrainRunning(train, true);
    run(3);
    store.gameMode = "build";
    await nextTick();
    expect(train.running).toBe(false);
    expect(train.status).toBe("stopped");
    const position = cars(train)[0];
    run(1);
    expect(cars(train)[0]).toEqual(position);
  });
});

describe("駅での停車", () => {
  /** 停車するたびに、編成の中央（3両の2両目）の位置を記録する */
  const recordStops = (train: Train, seconds: number) => {
    const stops: { at: number; middle: Vec3 }[] = [];
    let time = 0;
    let previous = train.status;
    run(seconds, () => {
      time += DT;
      if (train.status === "station" && previous !== "station") stops.push({ at: time, middle: cars(train)[1] });
      previous = train.status;
    });
    return stops;
  };

  it("連結した駅では、全体の中央に編成の中央を合わせて、1周に1回だけ止まる", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    store.setTrainRunning(train, true);
    const stops = recordStops(train, 60);
    expect(stops.length).toBeGreaterThanOrEqual(2);
    for (const { middle } of stops) {
      expect(middle[0]).toBeCloseTo(2, 2);
      expect(middle[2]).toBeCloseTo(0, 2);
    }
    // 1周 ≈ 20.6 を最高でも 0.96/秒で走るので、2回目までは20秒以上かかる
    expect(stops[1].at - stops[0].at).toBeGreaterThan(20);
  });

  it("3秒停車してから発車する", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    store.setTrainRunning(train, true);
    let stopped = 0;
    run(15, () => {
      if (train.status === "station") stopped += DT;
    });
    expect(stopped).toBeCloseTo(3, 1);
    expect(train.status).toBe("running");
  });

  it("「駅に止まる」を切ると通過する", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    train.stopAtStations = false;
    store.setTrainRunning(train, true);
    expect(recordStops(train, 40)).toHaveLength(0);
  });
});

describe("列車どうしの間隔", () => {
  const addSecond = () => store.addTrain(store.trains[0].customization, 3);

  it("止まっている列車の手前で待ち、相手がどくと走り出す", async () => {
    await setRails(longOval());
    const first = store.trains[0];
    const second = addSecond();
    placeAt(first, 4, 0);
    placeAt(second, 4, -4);
    store.setTrainRunning(first, true);
    run(60);
    expect(first.status).toBe("waiting");
    // 端の車両の中心どうしは、車両1両分と TRAIN_GAP だけ離れる（カーブの上では直線距離が少し縮む）
    expect(nearestCars(first, second)).toBeGreaterThan(CAR_LENGTH_WORLD + TRAIN_GAP - 0.1);
    expect(nearestCars(first, second)).toBeLessThan(CAR_LENGTH_WORLD + TRAIN_GAP + 0.1);

    store.setTrainRunning(second, true);
    run(5);
    expect(first.status).toBe("running");
  });

  it.each([
    ["同じ向き", false],
    ["向かい合わせ", true],
  ])("速さの違う2編成が%sに走っても、ぶつからない", async (_, facing) => {
    await setRails(longOval());
    const first = store.trains[0];
    const second = addSecond();
    placeAt(first, 4, 0);
    placeAt(second, 4, -4, facing);
    first.speed = 8;
    second.speed = 0.5;
    store.setAllTrainsRunning(true);
    let nearest = Number.POSITIVE_INFINITY;
    run(60, () => {
      nearest = Math.min(nearest, nearestCars(first, second));
    });
    expect(nearest).toBeGreaterThan(CAR_LENGTH_WORLD);
  });

  it("ほかの列車がいる分岐レールには入らず、手前で待つ", async () => {
    usePresets().createJunctionStationPreset();
    await nextTick();
    runner.tick(0);
    const first = store.trains[0];
    first.stopAtStations = false;
    const second = addSecond();
    // 相手は、first の通らない側（branch）から分岐にはみ出している。通り道のほかのレールにはいない
    const fork = store.rails.find((r) => r.type === "switch") as SwitchRail;
    placeAt(second, fork.connections.branch[0], fork.connections.branch[2]);
    placeAt(first, fork.connections.start[0] - 4, fork.connections.start[2]);
    store.setTrainRunning(first, true);
    run(20);
    expect(first.status).toBe("waiting");
    expect(cars(first)[0][0]).toBeLessThan(fork.connections.start[0]);
    expect(nearestCars(first, second)).toBeGreaterThan(CAR_LENGTH_WORLD);
  });
});

describe("編成の形", () => {
  it("分岐を切り替えながら走っても、車両の間隔が開かない", async () => {
    usePresets().createJunctionStationPreset();
    await nextTick();
    runner.tick(0);
    const train = store.selectedTrain;
    train.speed = 4;
    store.setTrainRunning(train, true);
    const switches = store.rails.filter((r) => r.type === "switch");
    let frame = 0;
    let widest = 0;
    run(60, () => {
      if (++frame % 45 === 0) for (const s of switches) store.toggleSwitch(s.id);
      const [a, b, c] = cars(train);
      widest = Math.max(widest, distance(a, b), distance(b, c));
    });
    expect(widest).toBeLessThanOrEqual(CAR_SPACING + 1e-6);
  });

  it("車両を増やすと後ろに伸び、先頭は動かない", async () => {
    await setRails(longOval());
    const train = store.selectedTrain;
    const lead = cars(train)[0];
    train.cars = 5;
    await nextTick();
    expect(cars(train)).toHaveLength(5);
    expect(cars(train)[0]).toEqual(lead);
  });

  it("後ろの列車にぶつかるなら、車両を増やさない", async () => {
    await setRails(longOval());
    const first = store.trains[0];
    const second = store.addTrain(first.customization, 3);
    placeAt(first, 6, 0);
    placeAt(second, 2.5, 0);
    first.cars = 8;
    await nextTick();
    expect(first.cars).toBe(3);
    expect(cars(first)).toHaveLength(3);
  });
});
