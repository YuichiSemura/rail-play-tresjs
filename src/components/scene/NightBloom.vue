<template>
  <TresGroup />
</template>

<script setup lang="ts">
// 光のにじみ（Bloom）。いつもどおり画面に描いたあと、その絵の明るい所だけをぼかして足す
// 描画先を差し替える EffectComposer を使うと、toneMapped: false の夜空や星の色まで変わるため使わない
import { useLoop, useTresContext } from "@tresjs/core";
import {
  FramebufferTexture,
  LinearFilter,
  LinearSRGBColorSpace,
  NoToneMapping,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { onUnmounted } from "vue";
import { BLOOM } from "../../constants/timeOfDay";

const { scene, camera, renderer: rendererManager } = useTresContext();

const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
bloom.materialHighPassFilter.uniforms.smoothWidth.value = BLOOM.softness;
bloom.renderToScreen = true;
const input = new WebGLRenderTarget(1, 1);
let frame: FramebufferTexture | null = null;
const size = new Vector2();

/** 画面の大きさに合わせる。ぼかしは画素の密度によらない解像度で行う（スマホでも重くしない） */
const resize = (renderer: WebGLRenderer) => {
  renderer.getDrawingBufferSize(size);
  if (frame && frame.image.width === size.x && frame.image.height === size.y) return;
  frame?.dispose();
  frame = new FramebufferTexture(size.x, size.y);
  frame.minFilter = LinearFilter;
  frame.magFilter = LinearFilter;
  input.texture = frame;
  renderer.getSize(size);
  bloom.setSize(size.x, size.y);
};

const restoreRender = useLoop().render((notifyFrameRendered) => {
  const activeCamera = camera.activeCamera.value;
  if (!activeCamera) return;
  const renderer = rendererManager.instance as WebGLRenderer;
  renderer.render(scene.value, activeCamera);

  resize(renderer);
  if (frame) {
    renderer.copyFramebufferToTexture(frame);
    // 写した絵は画面用の色になっているので、もう一度変換しない
    const { toneMapping, outputColorSpace } = renderer;
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    bloom.render(renderer, input, input, 0, false);
    renderer.toneMapping = toneMapping;
    renderer.outputColorSpace = outputColorSpace;
  }
  notifyFrameRendered();
});

onUnmounted(() => {
  restoreRender();
  bloom.dispose();
  frame?.dispose();
  input.dispose();
});
</script>
