import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm2, addShaderHook, GLSL_NOISE, get } from './util.js';
import { U, SKY_GLSL, FOG_GLSL, LAMP_GLSL } from './materials.js';

// The ground: Copernicus DEM refined to 3 m, streets and squares painted from OpenStreetMap, winter on top.
// Scene axes: x east, y up, z south; y = 0 is Piața Sfatului. (cx, cz) is the axis of the globe.
export const GLOBE = { cx: 20, cz: 70, ground: 1120, taper: 1030, edgeY: -14, hc: 300, R: 1162.5 };
const N0 = 401, S0 = 6, N = 801, S = 3, HALF = 1200;
export const OLD_TOWN = [[-232, 140], [-190, 67], [-140, -2], [-108, -54], [-98, -91], [-92, -166], [-92, -392], [62, -392], [330, -332], [522, -292], [712, -98], [728, -70], [742, -50], [690, -2], [456, 149], [357, 217], [231, 326], [137, 421], [14, 562], [-50, 496], [-102, 413], [-168, 372], [-190, 345], [-212, 300], [-240, 190]];

export class Terrain {
  async load() {
    const [a, f] = await Promise.all(['terrain.bin', 'far.bin'].map((n) => get('assets/data/' + n).then((r) => r.arrayBuffer())));
    this.raw = new Int16Array(a); this.far = new Int16Array(f); this.H = new Float32Array(N * N);
    // Catmull-Rom from 6 m to 3 m; rows run north in the file, south in the scene
    const at = (r, c) => this.raw[clamp(r, 0, N0 - 1) * N0 + clamp(c, 0, N0 - 1)] / 10;
    const cr = (p0, p1, p2, p3, t) => p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const tmp = new Float32Array(N0 * N);
    for (let r = 0; r < N0; r++) for (let c = 0; c < N; c++) { const q = c / 2, i = Math.floor(q), t = q - i; tmp[r * N + c] = t ? cr(at(r, i - 1), at(r, i), at(r, i + 1), at(r, i + 2), t) : at(r, i); }
    const at2 = (r, c) => tmp[clamp(r, 0, N0 - 1) * N + c];
    for (let j = 0; j < N; j++) { const q = (N - 1 - j) / 2, i = Math.floor(q), t = q - i; for (let c = 0; c < N; c++) this.H[j * N + c] = t ? cr(at2(i - 1, c), at2(i, c), at2(i + 1, c), at2(i + 2, c), t) : at2(i, c); }
    this.H0 = this.H.slice();
    return this;
  }
  x(c) { return GLOBE.cx - HALF + c * S; }
  z(j) { return GLOBE.cz - HALF + j * S; }
  sample(A, x, z) {
    const u = clamp((x - GLOBE.cx + HALF) / S, 0, N - 1.001), v = clamp((z - GLOBE.cz + HALF) / S, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + N] * (1 - a) + A[k + N + 1] * a) * b;
  }
  at(x, z) { return this.sample(this.H, x, z); }
  natural(x, z) { return this.sample(this.H0, x, z); }
  slope(x, z) { return Math.hypot(this.at(x + 6, z) - this.at(x - 6, z), this.at(x, z + 6) - this.at(x, z - 6)) / 12; }
  farAt(x, z) {
    const n = 257, s = 150, u = clamp((x - GLOBE.cx) / s + 128, 0, n - 1.001), v = clamp((GLOBE.cz - z) / s + 128, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * n + i, F = this.far;
    return (F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + n] * (1 - a) + F[k + n + 1] * a) * b;
  }
  ground(x, z) { return Math.abs(x - GLOBE.cx) < HALF - 4 && Math.abs(z - GLOBE.cz) < HALF - 4 ? this.at(x, z) : this.farAt(x, z); }
  each(x0, z0, x1, z1, fn) {
    const i0 = clamp(Math.floor((x0 - GLOBE.cx + HALF) / S), 0, N - 1), i1 = clamp(Math.ceil((x1 - GLOBE.cx + HALF) / S), 0, N - 1), j0 = clamp(Math.floor((z0 - GLOBE.cz + HALF) / S), 0, N - 1), j1 = clamp(Math.ceil((z1 - GLOBE.cz + HALF) / S), 0, N - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * N + i; this.H[k] = fn(this.x(i), this.z(j), this.H[k]); }
  }
  // level a polygon (landmark footprints, squares) and ease back to the slope around it
  pad(poly, y, ease = 8) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    this.each(x0 - ease, z0 - ease, x1 + ease, z1 + ease, (x, z, h) => lerp(y, h, smoothstep(0, ease, distPoly(poly, x, z))));
  }
  carve(line, half, depth, ease = 3) {
    for (let k = 0; k < line.length - 1; k++) {
      const a = line[k], b = line[k + 1], m = half + ease;
      this.each(Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, (x, z, h) => { const d = distSeg(x, z, a, b), n = this.natural(x, z); return Math.min(h, n - depth * (1 - smoothstep(half, m, d))); });
    }
  }
  // height once the world has become the inside of a globe: the rim rolls down to the wooden base
  rim(x, z, h) { const r = Math.hypot(x - GLOBE.cx, z - GLOBE.cz), t = smoothstep(GLOBE.taper, GLOBE.ground - 6, r); return lerp(h, GLOBE.edgeY, Math.pow(t, .8)); }

  heightTexture() {
    const t = new THREE.DataTexture(this.H, N, N, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter;
    // float textures are not always filterable: use half floats with linear filtering
    const h = new Uint16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(this.H[i]);
    const q = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.HalfFloatType); q.minFilter = q.magFilter = THREE.LinearFilter; q.needsUpdate = true; t.dispose();
    U.tTerr.value = q; U.uTerrP.value.set(GLOBE.cx - HALF, GLOBE.cz - HALF, (N - 1) / N / (2 * HALF), .5 / N);
    return q;
  }

  // what covers the ground, drawn once: R stone paving, G asphalt, B buildings | second map: R the patterned square, G trodden paths, B woods
  paint(city) {
    const P = 4096, k = P / (2 * HALF), mk = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
    const c1 = mk(P), g = c1.getContext('2d'), c2 = mk(2048), g2 = c2.getContext('2d');
    const X = (x) => (x - GLOBE.cx + HALF) * k, Z = (z) => (z - GLOBE.cz + HALF) * k;
    g.fillStyle = '#000'; g.fillRect(0, 0, P, P); g2.fillStyle = '#000'; g2.fillRect(0, 0, 2048, 2048); g2.scale(2048 / P, 2048 / P);
    const path = (c, a, s = 10, close = false) => { c.beginPath(); for (let i = 0; i < a.length; i += 2) { const x = X(a[i] / s), y = Z(-a[i + 1] / s); i ? c.lineTo(x, y) : c.moveTo(x, y); } if (close) c.closePath(); };
    g.globalCompositeOperation = g2.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = g2.lineCap = g2.lineJoin = 'round';
    g.fillStyle = 'rgb(150,0,0)'; g.beginPath(); OLD_TOWN.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.fill();
    g.globalCompositeOperation = 'source-over';
    for (const s of city.streets) if (s[0] === 2) { path(g2, s[2]); g2.strokeStyle = 'rgb(0,200,0)'; g2.lineWidth = s[1] / 10 * k; g2.stroke(); }
    for (const s of city.streets) if (s[0] === 3) { path(g, s[2], 10, true); g.fillStyle = 'rgb(255,0,0)'; g.fill(); }
    for (const s of city.streets) if (s[0] === 0) { path(g, s[2]); g.strokeStyle = 'rgb(90,0,0)'; g.lineWidth = (s[1] / 10 + 3.2) * k; g.stroke(); }
    for (const s of city.streets) if (s[0] === 0) { path(g, s[2]); g.strokeStyle = 'rgb(0,255,0)'; g.lineWidth = s[1] / 10 * k; g.stroke(); }
    for (const s of city.streets) if (s[0] === 1) { path(g, s[2]); g.strokeStyle = 'rgb(255,0,0)'; g.lineWidth = s[1] / 10 * k; g.stroke(); }
    path(g, city.square, 10, true); g.fillStyle = 'rgb(255,0,0)'; g.fill();
    path(g2, city.square, 10, true); g2.fillStyle = 'rgb(255,0,0)'; g2.fill();
    // Strada Republicii carries the same white lattice
    g2.strokeStyle = 'rgb(255,0,0)'; g2.lineWidth = 9 * k; g2.beginPath(); [[92, 6], [212, -79], [401, -200], [501, -275]].forEach(([x, z], i) => (i ? g2.lineTo(X(x), Z(z)) : g2.moveTo(X(x), Z(z)))); g2.stroke();
    for (const q of city.parks) { path(g, q, 10, true); g.fillStyle = '#000'; g.fill(); }
    g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgb(0,0,255)';
    for (const v of city.volumes) { const r = v[6]; g.beginPath(); r.forEach((q, i) => (i ? g.lineTo(X(q[0] / 20), Z(-q[1] / 20)) : g.moveTo(X(q[0] / 20), Z(-q[1] / 20)))); g.fill(); }
    // woods: soft grey from the 15 m grid
    const w = city.wood, cw = mk(w.n), gw = cw.getContext('2d'), id = gw.createImageData(w.n, w.n);
    for (let r = 0; r < w.n; r++) for (let c = 0; c < w.n; c++) { const i = ((w.n - 1 - r) * w.n + c) * 4; id.data[i + 2] = +w.d[r * w.n + c] * 28; id.data[i + 3] = 255; }
    gw.putImageData(id, 0, 0); g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = 'high'; g2.drawImage(cw, X(GLOBE.cx - 1200 - 7.5), Z(GLOBE.cz - 1200 - 7.5), 2415 * k, 2415 * k);
    this.painter = { c1, g, c2, g2, X, Z, k };
    return this.painter;
  }
  finishPaint(aniso) {
    const mk = (c) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = aniso; return t; };
    this.mask1 = mk(this.painter.c1); this.mask2 = mk(this.painter.c2);
    this.woodData = this.painter.g2.getImageData(0, 0, 2048, 2048).data;
  }
  woodAt(x, z) { const i = clamp(((x - GLOBE.cx + HALF) / (2 * HALF) * 2048) | 0, 0, 2047), j = clamp(((z - GLOBE.cz + HALF) / (2 * HALF) * 2048) | 0, 0, 2047); return this.woodData[(j * 2048 + i) * 4 + 2] / 252; }

  build() {
    const group = new THREE.Group(); group.name = 'terrain';
    const mat = this.groundMaterial();
    const CH = 100; // cells of 3 m per chunk side
    for (let cj = 0; cj < 8; cj++) for (let ci = 0; ci < 8; ci++) {
      const i0 = ci * CH, j0 = cj * CH, mx = this.x(i0 + CH / 2), mz = this.z(j0 + CH / 2), town = Math.hypot(mx + 10, mz - 20) < 560 || Math.hypot(mx + 560, mz - 700) < 330;
      const st = town ? 1 : 2, n = CH / st, V = (n + 1) * (n + 1), sk = (n + 1) * 4;
      const p = new Float32Array((V + sk) * 3), nr = new Float32Array((V + sk) * 3), idx = [];
      const put = (o, i, j, drop) => {
        const x = this.x(i), z = this.z(j), h = this.H[j * N + i]; p[o * 3] = x; p[o * 3 + 1] = h - drop; p[o * 3 + 2] = z;
        const a = this.H[j * N + clamp(i - 1, 0, N - 1)], b = this.H[j * N + clamp(i + 1, 0, N - 1)], c = this.H[clamp(j - 1, 0, N - 1) * N + i], d = this.H[clamp(j + 1, 0, N - 1) * N + i];
        const nx = (a - b) / (2 * S), nz = (c - d) / (2 * S), l = Math.hypot(nx, 1, nz); nr[o * 3] = nx / l; nr[o * 3 + 1] = 1 / l; nr[o * 3 + 2] = nz / l;
      };
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(j * (n + 1) + i, i0 + i * st, j0 + j * st, 0);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
      // skirts hide the seams between chunks of different density
      let o = V; const side = (fn, flip) => { const s = o; for (let q = 0; q <= n; q++) { const [i, j] = fn(q); put(o++, i0 + i * st, j0 + j * st, 4); } for (let q = 0; q < n; q++) { const [i, j] = fn(q), [i2, j2] = fn(q + 1), a = j * (n + 1) + i, b = j2 * (n + 1) + i2, c = s + q, d = s + q + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); } };
      side((q) => [q, 0], false); side((q) => [q, n], true); side((q) => [0, q], true); side((q) => [n, q], false);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setIndex(idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; group.add(m);
    }
    this.group = group; this.material = mat;
    group.add(this.buildFar());
    return group;
  }

  groundMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.fog = false;
    this.uniforms = { tG1: { value: this.mask1 }, tG2: { value: this.mask2 }, uG: { value: new THREE.Vector3(GLOBE.cx - HALF, GLOBE.cz - HALF, 1 / (2 * HALF)) }, uRim: { value: new THREE.Vector4(GLOBE.taper, GLOBE.ground - 6, GLOBE.edgeY, GLOBE.ground) }, uWet: { value: 1 } };
    addShaderHook(m, 'ground', (sh) => {
      Object.assign(sh.uniforms, U, this.uniforms); this.uWet = this.uniforms.uWet;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform float uGlobe; uniform vec4 uGlobeC, uRim;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { float r = length(position.xz - uGlobeC.xy), t = smoothstep(uRim.x, uRim.y, r); transformed.y = mix(transformed.y, mix(transformed.y, uRim.z, pow(t, .8)), uGlobe); }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = objectNormal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN; uniform highp sampler2DArray tAlb, tNrm; uniform sampler2D tG1, tG2; uniform vec3 uG; uniform vec4 uRim; uniform float uWet, uTime, uSnow;
        ${GLSL_NOISE}
        ${SKY_GLSL}
        ${FOG_GLSL}
        ${LAMP_GLSL}
        float gRo, gAO, gWet, gSpark; vec3 gN;
        vec4 tx(float lay, float s, out vec2 n) { vec3 c = vec3(vWP.x * s, -vWP.z * s, lay); n = texture(tNrm, c).rg * 2.0 - 1.0; return texture(tAlb, c); }
        void ground(inout vec3 dif) {
          float r = length(vWP.xz - uGlobeC.xy); if (uGlobe > .001 && r > mix(1e5, uRim.w, step(.001, uGlobe))) discard;
          vec2 uv = (vWP.xz - uG.xy) * uG.z; vec3 a = texture2D(tG1, uv).rgb, soft = texture2D(tG1, uv, 3.2).rgb, b = texture2D(tG2, uv).rgb;
          float dist = length(vWP - cameraPosition), near = 1.0 - smoothstep(60.0, 260.0, dist);
          float n1 = fbm3(vWP.xz * .16), n2 = fbm3(vWP.xz * .9 + 31.0), n3 = vnoise(vWP.xz * 7.0);
          float stone = smoothstep(.22, .52, a.r), tar = smoothstep(.38, .62, a.g), path = smoothstep(.25, .6, b.g), wood = b.b;
          vec2 nc, na, ns, ns2; vec4 cob = tx(8.0, .42, nc), asp = tx(9.0, .22, na), sno = tx(10.0, .21, ns); tx(10.0, .047, ns2);
          vec3 hard = cob.rgb * vec3(1.02, 1.0, .98) * (.62 + .62 * cob.a); float hh = cob.a; vec2 hn = nc;
          // the white lattice laid into the square and Strada Republicii
          vec2 q = mat2(.8480, -.5299, .5299, .8480) * vWP.xz; vec2 l = abs(fract(q / 3.6) - .5) * 3.6, l2 = abs(fract(vec2(q.x + q.y, q.x - q.y) / 7.2) - .5) * 7.2;
          float line = max(smoothstep(.16, .10, 1.8 - max(l.x, l.y)), 0.0), pl = smoothstep(.4, .6, b.r); hard = mix(hard, vec3(.40, .39, .36) * (.7 + .4 * cob.a), line * pl * .85);
          hard = mix(hard, asp.rgb, tar); hh = mix(hh, .5, tar); hn = mix(hn, na * .6, tar);
          float paved = max(stone, tar);
          // how much snow is left: deep on gardens and slopes, swept in the squares, pushed to the edges of the streets
          float edge = max(smoothstep(.02, .42, soft.b) * .55, (1.0 - smoothstep(.55, .95, max(soft.r, soft.g))) * .8);
          float keep = mix(1.15, .26 + .34 * n1 + .40 * edge - .10 * pl, stone); keep = mix(keep, .30 + .26 * n1 + .62 * edge + .10 * sin(n2 * 9.0), tar);
          keep = mix(keep, keep - .28 * path, 1.0 - paved); keep *= uSnow;
          float s = smoothstep(.30, .52, keep + (n2 - .45) * .55 - (hh - .45) * .55 * paved);
          float leaf = wood * smoothstep(.42, .70, fbm3(vWP.xz * .23 + 9.0)) * .55 + smoothstep(.55, .95, 1.0 - vWN.y) * .8 * smoothstep(.35, .6, n2);
          vec3 soil = mix(vec3(.105, .080, .058), vec3(.17, .165, .16), smoothstep(.12, .30, 1.0 - vWN.y)) * (.6 + .8 * n2);
          vec3 white = mix(vec3(.80, .825, .86), sno.rgb, .45) * (.95 + .08 * n3); white = mix(white, white * vec3(.80, .77, .73), path * .7 + stone * .32 + tar * .5);
          hard = mix(hard, white, s); hard = mix(hard, soil, leaf * (1.0 - paved));
          dif = hard; gWet = (1.0 - s) * paved * uWet * (1.0 - .45 * n1); float pud = smoothstep(.50, .66, fbm3(vWP.xz * .33 + 50.0)) * (1.0 - .8 * pl) * smoothstep(.6, .3, hh);
          gRo = mix(mix(.62, .26, clamp(gWet, 0.0, 1.0)), .90, s); gRo = mix(gRo, .10, pud * gWet); gRo = mix(gRo, .95, leaf * (1.0 - paved));
          vec2 nn = mix(hn * (1.0 - .8 * pud * gWet), ns * .75 + ns2 * .9 + (vec2(vnoise(vWP.xz * 2.3), vnoise(vWP.zx * 2.3 + 7.0)) - .5) * .35, s) * mix(.35, 1.0, near);
          gN = normalize(vWN + vec3(nn.x, 0.0, -nn.y) * .9); gAO = 1.0 - .55 * smoothstep(.10, .62, soft.b) * (1.0 - a.b); gAO *= 1.0 - .38 * wood; gAO *= mix(1.0, .72 + .28 * hh, paved * (1.0 - s));
          vec2 g = floor(vWP.xz * 26.0); float gl = hash12(g); vec3 v = normalize(cameraPosition - vWP); gSpark = step(.985, gl) * pow(max(dot(normalize(vec3(hash12(g + 3.1) - .5, 1.2, hash12(g + 7.7) - .5)), normalize(v + uSunDir)), 0.0), 60.0) * s * near * smoothstep(24.0, 6.0, dist);
          gWet *= 1.0 - .0 * near;
        }`)
        .replace('#include <map_fragment>', 'ground(diffuseColor.rgb);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRo;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse += lampIrr(vWP, gN, 0.0) * RECIPROCAL_PI * material.diffuseContribution;
          reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO; reflectedLight.directDiffuse *= .7 + .3 * gAO; reflectedLight.directSpecular *= mix(1.0, .22, smoothstep(.6, .9, gRo)); reflectedLight.directSpecular += directLight.color * gSpark * 2.2;`)
        .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, 1.0 - clamp(gWet, 0.0, 1.0) * .9);')
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWP);');
    });
    return m;
  }

  // the mountains around: rings that start on the edge of the detailed square
  buildFar() {
    const rings = [1200, 1290, 1420, 1600, 1830, 2100, 2450, 2850, 3300, 3850, 4500, 5250, 6100, 7100, 8250, 9500, 10900, 12500, 14300, 16300, 18600], n = 56, p = [], idx = [], M = n * 4;
    rings.forEach((R, ri) => {
      for (let k = 0; k < M; k++) {
        const s = Math.floor(k / n), t = (k % n) / n * 2 - 1; let x, z; if (s === 0) { x = t; z = -1; } else if (s === 1) { x = 1; z = t; } else if (s === 2) { x = -t; z = 1; } else { x = -1; z = -t; }
        const m = smoothstep(1200, 5000, R), l = Math.hypot(x, z); x = lerp(x, x / l * 1.0, m) * R; z = lerp(z, z / l * 1.0, m) * R;
        const X = GLOBE.cx + x, Zz = GLOBE.cz + z, h = ri === 0 ? this.at(clamp(X, GLOBE.cx - HALF + .1, GLOBE.cx + HALF - .1), clamp(Zz, GLOBE.cz - HALF + .1, GLOBE.cz + HALF - .1)) : this.farAt(X, Zz) + fbm2(X / 420, Zz / 420, 3) * 26 * smoothstep(1500, 3500, R) * smoothstep(40, 200, this.farAt(X, Zz));
        p.push(X, h - (ri === 0 ? .3 : 0), Zz);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < M; k++) { const a = r * M + k, b = r * M + (k + 1) % M, c = a + M, d = b + M; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }); m.fog = false;
    addShaderHook(m, 'far', (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = objectNormal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWN;\n${GLSL_NOISE}\n${SKY_GLSL}\n${FOG_GLSL}`)
        .replace('#include <map_fragment>', `{ float st = 1.0 - normalize(vWN).y, h = vWP.y, n = fbm5(vWP.xz * .0035), f = fbm3(vWP.xz * .022);
          float wood = smoothstep(.26, .40, n + st * 2.2 + smoothstep(-20.0, 90.0, h) * .16) * smoothstep(1320.0, 1080.0, h + f * 160.0) * smoothstep(-70.0, 10.0, h + st * 200.0); float g1 = vnoise(vWP.xz * .11), g2 = vnoise(vWP.xz * .33);
          vec3 trees = mix(vec3(.060, .066, .058), vec3(.13, .105, .090), smoothstep(.4, .6, fbm3(vWP.xz * .006 + 40.0))); trees = mix(trees, vec3(.50, .54, .60), clamp(.02 + .30 * f + .26 * (g1 - .5) + .22 * (g2 - .5), 0.0, 1.0));
          diffuseColor.rgb = mix(vec3(.78, .80, .84), trees, wood * (.86 + .14 * g1)); }`)
        .replace('#include <normal_fragment_maps>', `{ vec2 e = vec2(14.0, 0.0); float h0 = fbm3(vWP.xz * .0065), hx = fbm3((vWP.xz + e.xy) * .0065), hz = fbm3((vWP.xz + e.yx) * .0065); vec3 nn = normalize(normalize(vWN) - vec3(hx - h0, 0.0, hz - h0) * 5.5 * smoothstep(.02, .16, 1.0 - normalize(vWN).y + .02)); normal = normalize((viewMatrix * vec4(nn, 0.0)).xyz); }`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular *= .3;') // forest and snow do not shine
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif (uGlobe > .001) { float r = length(vWP.xz - uGlobeC.xy); if (hash12(gl_FragCoord.xy) < uGlobe * 1.02) discard; }')
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWP);');
    });
    this.farMesh = new THREE.Mesh(g, m); this.farMesh.receiveShadow = false; this.farMesh.frustumCulled = false; return this.farMesh;
  }
}

export function distSeg(x, z, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }
export function inPoly(p, x, z) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
export function distPoly(p, x, z) { if (inPoly(p, x, z)) return 0; let d = 1e9; for (let i = 0; i < p.length; i++) d = Math.min(d, distSeg(x, z, p[i], p[(i + 1) % p.length])); return d; }
