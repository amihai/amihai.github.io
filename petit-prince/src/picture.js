import * as THREE from 'three';
import { Pipeline } from '@engine/core/pipeline.js';
import { R } from './planet.js';

// The picture, from the round world to the screen. The engine's pipeline does what a camera does (shade in the gaps, bloom,
// lens, film); here is what this planet needs besides: the scene once more as it hangs in curved water, clouds behind the
// trees or in front of the planet, mist between things.
export class Picture extends Pipeline {
  constructor(renderer, o) {
    super(renderer, o); this.world = o.world; this.custom = false;
    this.down = new THREE.PerspectiveCamera(); this.down.layers.set(1); this.down.matrixAutoUpdate = false;
    // triangles turn inside out in a mirror: the card is told to count them the other way round
    const gl = renderer.getContext(), f = gl.frontFace.bind(gl); this.flip = false; gl.frontFace = (m) => f(this.flip ? (m === gl.CW ? gl.CCW : gl.CW) : m);
  }

  setSize(w, h, dpr) {
    this.water = null; super.setSize(w, h, dpr);
    const half = THREE.HalfFloatType, mk = (a, b, o) => { const t = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(a)), Math.max(2, Math.floor(b)), { type: half, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); this.targets.push(t); return t; };
    this.copyRT = mk(this.w, this.h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.reflRT = mk(this.w * this.reflScale, this.h * this.reflScale, { depthBuffer: true, samples: Math.min(4, this.samples), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    this.world.resize?.(this.w, this.h, mk);
  }

  render(time) {
    const r = this.r, cam = this.camera, u = (q) => q.material.uniforms, f = this.features, W = this.world, up = W.up;
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.invViewProj.copy(this.viewProj).invert();
    if (this.first) { this.prevViewProj.copy(this.viewProj); this.first = false; }

    r.autoClear = true; r.setClearColor(0x000000, 1);
    W.before?.(r, cam, this);
    r.setRenderTarget(this.rt); r.render(this.scene, cam);
    this.calls = r.info.render.calls; this.triangles = r.info.render.triangles;

    // colour and distance of everything so far, for what one looks at through water, mist and cloud
    this.copy(); this.wet = false;

    const water = W.water; r.autoClear = false;
    if (water && water.inView(cam, up)) {
      const L = W.light.u, shadows = r.shadowMap.needsUpdate, d = this.down;
      d.position.copy(cam.position); d.quaternion.copy(cam.quaternion); d.matrixWorld.copy(cam.matrixWorld); d.matrixWorldInverse.copy(cam.matrixWorldInverse); d.projectionMatrix.copy(cam.projectionMatrix); d.projectionMatrixInverse.copy(cam.projectionMatrixInverse); d.near = cam.near; d.far = cam.far;
      r.setRenderTarget(this.reflRT); r.setClearColor(0x000000, 0); r.clear();
      // from space the sky alone is enough to mirror
      if (cam.position.length() < R + 60) { L.ppMirror.value = 1; this.flip = true; r.resetState(); r.setRenderTarget(this.reflRT); r.shadowMap.needsUpdate = false; r.render(this.scene, d); L.ppMirror.value = 0; this.flip = false; r.resetState(); r.shadowMap.needsUpdate = shadows; }
      r.setClearColor(0x000000, 1);
      const w = water.u; w.tBelow.value = this.copyRT.texture; w.tMirror.value = this.reflRT.texture; w.uPx.value.set(1 / this.w, 1 / this.h);
      r.setRenderTarget(this.rt); r.render(water.scene, cam); this.wet = true;
    }
    W.after?.(r, cam, this);
    r.setRenderTarget(this.rt); if (W.overlay) r.render(W.overlay, cam);
    r.autoClear = true;
    this.finish(time);
  }

  copy() { const c = this.copyQ.material.uniforms; c.tColor.value = this.rt.texture; c.tDepth.value = this.rt.depthTexture; c.uNearFar.value.set(this.camera.near, this.camera.far); this.copyQ.render(this.r, this.copyRT); }

  // shade in the gaps, bloom, lens and film, as in the engine
  finish(time) {
    const r = this.r, cam = this.camera, u = (q) => q.material.uniforms, f = this.features;
    if (f.ao && this.aoA) {
      const a = u(this.aoQ), w = this.aoA.width, h = this.aoA.height;
      a.tDepth.value = this.rt.depthTexture; a.uNearFar.value.set(cam.near, cam.far); a.uInvProj.value.copy(cam.projectionMatrixInverse); a.uTexel.value.set(1 / w, 1 / h); a.uRadius.value = this.aoRadius; a.uAspect.value = this.w / this.h; a.uTanHalf.value = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      this.aoQ.render(r, this.aoA);
      const b = u(this.blurQ); b.tSrc.value = this.aoA.texture; b.uDir.value.set(1 / w, 0); this.blurQ.render(r, this.aoB); b.tSrc.value = this.aoB.texture; b.uDir.value.set(0, 1 / h); this.blurQ.render(r, this.aoA);
    }
    let src = this.rt;
    for (const [i, t] of this.bloomRTs.entries()) { const d = u(this.downQ); d.tSrc.value = src.texture; d.uTexel.value.set(1 / src.width, 1 / src.height); d.uKaris.value = i ? 0 : 1; this.downQ.render(r, t); src = t; }
    r.autoClear = false;
    for (let i = this.bloomRTs.length - 1; i > 0; i--) { const s = u(this.upQ), t = this.bloomRTs[i]; s.tSrc.value = t.texture; s.uTexel.value.set(1 / t.width, 1 / t.height); this.upQ.render(r, this.bloomRTs[i - 1]); }
    r.autoClear = true;
    const c = u(this.compQ), k = this.h / 1000;
    c.tColor.value = this.rt.texture; c.tDepth.value = this.rt.depthTexture; c.tBloom.value = this.bloomRTs[0].texture; c.tAO.value = this.aoA?.texture || null; c.uRes.value.set(this.w, this.h); c.uNearFar.value.set(cam.near, cam.far);
    if (this.aoA) c.uAOTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height);
    for (const [n, v] of [['uTime', time % 1000], ['uExposure', this.exposure], ['uBloom', this.bloom], ['uFade', this.fade], ['uGrain', this.grain], ['uSat', this.sat], ['uContrast', this.contrast], ['uTemp', this.temp], ['uVignette', this.vignette], ['uLens', this.lens], ['uAO', this.ao], ['uMotion', this.motion], ['uFocus', this.focus], ['uAperture', this.aperture * k], ['uMaxCoc', this.maxCoc * k]]) c[n].value = v;
    c.uFlash.value.copy(this.flash); c.uDip.value.copy(this.dip); c.uInvViewProj.value.copy(this.invViewProj); c.uPrevViewProj.value.copy(this.prevViewProj);
    if (f.sun) {
      const sp = cam.position.clone().addScaledVector(this.sunDir, 1500).project(cam), front = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).dot(this.sunDir) > 0;
      c.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, front ? 1 : 0); c.uSunColor.value.copy(this.sunColor); c.uGodRays.value = this.godRays; c.uFlare.value = this.flare;
    }
    this.compQ.render(r, null); this.prevViewProj.copy(this.viewProj);
  }
}
