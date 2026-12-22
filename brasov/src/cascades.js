import * as THREE from 'three';
import { clamp } from './util.js';

// three r187 can light with a cascaded "SunLight"; its shader is written for two cascades split automatically.
// From a cobbled street to a view over the whole town that is not enough, so: three cascades, split by how high the
// camera is, re-rendered only when the camera or the sun has moved.
export const CASCADES = 3;
for (const k of ['shadowmap_pars_fragment', 'shadowmap_pars_vertex', 'lights_pars_begin']) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(/#define SUN_LIGHT_CASCADES 2/g, `#define SUN_LIGHT_CASCADES ${CASCADES}`);

const M = new THREE.Matrix4(), V2L = new THREE.Matrix4(), DIR = new THREE.Vector3(), UP = new THREE.Vector3(), O = new THREE.Vector3(), C = new THREE.Vector3(), P = Array.from({ length: 8 }, () => new THREE.Vector3());
class CascadeShadow extends THREE.LightShadow {
  constructor(size) {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
    this.isSunLightShadow = true; this.mapSize.set(size, size); this._cameras = []; this._matrices = []; this._frustums = []; this._cascadeData = []; this._viewportCount = CASCADES; this._frameExtents.set(CASCADES, 1);
    for (let i = 0; i < CASCADES; i++) { this._cameras.push(new THREE.OrthographicCamera()); this._matrices.push(new THREE.Matrix4()); this._frustums.push(new THREE.Frustum()); this._cascadeData.push(new THREE.Vector4()); }
    while (this._viewports.length < CASCADES) this._viewports.push(new THREE.Vector4());
    this.splits = [45, 260, 1900]; this.center = null;
  }
  getCamera(i = 0) { return this._cameras[i]; }
  getMatrix(i = 0) { return this._matrices[i]; }
  getFrustum(i = 0) { return this._frustums[i]; }
  updateMatrices(light, view) {
    if (!view) return; const sz = this.mapSize.x, inset = (Math.ceil(this.radius) + 1) / sz; for (let i = 0; i < CASCADES; i++) this._viewports[i].set(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset);
    DIR.setFromMatrixPosition(light.matrixWorld).negate().normalize(); UP.set(0, 1, 0); if (Math.abs(DIR.y) > .99) UP.set(0, 0, 1); M.lookAt(O.set(0, 0, 0), DIR, UP); V2L.copy(M).transpose().multiply(view.matrixWorld);
    const inv = view.projectionMatrixInverse, rays = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) => { const v = new THREE.Vector3(x, y, -1).applyMatrix4(inv); return v.multiplyScalar(-1 / v.z); }); // at depth 1
    let near = Math.max(view.near, .05);
    for (let i = 0; i < CASCADES; i++) {
      const far = this.splits[i], begin = i ? this._cascadeData[i - 1].z : near, fade = far - .12 * (far - (i ? this.splits[i - 1] : near)); this._cascadeData[i].set(i ? begin : -1e10, far, fade, 0);
      C.set(0, 0, 0); for (let j = 0; j < 4; j++) { P[j].copy(rays[j]).multiplyScalar(begin).applyMatrix4(V2L); P[j + 4].copy(rays[j]).multiplyScalar(far).applyMatrix4(V2L); C.add(P[j]).add(P[j + 4]); } C.multiplyScalar(1 / 8);
      let r = 0; for (const p of P) r = Math.max(r, p.distanceTo(C));
      // the last cascade never needs more than the town and its hills
      if (i === CASCADES - 1 && r > 1500) { C.set(20, 150, 70).applyMatrix4(new THREE.Matrix4().copy(M).transpose()); r = 1300; }
      r /= 1 - 1 / sz; const tex = 2 * r / (sz * (1 - 2 * inset)); C.x = Math.round(C.x / tex) * tex; C.y = Math.round(C.y / tex) * tex;
      const back = i === 0 ? 700 : i === 1 ? 1500 : 2600; C.z += back; C.applyMatrix4(M); const cam = this._cameras[i]; cam.position.copy(C); cam.quaternion.setFromRotationMatrix(M); cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 1; cam.far = back + r + 900; cam.coordinateSystem = this.camera.coordinateSystem; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      this._updateMatrix(cam, this._matrices[i], this._frustums[i], this._viewports[i]);
    }
  }
}
export class CascadedSun extends THREE.Light {
  constructor(color, intensity, size = 3072) { super(color, intensity); this.isSunLight = true; this.type = 'SunLight'; this.shadow = new CascadeShadow(size); this.castShadow = true; this.last = { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), s: new THREE.Vector3(), f: 0 }; }
  dispose() { super.dispose(); this.shadow.dispose(); }
  // height: camera above the ground. Returns true when the maps must be drawn again.
  fit(camera, dir, height, force = false) {
    this.position.copy(dir); this.updateMatrixWorld();
    const a = clamp(26 + height * 1.7, 30, 900), s = this.shadow.splits; s[0] = a; s[1] = clamp(a * 5.2, 200, 1900); s[2] = Math.max(2300, s[1] * 1.6);
    const L = this.last, moved = camera.position.distanceTo(L.p) > .12 + height * .004 || camera.quaternion.angleTo(L.q) > .012 || dir.angleTo(L.s) > .0012 || Math.abs(camera.fov - L.f) > .3;
    if (moved || force) { L.p.copy(camera.position); L.q.copy(camera.quaternion); L.s.copy(dir); L.f = camera.fov; return true; } return false;
  }
}
