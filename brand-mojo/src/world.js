import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLSL_NOISE, mulberry32, clamp, smoothstep, easeOutBack, lerp } from './util.js';
import { glossy, matte } from './materials.js';
import { canvasTex, drawConstLabel, drawGlyph, drawHalo, drawHexLabel } from './draw.js';
import { STAGE, CONST_POS, DIMENSIONS } from './layout.js';

// ---------------- sky: a soft gradient dome with drifting mist ----------------
export class Sky {
  constructor() {
    this.uniforms = {
      uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBot: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() }, uGlow2: { value: new THREE.Color() }, uTime: { value: 0 },
    };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }`,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform vec3 uTop, uMid, uBot, uGlow, uGlow2; uniform float uTime; varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 c = mix(uMid, uTop, smoothstep(0.02, 0.75, y));
          c = mix(c, uBot, smoothstep(0.0, -0.55, y));
          vec2 q = d.xz / (abs(d.y) + 0.35) * 1.4 + vec2(uTime * 0.008, uTime * 0.004);
          float n = fbm5(q);
          float band = exp(-pow((y - 0.12) * 3.2, 2.0));
          c += uGlow * pow(n, 2.2) * band * 0.9;
          float g2 = pow(max(dot(d, normalize(vec3(-0.6, 0.35, -0.7))), 0.0), 6.0);
          c += uGlow2 * g2 * (0.6 + 0.4 * n);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
}

// ---------------- particles: neutral dust that later breathes and takes the palette ----------------
export class Particles {
  constructor(count = 7000) {
    const rnd = mulberry32(7);
    const seeds = new Float32Array(count * 4), roles = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds.set([rnd(), rnd(), rnd(), rnd()], i * 4);
      roles[i] = Math.floor(rnd() * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('aRole', new THREE.BufferAttribute(roles, 1));
    this.uniforms = {
      uTime: { value: 0 }, uBounce: { value: 0 }, uPx: { value: 800 }, uSize: { value: 0.11 }, uFog: { value: 0.012 }, uGain: { value: 1 },
      uMin: { value: new THREE.Vector3(-90, -10, -120) }, uMax: { value: new THREE.Vector3(90, 28, 45) },
      uC0: { value: new THREE.Color() }, uC1: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uC3: { value: new THREE.Color() },
    };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; attribute float aRole;
        uniform float uTime, uBounce, uPx, uSize, uFog; uniform vec3 uMin, uMax, uC0, uC1, uC2, uC3;
        varying vec3 vCol; varying float vA;
        void main() {
          vec3 range = uMax - uMin;
          float sp = 0.5 + aSeed.w;
          vec3 p = uMin + mod(aSeed.xyz * range + vec3(0.32, 0.05, 0.2) * uTime * sp, range);
          float ph = aSeed.w * 6.2831;
          float hop = pow(abs(sin(uTime * 1.3 + ph)), 1.6);
          p.y += uBounce * (hop * 0.8 - 0.4);
          p.x += sin(uTime * 0.27 + ph * 3.0) * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = uSize * (0.35 + aSeed.w * 0.95) * (1.0 + uBounce * 0.35 * hop);
          gl_PointSize = clamp(sz * uPx / -mv.z, 0.0, 40.0);
          vCol = aRole < 0.5 ? uC0 : aRole < 1.5 ? uC1 : aRole < 2.5 ? uC2 : uC3;
          float d = -mv.z;
          vA = exp(-pow(d * uFog, 2.0)) * smoothstep(0.4, 2.5, d);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGain; varying vec3 vCol; varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, r); a *= a;
          gl_FragColor = vec4(vCol * a * vA * uGain, 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
  }
}

const AIR = 1.35; // how much further apart the shapes drift once the layout is airy

// ---------------- floating shapes: flat & matte, then rounded & glossy ----------------
export class Shapes {
  // avoid: camera positions the shapes must keep clear of (also once the space gets airier)
  constructor(avoid = []) {
    const rnd = mulberry32(21);
    this.group = new THREE.Group();
    const flatG = [
      new THREE.BoxGeometry(1, 1, 1), new THREE.TetrahedronGeometry(0.75), new THREE.OctahedronGeometry(0.7),
      new THREE.CylinderGeometry(0.5, 0.5, 0.9, 6), new THREE.ConeGeometry(0.6, 1.0, 5), new THREE.IcosahedronGeometry(0.62, 0),
    ];
    const bean = new THREE.LatheGeometry(Array.from({ length: 24 }, (_, i) => {
      const t = i / 23; return new THREE.Vector2(Math.sin(Math.PI * t) * (0.42 + 0.12 * Math.sin(Math.PI * t * 2 + 0.6)), (t - 0.5) * 1.1);
    }), 40);
    const roundG = [
      new RoundedBoxGeometry(1, 1, 1, 6, 0.3), new THREE.SphereGeometry(0.6, 40, 24), new THREE.TorusGeometry(0.46, 0.2, 24, 64),
      new THREE.CapsuleGeometry(0.36, 0.55, 10, 24), bean, new THREE.SphereGeometry(0.55, 40, 24),
    ];
    this.flatM = [0, 1, 2, 3].map(() => matte({ flatShading: true, color: 0x999999 }));
    this.roundM = [0, 1, 2, 3].map(() => glossy());
    this.items = [];
    for (let i = 0; i < 40; i++) {
      const kind = Math.floor(rnd() * 6), role = i % 4;
      const a = rnd() * Math.PI * 2, r = 5 + rnd() * 10;
      const home = new THREE.Vector3(Math.cos(a) * r, -2.5 + rnd() * 11, Math.sin(a) * r * 0.85 - 1);
      if (home.distanceTo(STAGE) < 4.5) home.add(new THREE.Vector3(0, 0, -4));
      for (let tries = 0; tries < 6; tries++) {
        const near = avoid.some((c) => [1, AIR].some((k) => new THREE.Vector3(home.x * k, home.y, home.z * k).distanceTo(c) < 4.2));
        if (!near) break;
        home.x *= 0.78; home.z = (home.z + 1) * 0.78 - 1;
      }
      const s = 0.45 + rnd() * 0.75;
      const flat = new THREE.Mesh(flatG[kind], this.flatM[role]);
      const round = new THREE.Mesh(roundG[kind], this.roundM[role]);
      flat.castShadow = round.castShadow = false;
      const pivot = new THREE.Group();
      pivot.add(flat, round);
      this.group.add(pivot);
      this.items.push({
        pivot, flat, round, home, s, role,
        rot: new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6), spin: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.5),
        ph: rnd() * 6.28, delay: clamp((home.x + 15) / 30, 0, 1) * 0.6 + rnd() * 0.15,
      });
    }
  }
  update(time, S, C) {
    for (let r = 0; r < 4; r++) {
      const c = C.role(r);
      this.flatM[r].color.copy(c);
      this.roundM[r].color.copy(c);
    }
    const airK = 1 + (AIR - 1) * S.air;
    for (const it of this.items) {
      const p = clamp((S.gloss * 1.25 - it.delay) / 0.45, 0, 1);
      const pf = 1 - smoothstep(0, 0.6, p), pr = p <= 0 ? 0 : easeOutBack(p, 2.0);
      it.flat.scale.setScalar(Math.max(1e-4, pf)); it.flat.visible = pf > 0.001;
      it.round.scale.setScalar(Math.max(1e-4, pr)); it.round.visible = pr > 0.001;
      const hop = Math.pow(Math.abs(Math.sin(time * 1.3 + it.ph)), 1.6);
      const bob = lerp(Math.sin(time * 0.35 + it.ph) * 0.25, hop * 0.5 - 0.25, S.bounce);
      const hx = it.home.x * airK, hz = it.home.z * airK;
      const hy = STAGE.y + (it.home.y - STAGE.y) * (1 + 0.3 * S.air);
      it.pivot.position.set(hx + Math.sin(time * 0.11 + it.ph) * 0.4, hy + bob, hz);
      const breathe = 1 + S.bounce * 0.05 * hop;
      it.pivot.scale.setScalar(it.s * breathe * (1 - 0.25 * S.air));
      it.pivot.rotation.set(it.rot.x + time * it.spin.x, it.rot.y + time * it.spin.y, it.rot.z + time * it.spin.z);
    }
  }
}

// ---------------- the six constellations (one per style dimension) ----------------
function ring(cx, cy, r, n, a0 = 0) { return Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + (i / n) * Math.PI * 2) * r, cy + Math.sin(a0 + (i / n) * Math.PI * 2) * r]); }
function chain(start, n, closed) { const l = []; for (let i = 0; i < n - 1; i++) l.push([start + i, start + i + 1]); if (closed) l.push([start + n - 1, start]); return l; }
function pattern(id) {
  const pts = [], lines = [];
  const add = (arr, closed = false, link = true) => { const s = pts.length; pts.push(...arr); if (link) lines.push(...chain(s, arr.length, closed)); return s; };
  if (id === 'mood') {
    add(ring(0, 0, 1, 14), true);
    add([[-0.36, 0.3]], false, false); add([[0.36, 0.3]], false, false);
    add(Array.from({ length: 6 }, (_, i) => { const a = Math.PI * (1.15 + 0.7 * (i / 5)); return [Math.cos(a) * 0.58, Math.sin(a) * 0.58 + 0.02]; }));
  } else if (id === 'colors') {
    add(ring(-0.55, -0.32, 0.44, 8), true); add(ring(0.55, -0.32, 0.44, 8), true); add(ring(0, 0.52, 0.44, 8), true);
  } else if (id === 'imagery') {
    const h = ring(0, 0, 1, 6, Math.PI / 2); const s = add(h, true); const c = add([[0, 0]], false, false);
    lines.push([c, s], [c, s + 2], [c, s + 4]);
    add(ring(0.62, 0.55, 0.16, 5), true);
  } else if (id === 'typography') {
    add([[-0.75, -1], [-0.38, 0], [0, 1], [0.38, 0], [0.75, -1]]);
    const s = pts.length; pts.push([-0.38, 0], [0.38, 0]); lines.push([s, s + 1]);
    add(Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + (i / 6) * Math.PI * 1.7; return [1.05 + Math.cos(a) * 0.28, -0.62 + Math.sin(a) * 0.28]; }));
  } else if (id === 'layout') {
    const s = add([[-1, -0.75], [1, -0.75], [1, 0.75], [-1, 0.75]], true);
    const t = add([[-0.2, -0.75], [-0.2, 0.75]], false, false); lines.push([t, t + 1]);
    const u = add([[-1, 0.1], [-0.2, 0.1]], false, false); lines.push([u, u + 1]);
    void s;
  } else {
    add([[-1, 0.7], [1, 0.7], [1, -0.35], [0.0, -0.35], [-0.45, -0.85], [-0.4, -0.35], [-1, -0.35]], true);
    add([[-0.45, 0.17]], false, false); add([[0, 0.17]], false, false); add([[0.45, 0.17]], false, false);
  }
  return { pts, lines };
}

const STAR_VERT = /* glsl */ `
  attribute float aSize; attribute float aPh;
  uniform float uPx, uTime, uBright, uFog; varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.75 + 0.25 * sin(uTime * 2.3 + aPh * 6.28);
    gl_PointSize = clamp(aSize * uPx / -mv.z * (0.7 + 0.5 * uBright), 0.0, 90.0);
    vA = tw * exp(-pow(-mv.z * uFog, 2.0));
  }`;
const STAR_FRAG = /* glsl */ `
  uniform vec3 uCol; uniform float uBright, uOpacity; varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.12, 0.0, r), glow = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(uCol * (core * 3.0 + glow * glow * 0.9) * vA * uBright * uOpacity, 1.0);
  }`;

export class Constellations {
  constructor() {
    this.items = [];
    this.group = new THREE.Group();
    const haloTex = canvasTex(256, 256); haloTex.redraw(drawHalo);
    DIMENSIONS.forEach((d, k) => {
      const { pts, lines } = pattern(d.id);
      const SC = 3.0;
      const g = new THREE.Group();
      const pos = new Float32Array(pts.length * 3), size = new Float32Array(pts.length), ph = new Float32Array(pts.length);
      pts.forEach(([x, y], i) => { pos.set([x * SC, y * SC, 0], i * 3); size[i] = 0.32 + ((i * 37) % 11) / 30; ph[i] = ((i * 53) % 17) / 17; });
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      sg.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
      const uniforms = { uPx: { value: 800 }, uTime: { value: 0 }, uBright: { value: 0.2 }, uFog: { value: 0.012 }, uCol: { value: new THREE.Color(1, 1, 1) }, uOpacity: { value: 1 } };
      const stars = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      stars.frustumCulled = false;
      const lp = new Float32Array(lines.length * 6);
      lines.forEach(([a, b], i) => { lp.set([pts[a][0] * SC, pts[a][1] * SC, 0, pts[b][0] * SC, pts[b][1] * SC, 0], i * 6); });
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const ln = new THREE.LineSegments(lg, lineMat);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex.tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.2, fog: false }));
      halo.scale.setScalar(SC * 4.2);
      const nameT = canvasTex(512, 128); nameT.redraw((gg, w, h) => drawConstLabel(gg, w, h, d.name, ''));
      const valT = canvasTex(1024, 128); valT.redraw((gg, w, h) => { drawConstLabel(gg, w, h, '', d.value); });
      const name = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameT.tex, transparent: true, depthWrite: false, opacity: 0.3, fog: true }));
      name.scale.set(4, 1, 1); name.position.set(0, -SC * 1.35, 0);
      const val = new THREE.Sprite(new THREE.SpriteMaterial({ map: valT.tex, transparent: true, depthWrite: false, opacity: 0, fog: true }));
      val.scale.set(8, 1, 1); val.position.set(0, -SC * 1.35 - 0.62, 0);
      g.add(halo, ln, stars, name, val);
      g.position.copy(CONST_POS[k]);
      g.lookAt(STAGE.x, CONST_POS[k].y * 0.6, STAGE.z);
      this.group.add(g);
      this.items.push({ g, stars, uniforms, lineMat, halo, name, val, home: CONST_POS[k].clone(), quat: g.quaternion.clone(), labels: [nameT, valT] });
    });
    this.tmp = new THREE.Vector3();
  }

  restyleValues(dims) {
    this.items.forEach((it, k) => it.labels[1].redraw((g, w, h) => drawConstLabel(g, w, h, '', dims[k].value)));
  }

  // S.lit[k]: discovered · S.asmF[k]: flight to the centre · S.asmP[k]: turned into a part of Mojo
  update(time, S, C, px, fog, targets, camera) {
    const cool = new THREE.Color(0.75, 0.82, 1.0);
    this.items.forEach((it, k) => {
      const dist = camera.position.distanceTo(it.g.position);
      const fogK = Math.exp(-Math.pow(dist * fog * (1 - 0.6 * S.lit[k]), 2));
      const lit = S.lit[k], f = S.asmF[k], pop = S.asmP[k];
      const col = cool.clone().lerp(new THREE.Color(1.0, 0.82, 0.7), S.warm).lerp(k % 2 ? C.pink : C.light, S.color * 0.8);
      it.uniforms.uCol.value.copy(col);
      it.uniforms.uBright.value = 0.16 + 0.84 * lit;
      it.uniforms.uTime.value = time;
      it.uniforms.uPx.value = px;
      it.uniforms.uFog.value = fog * (1 - 0.6 * lit);
      const fade = 1 - smoothstep(0.1, 0.8, pop);
      it.uniforms.uOpacity.value = fade;
      it.lineMat.color.copy(col); it.lineMat.opacity = (0.12 + 0.55 * lit) * fade * fogK;
      it.halo.material.color.copy(col); it.halo.material.opacity = (0.06 + 0.22 * lit) * fade * fogK;
      it.name.material.opacity = (0.25 + 0.75 * lit) * (1 - smoothstep(0, 0.3, f));
      it.val.material.opacity = lit * (1 - smoothstep(0, 0.3, f));
      // fly to the centre on a curve, shrinking into a single part
      const e = smoothstep(0, 1, f);
      const to = targets[k];
      this.tmp.copy(it.home).lerp(to, e);
      this.tmp.y += Math.sin(Math.PI * e) * 6;
      it.g.position.copy(this.tmp);
      it.g.scale.setScalar(lerp(1, 0.14, e));
      it.g.rotation.setFromQuaternion(it.quat);
      it.g.rotateZ(e * Math.PI * 2 * (k % 2 ? 1 : -1));
      it.g.visible = fade > 0.002;
    });
  }
}

// ---------------- ribbons of handwritten letters ----------------
export class Ribbons {
  constructor() {
    this.group = new THREE.Group();
    this.N = 150;
    this.defs = [
      { R: 6.2, h: 0.8, tilt: [0.25, 0, 0.12], speed: 0.22, ph: 0, w: 0.34, role: 1 },
      { R: 7.6, h: -0.6, tilt: [-0.3, 0.6, -0.2], speed: -0.18, ph: 2.1, w: 0.26, role: 0 },
      { R: 5.2, h: 1.6, tilt: [0.5, 1.8, 0.3], speed: 0.26, ph: 4.0, w: 0.22, role: 3 },
      { R: 8.6, h: 0.2, tilt: [0.12, 2.6, -0.45], speed: 0.15, ph: 1.0, w: 0.3, role: 2 },
    ];
    this.mats = this.defs.map(() => glossy({ side: THREE.DoubleSide, roughness: 0.25 }));
    this.ribs = this.defs.map((d, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3));
      const idx = [];
      for (let j = 0; j < this.N - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, this.mats[i]);
      m.frustumCulled = false;
      this.group.add(m);
      return { mesh: m, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...d.tilt)) };
    });
    // letters riding the ribbons
    const chars = 'Starygodm&Sjgy!';
    this.glyphs = [];
    const texs = {};
    for (let i = 0; i < 18; i++) {
      const ch = chars[i % chars.length];
      if (!texs[ch]) { const t = canvasTex(256, 256); t.redraw((g, w, h) => drawGlyph(g, w, h, ch)); texs[ch] = t; }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texs[ch].tex, transparent: true, depthWrite: false }));
      sp.scale.setScalar(1.1);
      this.group.add(sp);
      this.glyphs.push({ sp, rib: i % 4, u: (i * 0.37) % 1 });
    }
    this.glyphTex = texs;
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3();
  }
  redrawGlyphs() { for (const ch in this.glyphTex) this.glyphTex[ch].redraw((g, w, h) => drawGlyph(g, w, h, ch)); }

  point(i, u, time, scale, out) {
    const d = this.defs[i];
    const th = d.ph + time * d.speed + u * Math.PI * 1.3;
    const r = d.R * (1 + 0.12 * Math.sin(3 * th + d.ph)) * scale;
    out.set(Math.cos(th) * r, d.h + Math.sin(2 * th + d.ph) * 1.1, Math.sin(th) * r);
    out.applyQuaternion(this.ribs[i].q);
    return out.add(STAGE);
  }

  update(time, S, C, scale) {
    const show = S.letters;
    this.group.visible = show > 0.002;
    if (!this.group.visible) return;
    const P = this.v, Q = this.v2, T = new THREE.Vector3(), R = new THREE.Vector3(), B = new THREE.Vector3();
    this.defs.forEach((d, i) => {
      this.mats[i].color.copy(C.role(d.role));
      const pos = this.ribs[i].mesh.geometry.attributes.position;
      for (let j = 0; j < this.N; j++) {
        const u = j / (this.N - 1);
        this.point(i, u, time, scale, P);
        this.point(i, Math.min(1, u + 0.01), time, scale, Q);
        T.subVectors(Q, P).normalize();
        R.subVectors(P, STAGE).normalize();
        B.crossVectors(T, R).normalize();
        const tw = Math.sin(u * 7 + time * 0.8 + i) * 0.9;
        B.multiplyScalar(Math.cos(tw)).addScaledVector(R, Math.sin(tw));
        const w = d.w * scale * Math.pow(Math.sin(Math.PI * u), 0.6) * show;
        pos.setXYZ(j * 2, P.x + B.x * w, P.y + B.y * w, P.z + B.z * w);
        pos.setXYZ(j * 2 + 1, P.x - B.x * w, P.y - B.y * w, P.z - B.z * w);
      }
      pos.needsUpdate = true;
      this.ribs[i].mesh.geometry.computeVertexNormals();
      this.ribs[i].mesh.geometry.computeBoundingSphere();
    });
    for (const gl of this.glyphs) {
      const u = (gl.u + time * 0.03) % 1;
      this.point(gl.rib, u, time, scale, P);
      R.subVectors(P, STAGE).normalize();
      gl.sp.position.copy(P).addScaledVector(R, 0.35 * scale);
      gl.sp.material.opacity = show * Math.pow(Math.sin(Math.PI * u), 0.5);
      gl.sp.material.color.copy(C.role(this.defs[gl.rib].role === 0 ? 1 : 0)).multiplyScalar(1.4);
      gl.sp.scale.setScalar(1.0 * scale);
    }
  }
}

// ---------------- the style orbiting the locked brand ----------------
export class Orbit {
  constructor() {
    this.group = new THREE.Group();
    this.balls = [0, 1, 2].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.32, 40, 24), glossy()));
    this.ringMat = glossy({ roughness: 0.3 });
    this.rings = [0, 1].map((i) => new THREE.Mesh(new THREE.TorusGeometry(4.4 + i * 0.9, 0.025, 8, 160), this.ringMat));
    this.rings[0].rotation.set(1.25, 0.2, 0); this.rings[1].rotation.set(1.75, -0.5, 0.3);
    this.group.add(...this.balls, ...this.rings);
    this.group.position.copy(STAGE);
  }
  update(time, S, C, scale) {
    const o = S.orbit;
    this.group.visible = o > 0.002;
    if (!this.group.visible) return;
    this.group.scale.setScalar(scale * (0.6 + 0.4 * o));
    this.ringMat.color.copy(C.rose);
    this.rings.forEach((r) => { r.scale.setScalar(o); });
    this.balls.forEach((b, i) => {
      b.material.color.copy(C.role(i));
      const ring = this.rings[i % 2];
      const a = time * (0.5 + i * 0.13) + i * 2.1;
      const R = 4.4 + (i % 2) * 0.9;
      const p = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0).applyEuler(ring.rotation);
      b.position.copy(p);
      b.scale.setScalar(Math.max(1e-4, o));
    });
  }
}

// ---------------- slide 3: three colour drops that burst into the world ----------------
const DROP_R = 1.05;
export class ColorDrops {
  constructor() {
    this.group = new THREE.Group();
    this.items = [];
    const xs = [-3.1, 0, 3.1], ys = [3.9, 4.5, 3.9], zs = [0, 0.6, 0];
    for (let k = 0; k < 3; k++) {
      const mat = glossy({ roughness: 0.12 });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(DROP_R, 64, 32), mat);
      const lt = canvasTex(512, 256);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: lt.tex, transparent: true, depthWrite: false }));
      label.scale.set(1.8, 0.9, 1);
      // the burst
      const n = 500, dirs = new Float32Array(n * 4), rnd = mulberry32(100 + k);
      for (let i = 0; i < n; i++) {
        const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        dirs.set([Math.cos(a) * s, u, Math.sin(a) * s, 0.3 + rnd()], i * 4);
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      bg.setAttribute('aDir', new THREE.BufferAttribute(dirs, 4));
      const bu = { uT: { value: -1 }, uCol: { value: new THREE.Color() }, uPx: { value: 800 } };
      const burst = new THREE.Points(bg, new THREE.ShaderMaterial({
        uniforms: bu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec4 aDir; uniform float uT, uPx; varying float vA;
          void main(){ float t = max(uT, 0.0); float d = (1.0 - exp(-t * 2.2)) * 22.0 * aDir.w;
            vec3 p = aDir.xyz * d + vec3(0.0, -t * t * 0.4, 0.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp((0.16 + 0.12 * aDir.w) * uPx / -mv.z, 0.0, 30.0);
            vA = step(0.0, uT) * (1.0 - smoothstep(0.6, 3.2, t)); }`,
        fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(uCol * a * a * vA * 2.4, 1.0); }`,
      }));
      burst.frustumCulled = false;
      const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 96), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const home = new THREE.Vector3(xs[k], ys[k], zs[k]);
      this.group.add(ball, label, burst, wave);
      this.items.push({ ball, mat, label, lt, burst, bu, wave, home });
    }
    this.light = new THREE.PointLight(0xffffff, 0, 40, 2);
    this.light.position.set(0, 4.2, 1.5);
    this.group.add(this.light);
    this.fwd = new THREE.Vector3(); this.toBall = new THREE.Vector3();
  }
  restyle(palette) {
    this.items.forEach((it, k) => {
      const c = palette.colors[k];
      const ink = k === 0 ? palette.colors[2].hex : palette.colors[0].hex;
      it.lt.redraw((g, w, h) => drawHexLabel(g, w, h, c.name, c.hex, ink));
    });
  }
  // a: { descend 0..1, explode time since burst (s, <0 = not yet), visible }
  update(time, a, pal, px, camera) {
    this.group.visible = a.visible;
    if (!a.visible) { this.light.intensity = 0; return; }
    let flash = 0;
    const fwd = camera.getWorldDirection(this.fwd);
    this.items.forEach((it, k) => {
      const d = easeOutBack(clamp((a.descend - k * 0.12) / 0.76, 0, 1), 1.4);
      const y = it.home.y + (1 - d) * 12;
      const te = a.explode - k * 0.12;
      let s = 1;
      if (te > 0) s = te < 0.22 ? 1 + 0.4 * (te / 0.22) : Math.max(0, 1.4 * (1 - (te - 0.22) / 0.25));
      const p = new THREE.Vector3(it.home.x, y + Math.sin(time * 1.6 + k) * 0.08, it.home.z);
      it.ball.position.copy(p);
      it.ball.scale.setScalar(Math.max(1e-4, s));
      it.ball.visible = s > 0.001;
      it.mat.color.copy(pal[k]);
      it.mat.emissive.copy(pal[k]).multiplyScalar(te > 0 ? Math.min(1, te * 5) * 0.8 : 0);
      // the label is a camera-aligned sprite: on the ray through the ball's centre, with its whole plane in
      // front of the sphere (placed toward the camera instead, the ball pokes through it and hides the text)
      const toBall = this.toBall.subVectors(p, camera.position);
      const depth = Math.max(1e-3, toBall.dot(fwd));
      it.label.position.copy(camera.position).addScaledVector(toBall, Math.max(0.3, depth - (DROP_R + 0.05) * s) / depth);
      it.label.material.opacity = (te > 0 ? 1 - clamp(te * 6, 0, 1) : 1) * clamp(d * 2 - 1, 0, 1);
      it.label.scale.set(1.8 * Math.max(s, 0.01), 0.9 * Math.max(s, 0.01), 1);
      it.burst.position.copy(p);
      it.bu.uT.value = te; it.bu.uCol.value.copy(pal[k]).lerp(new THREE.Color(1, 1, 1), 0.15); it.bu.uPx.value = px;
      it.wave.position.copy(p); it.wave.lookAt(camera.position);
      const w = te > 0 ? te : 0;
      it.wave.scale.setScalar(1 + w * 16);
      it.wave.material.color.copy(pal[k]).multiplyScalar(2.0 * (1 - smoothstep(0, 1.4, w)) * (te > 0 ? 1 : 0));
      it.wave.visible = te > 0 && w < 1.5;
      if (te > 0) flash = Math.max(flash, Math.exp(-te * 3.5));
    });
    this.light.intensity = flash * 220;
    this.light.color.copy(pal[1]);
  }
}
