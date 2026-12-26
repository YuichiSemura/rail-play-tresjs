import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { usePresets } from "./usePresets";
import * as g from "../geometry";
import { useTrainRunner } from "./useTrainRunner";
import { useGameStore } from "../stores/game";
import { chain, repeat, withSetup } from "../testing/helpers";
import { RAIL_CURVE_SLOPE_RISE, RAIL_DOUBLE_TRACK_SPACING, RAIL_HEIGHT, RAIL_SLOPE_RISE } from "../constants/rail";
import {
  CAR_BODY_LENGTH,
  CAR_BODY_WIDTH,
  CAR_LENGTH_WORLD,
  CAR_SPACING,
  HEIGHT_OFFSET,
  TRAIN_GAP,
  WHEEL_BASE,
  trainLength,
} from "../constants/train";
import type { CarPose, Pose, Vec3 } from "../types/common";
import type { Train } from "../types/train";
import type { Rail, SwitchRail } from "../types/rail";

const straight = (pose: Pose) => g.makeStraight(pose);
const station = (pose: Pose) => g.makeStation(pose);
const left = (pose: Pose) => g.makeLeftCurve(pose);

const DT = 1 / 60;
/** 曲線スロープの、進行度 0, 1/4, 1/2, 3/4, 1 での上り下りの割合（スロープより直線に近い） */
const CURVE_SLOPE_EASE = [0, 0.20625, 0.5, 0.79375, 1];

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

describe("坂の途中の高さ", () => {
  /** 平らな線路にはさまれた坂。entry / exit は坂の上り口・下り口のポート */
  const onSlope = async (make: (pose: Pose) => Rail) => {
    const rails = chain([straight, straight, make, straight, straight], { point: [0, 1.4, 0], theta: 0 });
    await setRails(rails);
    const { ports } = store.trackGraph;
    const port = (side: string) => ports.findIndex((p) => p.rail.id === rails[2].id && p.side === side);
    return { rail: rails[2], length: g.segmentLength(rails[2]), entry: port("start"), exit: port("end") };
  };
  const pose = { position: [0, 0, 0] as Vec3, rotation: [0, 0, 0] as Vec3 };

  // 進行度 0, 1/4, 1/2, 3/4, 1 での、上り下りの割合
  it.each([
    ["スロープ（上り）", (p: Pose) => g.makeSlope(p, true), RAIL_SLOPE_RISE, [0, 0.125, 0.5, 0.875, 1]],
    ["スロープ（下り）", (p: Pose) => g.makeSlope(p, false), -RAIL_SLOPE_RISE, [0, 0.125, 0.5, 0.875, 1]],
    ["曲線スロープ（左・上り）", (p: Pose) => g.makeLeftCurveSlope(p, true), RAIL_CURVE_SLOPE_RISE, CURVE_SLOPE_EASE],
    [
      "曲線スロープ（右・下り）",
      (p: Pose) => g.makeRightCurveSlope(p, false),
      -RAIL_CURVE_SLOPE_RISE,
      CURVE_SLOPE_EASE,
    ],
  ])("%s は、出入口でゆるやかに高さが変わる", async (_, make, rise, eases) => {
    const { length, entry, exit } = await onSlope(make);
    eases.forEach((ease, i) => {
      const t = i / 4;
      for (const flipped of [false, true]) {
        const route = runner.track.makeRouteAt({ entry, exit, dist: t * length, pose }, flipped, 3);
        const middle = runner.track.poseAt(route, -trainLength(3) / 2);
        expect(middle.position[1]).toBeCloseTo(1.4 + rise * ease + HEIGHT_OFFSET, 6);
      }
    });
  });

  it("スロープの途中で、車輪が線路の上に乗る", async () => {
    const { rail, length, entry, exit } = await onSlope((p) => g.makeSlope(p, true));
    // 2両編成の全体が、坂の前半（高さ = 上昇 × 2t²）に収まる位置
    const route = runner.track.makeRouteAt({ entry, exit, dist: length / 4, pose }, false, 2);
    for (const { position, rotation } of runner.track.carPoses(route)) {
      const pitch = -rotation[0];
      expect(pitch).toBeGreaterThan(0.05);
      for (const side of [1, -1]) {
        const along = (side * WHEEL_BASE) / 2;
        const down = HEIGHT_OFFSET - RAIL_HEIGHT;
        const x = position[0] + along * Math.cos(pitch) + down * Math.sin(pitch);
        const y = position[1] + along * Math.sin(pitch) - down * Math.cos(pitch);
        const t = (x - rail.connections.start[0]) / length;
        expect(Math.abs(y - (1.4 + RAIL_SLOPE_RISE * 2 * t * t + RAIL_HEIGHT))).toBeLessThan(0.01);
      }
    }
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

  const toggleStation = () => store.toggleStation(store.stationPlatforms[0]);

  it("最初は「すすめ」なので、駅を通過する", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    store.setTrainRunning(train, true);
    expect(recordStops(train, 40)).toHaveLength(0);
  });

  it.each([2, 3, 8])("「とまれ」の駅では、%i両でも全体の中央に編成の中央を合わせて止まり続ける", async (count) => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    train.cars = count;
    await nextTick();
    toggleStation();
    store.setTrainRunning(train, true);
    run(60);
    expect(train.status).toBe("station");
    const all = cars(train);
    const middle = [all[Math.floor((count - 1) / 2)], all[Math.ceil((count - 1) / 2)]];
    expect((middle[0][0] + middle[1][0]) / 2).toBeCloseTo(2, 2);
    expect(middle[0][2]).toBeCloseTo(0, 2);
    run(20);
    expect(cars(train)).toEqual(all);
  });

  it("「すすめ」にすると発車し、「とまれ」に戻すと次の周で止まる", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    toggleStation();
    store.setTrainRunning(train, true);
    run(20);
    expect(train.status).toBe("station");
    toggleStation();
    run(4);
    expect(train.status).toBe("running");
    toggleStation();
    const stops = recordStops(train, 60);
    expect(stops).toHaveLength(1);
    expect(stops[0].middle[0]).toBeCloseTo(2, 2);
  });

  it("停車中に逆向きにしても車両を減らしても、「すすめ」まで発車しない", async () => {
    await setRails(stationOval());
    const train = store.selectedTrain;
    toggleStation();
    store.setTrainRunning(train, true);
    run(20);
    store.toggleReverse(train);
    run(5);
    expect(train.reversing).toBe(false);
    expect(train.status).toBe("station");
    train.cars = 2;
    await nextTick();
    run(5);
    expect(train.status).toBe("station");
  });

  it("並んだ線路では、ホームのある線路ごとに切り替わり、間の線路は対象にならない", async () => {
    const beside = (n: number) => chain([station, station], { point: [0, 0, n * RAIL_DOUBLE_TRACK_SPACING], theta: 0 });
    const tracks = [beside(0), beside(1), beside(2)];
    await setRails(tracks.flat());
    const ids = (rails: Rail[]) => rails.map((r) => r.id);
    expect(store.stationPlatforms.map((p) => p.railIds)).toEqual([ids(tracks[0]), ids(tracks[2])]);
    // ボタンは外側のホームの上に出る
    expect(store.stationPlatforms[0].leverPosition[2]).toBeLessThan(0);
    expect(store.stationPlatforms[1].leverPosition[2]).toBeGreaterThan(2 * RAIL_DOUBLE_TRACK_SPACING);
    store.toggleStation(store.stationPlatforms[1]);
    expect([...store.stopRailIds]).toEqual(ids(tracks[2]));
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

  it.each([
    ["Uターン・単線複線の分岐", () => usePresets().createDoubleTrackPreset()],
    ["Y字分岐", () => usePresets().createJunctionStationPreset()],
    ["曲線スロープ", () => usePresets().loadCurveSlopePreset()],
    ["夜景の街", () => usePresets().loadNightCityPreset()],
    ["S字", () => usePresets().createSCurvePreset()],
  ])("%sを走っても、隣の車両の車体と当たらない", async (_, create) => {
    await create();
    await nextTick();
    runner.tick(0);
    const train = store.trains[0];
    for (const t of store.trains) {
      t.speed = 4;
      store.setTrainRunning(t, true);
    }
    /** 車両 a から見て、車両 b の車体の角が a の車体の端までどれだけ離れているか（当たっていれば負） */
    const clearance = (a: CarPose, b: CarPose) => {
      const corners = [-1, 1].flatMap((u) =>
        [-1, 1].map((v) => {
          const yaw = b.rotation[1];
          const along = (u * CAR_BODY_LENGTH) / 2;
          const side = (v * CAR_BODY_WIDTH) / 2;
          const x = b.position[0] + along * Math.sin(yaw) + side * Math.cos(yaw) - a.position[0];
          const z = b.position[2] + along * Math.cos(yaw) - side * Math.sin(yaw) - a.position[2];
          return Math.abs(x * Math.sin(a.rotation[1]) + z * Math.cos(a.rotation[1]));
        }),
      );
      return Math.min(...corners) - CAR_BODY_LENGTH / 2;
    };
    let nearest = Number.POSITIVE_INFINITY;
    let travelled = 0;
    let last = cars(train)[0];
    run(60, () => {
      const poses = store.trainPoses[train.id];
      travelled += distance(last, poses[0].position);
      last = poses[0].position;
      // 角が相手の端の面より外にあれば、2つの車体は離れている（どちらか一方から見て離れていればよい）
      for (let i = 1; i < poses.length; i++) {
        const [a, b] = [poses[i - 1], poses[i]];
        nearest = Math.min(nearest, Math.max(clearance(a, b), clearance(b, a)));
      }
    });
    expect(travelled).toBeGreaterThan(30);
    expect(nearest).toBeGreaterThan(0);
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

describe("踏切の赤色灯", () => {
  const crossing = (pose: Pose) => g.makeCrossing(pose);
  /** 踏切が x = 6 〜 8 にあるオーバル */
  const crossingOval = () =>
    chain([...repeat(3, straight), crossing, ...repeat(4, left), ...repeat(4, straight), ...repeat(4, left)]);

  it("列車が近づくと点滅し、最後尾が抜けると消える", async () => {
    const rails = crossingOval();
    await setRails(rails);
    const train = store.selectedTrain;
    const id = rails[3].id;
    placeAt(train, 1.5, 0);
    store.setTrainRunning(train, true);
    run(0.5);
    expect(store.ringingCrossingIds.size).toBe(0);

    const phases = new Set<number>();
    let startedAt = Number.NaN;
    let endedAt = Number.NaN;
    run(15, () => {
      const [lead] = cars(train);
      const last = cars(train)[train.cars - 1];
      const ringing = store.ringingCrossingIds.has(id);
      if (ringing) phases.add(store.crossingPhase);
      if (ringing && Number.isNaN(startedAt)) startedAt = lead[0];
      if (!ringing && !Number.isNaN(startedAt) && Number.isNaN(endedAt)) endedAt = last[0];
    });
    expect(startedAt).toBeLessThan(6 - CAR_LENGTH_WORLD / 2 - 1.9);
    expect(endedAt).toBeGreaterThan(8);
    expect([...phases].sort()).toEqual([0, 1]);
  });

  it("手前で止まっている列車には反応せず、踏切の上で止まっていれば点滅し続ける。配置モードでは消える", async () => {
    const rails = crossingOval();
    await setRails(rails);
    const train = store.selectedTrain;
    placeAt(train, 4.5, 0);
    run(1);
    expect(store.ringingCrossingIds.size).toBe(0);
    placeAt(train, 7, 0);
    run(1);
    expect([...store.ringingCrossingIds]).toEqual([rails[3].id]);
    store.gameMode = "build";
    await nextTick();
    run(0.1);
    expect(store.ringingCrossingIds.size).toBe(0);
  });

  it("複線の踏切は、片方の線路に列車が来れば全体が点滅する", async () => {
    usePresets().createDoubleTrackPreset();
    await nextTick();
    runner.tick(0);
    const crossings = store.rails.filter((r) => r.type === "crossing");
    expect(crossings).toHaveLength(2);
    store.removeTrain(store.trains[1].id);
    placeAt(store.selectedTrain, crossings[0].position[0], crossings[0].position[2]);
    run(0.1);
    expect([...store.ringingCrossingIds].sort()).toEqual(crossings.map((r) => r.id).sort());
  });
});
