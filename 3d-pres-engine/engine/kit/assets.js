import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Textures and models from the deck's own assets folder.
//   const A = new Assets('assets/', ctx);
//   const tex = await A.sets({ travertine: 'diff nor', planks: 'diff nor arm', marble: 'diff' });   // tex.travertine.diff ...
//   const boulder = await A.model('boulder_01');                                                      // assets/models/boulder_01.glb
// File names: <name>_<map>.jpg with map = diff (colour), nor (normal, OpenGL), rough, arm (AO + roughness + metal), ao, disp.
export class Assets {
  constructor(base = 'assets/', ctx = {}) {
    this.base = base.endsWith('/') ? base : `${base}/`;
    this.manager = new THREE.LoadingManager();
    if (ctx.progress) this.manager.onProgress = (_, a, b) => ctx.deck?.progress(0.05 + 0.4 * (a / b));
    this.tl = new THREE.TextureLoader(this.manager);
    this.gl = new GLTFLoader(this.manager).setMeshoptDecoder(MeshoptDecoder);
    this.aniso = Math.min(8, ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
  }
  async texture(file, { srgb = /_diff|_color|_albedo/i.test(file), mirror = false } = {}) {
    const t = await this.tl.loadAsync(this.base + (file.includes('/') ? file : `tex/${file}`));
    t.wrapS = t.wrapT = mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    t.anisotropy = this.aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  async sets(want) {
    const out = {};
    await Promise.all(Object.entries(want).flatMap(([name, maps]) => {
      out[name] = {};
      const mirror = maps.includes('mirror');
      return maps.split(/\s+/).filter((m) => m && m !== 'mirror').map(async (m) => { out[name][m] = await this.texture(`${name}_${m}.jpg`, { srgb: m === 'diff', mirror }); });
    }));
    return out;
  }
  // a missing model must not stop the presentation: it is reported and left out (null)
  async model(name, { shadows = true } = {}) {
    try {
      const g = (await this.gl.loadAsync(this.base + (name.includes('/') ? name : `models/${name}.glb`))).scene;
      g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = shadows; });
      return g;
    } catch (e) { console.warn(`model ${name} could not be loaded`, e); return null; }
  }
}

// Bring a model to its real size (metres along its largest side, or its height) and stand it on y = 0, centred.
export function fitModel(obj, { size, height } = {}) {
  const b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(height ? height / s.y : size ? size / Math.max(s.x, s.y, s.z) : 1);
  const c = new THREE.Box3().setFromObject(obj), m = c.getCenter(new THREE.Vector3());
  obj.position.x -= m.x; obj.position.z -= m.z; obj.position.y -= c.min.y;
  const g = new THREE.Group();
  g.add(obj);
  return g;
}
