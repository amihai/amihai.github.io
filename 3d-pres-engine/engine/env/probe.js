import * as THREE from 'three';

// Reflections of the actual room: a cube camera at one point, prefiltered. Polished stone, metal and glass near that point
// then mirror their surroundings instead of the open sky. Give it to the materials that need it:
//   const probe = new RoomProbe(renderer, new THREE.Vector3(0, 1.6, 0));
//   const env = probe.update(scene);  for (const m of [M.chrome, M.glass]) { m.envMap = env; m.needsUpdate = true; }
// Call update(scene) again (twice at the start, so mirrors see mirrors) when the light has changed noticeably.
export class RoomProbe {
  constructor(renderer, position, size = 256) {
    this.renderer = renderer;
    this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.cam = new THREE.CubeCamera(0.1, 3000, this.cubeRT);
    this.cam.position.copy(position);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;
  }
  get texture() { return this.envRT ? this.envRT.texture : null; }
  update(scene) {
    const r = this.renderer;
    const sm = r.shadowMap.needsUpdate;
    r.shadowMap.needsUpdate = false;
    this.cam.update(r, scene);
    r.shadowMap.needsUpdate = sm;
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture, this.envRT);   // the same texture object every time
    return this.envRT.texture;
  }
}
