import * as THREE from "three";

const LENGTH = 5;

/** 前照灯の光の筋（+z へ広がる円すい）。先へ行くほど暗くする（加算で描くので、黒は透明になる） */
export const BEAM = (() => {
  const geometry = new THREE.CylinderGeometry(1, 0.22, LENGTH, 24, 12, true)
    .translate(0, LENGTH / 2, 0)
    .rotateX(Math.PI / 2);
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const brightness = (1 - position.getZ(i) / LENGTH) ** 2;
    colors.push(brightness, brightness, brightness);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
})();
