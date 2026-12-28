import * as THREE from 'three';
import { clamp, smoothstep } from '../core/util.js';
import { Atmosphere } from './atmosphere.js';
import { Sky } from './sky.js';

// Outdoor light in one object: sky, sun, soft light from the sky, haze, shadows and the exposure of the camera, all from
// one number pair, the sun's [elevation, azimuth] in degrees. A slide sets `sun: [32, 160]` and the light travels there
// with the camera. Azimuth: 180 = the sun behind a camera that looks toward -z, 90 = from the left, 270 = from the right.
// Flattering light sits 20-45 degrees high and 30-70 degrees off the camera axis. Under 8 degrees it turns golden.
//
//   const day = new Daylight(ctx, { site: new THREE.Box3(min, max), clouds: 0.62 });
//   ... build everything, then: day.finish(scene);  return { daylight: day, ... };
export class Daylight {
  // site: Box3 of what should cast sharp shadows (a building, a garden) · or follow: { radius, ahead } for open landscapes
  // polarizer: a deeper blue in the sky, as with that filter on a camera (0..0.4); white words over the sky need it
  // groundAlbedo: average colour of the ground around, which lights things from below
  constructor(ctx, { site = null, follow = null, clouds = 0.6, haze = 1, sea = false, sun = [36, 150], groundAlbedo = [0.42, 0.39, 0.33], envIntensity = 0.55, exposure = 1, rays = 1, flare = 1, moving = false, polarizer = 0.22, sky = {} } = {}) {
    Object.assign(this, { renderer: ctx.renderer, scene: ctx.scene, site, follow, groundAlbedo, exposure, rays, flare, moving });
    this.sun = [...sun];
    this.atmosphere = new Atmosphere({ haze, sea, ...sky });
    this.sky = new Sky(this.atmosphere, { clouds, polarizer });
    this.scene.add(this.sky.mesh);
    this.scene.environmentIntensity = envIntensity;
    const l = this.light = new THREE.DirectionalLight(0xffffff, 3);
    l.castShadow = true;
    l.shadow.mapSize.setScalar(ctx.shadowSize || 4096);
    l.shadow.bias = -0.0002; l.shadow.normalBias = 0.03; l.shadow.radius = 2;
    this.scene.add(l, l.target);
    this.applied = [-999, -999]; this.envSun = [-999, -999];
    this.focus = new THREE.Vector3(1e9, 0, 0);
    this.frame = 0;
    this.level = 1;
  }

  // after the scene is built: give every material the haze of the air between it and the camera
  finish(root = this.scene, opts) { this.atmosphere.patchObject(root, opts); }

  attach(deck) {
    const p = deck.pipeline;
    p.features.sun = true; p.applyFeatures();
    p.beforeReflection = (on) => { this.sky.material.uniforms.uSunDisk.value = on ? 0 : 1; };   // the glint on water is computed, not mirrored
    p.sunDir = this.atmosphere.sunDir;
    this.shadowEvery = () => deck.tier.shadowEvery;
  }
  place() { this.envSun = [-999, -999]; this.focus.x = 1e9; }

  setSun(elev, az) {
    const A = this.atmosphere, g = this.groundAlbedo;
    A.setSun(elev, az);
    this.sky.setSun(A);
    // the lower half of the environment is sunlit ground, not a dark void: walls and undersides get its bounce
    const e = (A.sunIntensity * Math.max(A.sunDir.y, 0)) / Math.PI, a = A.skyAmbient, c = A.sunColor;
    this.sky.envMaterial.uniforms.uGround.value.setRGB(g[0] * (c.r * e + a.r), g[1] * (c.g * e + a.g), g[2] * (c.b * e + a.b));
    this.light.color.copy(c);
    this.light.intensity = A.sunIntensity;
    const low = 1 - smoothstep(4, 34, elev);
    this.level = 0.98 * (1 + 0.85 * low);
    this.low = low;
    this.applied = [elev, az];
    if (this.site) this.fitSite(); else this.focus.x = 1e9;
    this.renderer.shadowMap.needsUpdate = true;
  }

  // the shadow camera wraps the site as seen from the sun, so the map stays sharp at any hour
  fitSite() {
    const l = this.light, b = this.site, c = b.getCenter(new THREE.Vector3()), cam = l.shadow.camera;
    l.position.copy(c).addScaledVector(this.atmosphere.sunDir, 300); l.target.position.copy(c);
    l.updateMatrixWorld(); l.target.updateMatrixWorld();
    cam.position.copy(l.position); cam.lookAt(c); cam.updateMatrixWorld();
    const p = new THREE.Vector3(), lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate();
    for (let i = 0; i < 8; i++) { p.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(cam.matrixWorldInverse); lo.min(p); hi.max(p); }
    Object.assign(cam, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: Math.max(1, -hi.z - 30), far: -lo.z + 30 });
    cam.updateProjectionMatrix();
  }
  // for open country: a square of shadows ahead of the camera, moved in whole texels so that edges do not crawl
  followCamera(camera) {
    const { radius = 80, ahead = 0.45 } = this.follow || {}, l = this.light, cam = l.shadow.camera, ld = this.atmosphere.sunDir;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    const focus = camera.position.clone().addScaledVector(f.normalize(), radius * ahead); focus.y = Math.min(focus.y, 1);
    if (focus.distanceTo(this.focus) < radius * 0.06) return;
    this.focus.copy(focus);
    const right = new THREE.Vector3().crossVectors(ld, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, ld).normalize(), texel = (2 * radius) / l.shadow.mapSize.x;
    const snap = (v) => Math.round(focus.dot(v) / texel) * texel;
    const at = right.clone().multiplyScalar(snap(right)).addScaledVector(up, snap(up)).addScaledVector(ld, focus.dot(ld));
    l.target.position.copy(at); l.position.copy(at).addScaledVector(ld, 400);
    if (cam.right !== radius) { Object.assign(cam, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: 900 }); cam.updateProjectionMatrix(); }
    l.target.updateMatrixWorld(); l.updateMatrixWorld();
    this.renderer.shadowMap.needsUpdate = true;
  }

  update(dt, time, deck) {
    const s = deck.sunNow || this.sun, off = (a, d) => Math.abs(s[0] - a[0]) > d || Math.abs(s[1] - a[1]) > d * 2, p = deck.pipeline;
    this.frame++;
    this.atmosphere.uniforms.apTime.value = time;
    if (off(this.applied, 0.02)) this.setSun(s[0], s[1]);
    // the light of the sky is prefiltered again when the sun has moved a little
    if (this.envSun[0] === -999 || (off(this.envSun, 0.4) && this.frame % 6 === 0)) { this.scene.environment = this.sky.updateEnvironment(this.renderer); this.envSun = [...s]; }
    if (!this.site) this.followCamera(deck.camera);
    if (this.moving && this.frame % (this.shadowEvery?.() || 1) === 0) this.renderer.shadowMap.needsUpdate = true;
    this.sky.update(time);
    p.exposure *= this.level * this.exposure;
    p.godRays = (0.1 + 0.5 * this.low) * this.rays;
    p.flare = (0.3 + 0.35 * this.low) * this.flare;
    p.sunColor.copy(this.atmosphere.sunColor).multiplyScalar(0.06 * this.atmosphere.sunIntensity);
  }
}
