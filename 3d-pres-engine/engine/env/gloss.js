import * as THREE from 'three';
import { addShaderHook } from '../core/util.js';
import { mirrorCamera } from '../core/pipeline.js';

// Polished floors and table tops: the room is mirrored in them, crisp where things touch the surface and softer further away,
// as in waxed wood, sealed concrete, marble. The scene is drawn once more from below, small. Works on any flat, level material:
//   const gloss = new PolishedFloor(M.floor, { level: 0 });   floorMesh.material = M.floor;
//   return { ..., mirrors: [gloss] };
// How strong it is follows from the material itself (its roughness and the viewing angle), as in reality.
export class PolishedFloor {
  // blur: 0 = a mirror, 1 = satin · scale: size of the mirrored picture · level: height of the surface · slack: see mirrorCamera
  constructor(material, { level = 0, blur = 0.45, scale = 0.5, strength = 1, slack = -0.0005 } = {}) {
    Object.assign(this, { level, scale, strength, slack, on: true, cam: new THREE.PerspectiveCamera(), matrix: new THREE.Matrix4(), size: new THREE.Vector2(), color: new THREE.Color() });
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.blank.needsUpdate = true;      // stands in while the mirror itself is drawn
    this.uniforms = { glTex: { value: this.rt.texture }, glMat: { value: this.matrix }, glOn: { value: 0 }, glBlur: { value: blur } };
    addShaderHook(material, 'gloss', (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 glMat;\nvarying vec4 vGl;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvGl = glMat * modelMatrix * vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D glTex;\nuniform float glOn, glBlur;\nvarying vec4 vGl;')
        .replace('#include <lights_fragment_end>', `#if defined( RE_IndirectSpecular )
if (glOn > 0.0) {
  vec2 at = vGl.xy / vGl.w + (vec4(normal, 0.0) * viewMatrix).xz * 0.02;
  vec4 seen = vec4(0.0);
  float sum = 0.0;
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 8.0, w = 1.0 - 0.75 * k;
    seen += textureLod(glTex, at + vec2(0.0, 0.11 * glBlur * k * k), glBlur * (0.8 + 4.6 * k)) * w; sum += w;
  }
  seen /= sum;
  radiance = mix(radiance, seen.rgb / max(seen.a, 1e-3), clamp(seen.a, 0.0, 1.0) * glOn);
}
#endif
#include <lights_fragment_end>`);
    });
  }
  render(r, scene, camera) {
    const u = this.uniforms;
    u.glOn.value = this.on && camera.position.y > this.level ? this.strength : 0;
    if (!u.glOn.value) return;
    r.getDrawingBufferSize(this.size);
    this.rt.setSize(Math.max(4, Math.floor(this.size.x * this.scale)), Math.max(4, Math.floor(this.size.y * this.scale)));
    mirrorCamera(camera, this.level, this.cam, this.matrix, this.slack);
    const bg = scene.background, a = r.getClearAlpha();
    r.getClearColor(this.color);
    u.glOn.value = 0; u.glTex.value = this.blank; scene.background = null;            // what is not a thing stays transparent: there the environment is mirrored, as before
    r.setClearColor(0x000000, 0); r.setRenderTarget(this.rt); r.render(scene, this.cam);
    r.setClearColor(this.color, a); scene.background = bg; u.glOn.value = this.strength; u.glTex.value = this.rt.texture;
  }
}
