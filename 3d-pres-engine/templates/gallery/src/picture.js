import * as THREE from 'three/webgpu';
import { builtinGIContext, mrt, normalView, packNormalToRGB, pass, sample, screenUV, unpackRGBToNormal, velocity } from 'three/tsl';
import { vxgi } from 'three/addons/lighting/vxgi/VXGINode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';

// Another way of drawing, plugged into the same deck: three.js on WebGPU, with global illumination in real time (voxel cone
// tracing) and temporal antialiasing. The sun can move and the light on the walls, the ceiling and the floor follows.
// Where WebGPU is missing three.js falls back to WebGL 2 by itself; there the bounced light is replaced by a soft even one.
export async function renderer(canvas) {
  const r = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  await r.init();
  r.shadowMap.enabled = true;
  r.toneMapping = THREE.AgXToneMapping;
  return r;
}

export function picture({ renderer: r, scene, camera: source, deck }) {
  const p = new THREE.RenderPipeline(r), modern = !!r.backend.isWebGPUBackend;
  // The deck shifts the picture so that the panel does not cover the subject, and TRAA jitters it: both use the camera's
  // view offset. This camera follows the deck's camera and adds the two.
  const camera = source.clone(), offset = camera.setViewOffset, shift = [0, 0];
  camera.setViewOffset = (w, h, x, y, a, b) => offset.call(camera, w, h, x + shift[0] * w, y + shift[1] * h, a, b);
  camera.clearViewOffset = () => camera.setViewOffset(1, 1, 0, 0, 1, 1);
  const follow = () => {
    const v = source.view?.enabled ? source.view : null;
    shift[0] = v ? v.offsetX / v.fullWidth : 0; shift[1] = v ? v.offsetY / v.fullHeight : 0;
    camera.position.copy(source.position); camera.quaternion.copy(source.quaternion); Object.assign(camera, { fov: source.fov, aspect: source.aspect, near: source.near, far: source.far });
    camera.clearViewOffset(); camera.updateMatrixWorld();
  };
  if (modern) {
    const pre = pass(scene, camera);
    pre.transparent = false;
    pre.setMRT(mrt({ output: packNormalToRGB(normalView), velocity }));
    pre.getTexture('output').type = THREE.UnsignedByteType;
    const normal = sample((uv) => unpackRGBToNormal(pre.getTextureNode().sample(uv))), depth = pre.getTextureNode('depth');
    const gi = vxgi(depth, normal, scene, camera, deck.phone ? 64 : 96), main = pass(scene, camera);
    gi.coneCount.value = deck.phone ? 2 : 4; gi.aoDistance.value = 0.7; gi.giIntensity.value = 1.7;
    main.contextNode = builtinGIContext(gi.getAONode().sample(screenUV).r, gi.getGINode().sample(screenUV).rgb);
    p.outputNode = traa(main, depth, pre.getTextureNode('velocity'), camera);
  } else {
    scene.add(new THREE.HemisphereLight('#eef3ff', '#c9ac86', 2.2));
    p.outputNode = pass(scene, camera);
  }
  return { modern, setSize() {}, render() { follow(); r.toneMappingExposure = this.base * this.exposure; p.render(); }, base: 1.22 };
}
