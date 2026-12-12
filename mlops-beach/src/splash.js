import * as THREE from 'three';

// Water splash particles: droplets + soft mist puffs. Rendered after the water surface.
export class Splashes {
  constructor(max = 1200) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.data = new Float32Array(max * 4); // life, maxLife, size, type (0 drop, 1 mist)
    this.alive = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.dataAttr = new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aData', this.dataAttr);
    g.setDrawRange(0, 0);
    this.uniforms = {
      uScale: { value: 800 },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uAmb: { value: new THREE.Color(0.5, 0.6, 0.7) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aData;
        uniform float uScale;
        varying float vA;
        varying float vType;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float t = aData.x / max(aData.y, 1e-3);
          vType = aData.w;
          vA = aData.w > 0.5 ? (1.0 - t) * smoothstep(0.0, 0.15, t) * 0.32 : (1.0 - t * t) * 0.9;
          float size = aData.z * (aData.w > 0.5 ? (1.0 + t * 1.8) : 1.0);
          // no giant blobs right in front of the lens (droplets close by stay small)
          float dz = -mv.z;
          gl_PointSize = clamp(size * uScale / max(dz, 1.6) * (aData.w > 0.5 ? 1.0 : clamp(dz / 3.5, 0.4, 1.0)), 1.0, 400.0);
          vA *= smoothstep(0.35, 1.1, dz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight;
        uniform vec3 uAmb;
        varying float vA;
        varying float vType;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 > 1.0) discard;
          float a = vType > 0.5 ? exp(-r2 * 2.5) : smoothstep(1.0, 0.55, r2);
          vec3 col = (uLight * 0.55 + uAmb) * (vType > 0.5 ? 0.9 : 1.0);
          gl_FragColor = vec4(col, a * vA);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, size, type) {
    if (this.alive >= this.max) return;
    const i = this.alive++;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.data.set([0, life, size, type], i * 4);
  }

  emit(x, y, z, strength) {
    const n = Math.round(10 + 320 * Math.min(strength, 1.3));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const crown = Math.random() < 0.6;
      const h = crown ? 0.8 + Math.random() * 2.2 : 2.5 + Math.random() * 4.5;
      const rv = crown ? 0.9 + Math.random() * 1.8 : 0.2 + Math.random() * 0.8;
      const r0 = Math.random() * 0.25 * (crown ? 1.6 : 0.6);
      this.spawn(x + Math.cos(a) * r0, y + 0.02, z + Math.sin(a) * r0,
        Math.cos(a) * rv * strength, h * Math.sqrt(strength), Math.sin(a) * rv * strength,
        0.7 + Math.random() * 0.9, 0.02 + Math.random() * 0.05, 0);
    }
    const m = Math.round(2 + 10 * Math.min(strength, 1.2));
    for (let k = 0; k < m; k++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(x + Math.cos(a) * 0.3, y + 0.2 + Math.random() * 0.4, z + Math.sin(a) * 0.3,
        Math.cos(a) * 0.4, 0.5 + Math.random() * 0.8 * strength, Math.sin(a) * 0.4,
        1.4 + Math.random() * 1.2, (0.5 + Math.random() * 0.9) * (0.5 + strength), 1);
    }
  }

  update(dt, waterY, camera, height, light, amb) {
    const p = this.pos, v = this.vel, d = this.data;
    let i = 0;
    while (i < this.alive) {
      d[i * 4] += dt;
      const type = d[i * 4 + 3];
      if (type < 0.5) {
        v[i * 3 + 1] -= 9.81 * dt;
        const drag = Math.exp(-dt * 0.4);
        v[i * 3] *= drag; v[i * 3 + 2] *= drag;
      } else {
        const drag = Math.exp(-dt * 1.6);
        v[i * 3] *= drag; v[i * 3 + 1] *= drag; v[i * 3 + 2] *= drag;
      }
      p[i * 3] += v[i * 3] * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += v[i * 3 + 2] * dt;
      const dead = d[i * 4] >= d[i * 4 + 1] || (type < 0.5 && v[i * 3 + 1] < 0 && p[i * 3 + 1] < waterY(p[i * 3], p[i * 3 + 2]));
      if (dead) {
        const j = --this.alive;
        if (i !== j) {
          p.copyWithin(i * 3, j * 3, j * 3 + 3);
          v.copyWithin(i * 3, j * 3, j * 3 + 3);
          d.copyWithin(i * 4, j * 4, j * 4 + 4);
        }
      } else i++;
    }
    this.points.geometry.setDrawRange(0, this.alive);
    this.posAttr.needsUpdate = true;
    this.dataAttr.needsUpdate = true;
    this.uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.uniforms.uLight.value.copy(light);
    this.uniforms.uAmb.value.copy(amb);
  }
}
