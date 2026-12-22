(() => {
  'use strict';

  /* ====================================================================
     Story: a small deterministic simulation, baked once at start-up.
     Everything on screen is a pure function of the time inside the loop.
     ==================================================================== */

  const LOOP = 67.5;

  // The plot, in seconds. Three producers are listed back to front.
  const ALL_UP = 12.5;
  const FLOOD = ALL_UP + 7.5;
  const LIMIT = FLOOD + 10;
  const OPEN = LIMIT + 1.5;
  // Traffic eases to just under the limit, holds there for five seconds without a single 429, then fades out.
  const EASE = OPEN + 6.5;
  const STEADY = OPEN + 14.5;
  const DECLINE = OPEN + 20.2;
  const QUIET = OPEN + 27.2;
  const LIFT = OPEN + 29.5;
  const CRASH = [6.7, 5.3, 8.1].map((s) => FLOOD + s);
  const REPAIR = [1.8, 1.4, 2.2].map((s) => LIMIT + s);
  const REBUILD = 1.7;

  const SIZE = 0.54;
  const PITCH = 0.6;
  const TUBE_IN = -3.55;
  const TUBE_OUT = 3.15;
  const HEAD = TUBE_OUT - 0.45;

  // Queue length that adds / removes pod 2, 3, 4 and 5.
  const SCALE_UP = [3, 5, 7, 9];
  const SCALE_DOWN = [1, 3, 5, 7];
  const UP_COOLDOWN = 1.6;
  const DOWN_COOLDOWN = 2.5;

  const FORM = 0.9;
  const FLIGHT_IN = 1.15;
  const FLIGHT_OUT = 0.95;
  const DIGEST = 1.05;
  const GROW = 1.7;
  const FLOW = 2.4;
  const FALL = 0.6;
  const HOP = 0.55;
  const SAMPLE_RATE = 60;

  // Messages per second. `limit` is what the rate limiter lets through; `steady` stays just below it.
  const RATE = { calm: 0.36, busy: 2.5, flood: 7, heavy: 4.7, steady: 2.1, limit: 2.5 };

  const TAU = Math.PI * 2;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const bump = (x, width) => Math.exp(-((x / width) ** 2));
  const easeInOut = (x) => { const k = clamp01(x); return k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2; };
  const easeOutBack = (x) => { const k = clamp01(x) - 1; return 1 + 2.1 * k * k * k + 1.1 * k * k; };

  function demand(t, load, backlog) {
    if (t < ALL_UP - 1) return RATE.calm + 2.2 * smooth(2, 5, t);
    if (t < FLOOD - FORM) return Math.max(1, RATE.busy + 0.6 * (13 - load));
    if (t < LIMIT) return RATE.flood;
    if (backlog) return RATE.heavy * 0.15;
    const launch = t + FORM;
    if (launch < DECLINE) return lerp(RATE.heavy, RATE.steady, smooth(EASE, STEADY, launch));
    return lerp(RATE.steady, RATE.calm, smooth(DECLINE, QUIET, launch));
  }

  function simulate() {
    const dt = 1 / 240;
    // It takes a few rounds until the end of one flows into the next without the slightest jump.
    const rounds = 6;
    const messages = [];
    const pods = Array.from({ length: 5 }, (_, k) => ({ on: k === 0, ready: 0, free: 0, done: 0, lives: [] }));
    const incoming = [], tube = [], heap = [];
    let lastScale = -9, lastHop = -9, owed = 0, turn = 0, tokens = 0;

    const enqueue = (m, t) => { m.enter = t; m.s = TUBE_IN; m.v = FLOW; m.pod = -1; m.track = []; tube.push(m); };

    for (let i = 0; i < (rounds * LOOP + 6) * 240; i++) {
      const t = i * dt;
      const now = (i % (LOOP * 240)) * dt;
      const origin = t - now;
      if (now === 0) { owed = 0.5; turn = 0; tokens = 1; }
      const waiting = tube.filter((m) => m.pod < 0);

      // Producers: whoever is still in one piece takes the next turn.
      const fit = [1, 0, 2].filter((p) => now + FORM < CRASH[p] - 0.1 || now > REPAIR[p] + REBUILD - 0.1);
      owed += demand(now, waiting.length + incoming.length, heap.length) * (now > FLOOD ? fit.length / 3 : 1) * dt;
      if (owed >= 1 && fit.length) {
        owed -= 1;
        const release = t + FORM;
        const m = { publisher: fit[turn++ % fit.length], release, due: release + FLIGHT_IN };
        messages.push(m);
        incoming.push(m);
      }

      // The entrance: walk in, spill over, or be turned away by the rate limiter.
      const limited = now >= OPEN && now < LIFT;
      tokens = Math.min(1.5, tokens + RATE.limit * dt);
      for (let k = 0; k < incoming.length; k++) {
        const m = incoming[k];
        if (m.due > t) continue;
        incoming.splice(k--, 1);
        const last = tube[tube.length - 1];
        const room = !last || last.s > TUBE_IN + PITCH * 0.95;
        if (limited && !(room && tokens >= 1 && waiting.length < 9)) {
          m.reject = t;
        } else if (room || m.hop) {
          if (limited) tokens -= 1;
          enqueue(m, t);
        } else {
          m.spill = t;
          m.slot = heap.length;
          heap.push(m);
        }
      }

      // Spilled messages climb back in, or are cleared away once the valve is open.
      const top = heap[heap.length - 1];
      if (top && t > top.spill + FALL + 0.25) {
        const last = tube[tube.length - 1];
        const quiet = !incoming.some((m) => m.due > t - 0.1 && m.due < t + HOP + 0.2);
        const calm = quiet && (!last || last.s > TUBE_IN + 0.12) && t - lastHop > 0.36;
        const gap = !incoming.some((m) => Math.abs(m.due - t - HOP) < 0.19);
        if (limited ? gap : calm) {
          heap.pop();
          top.hop = lastHop = t;
          top.due = t + HOP;
          incoming.push(top);
        }
      }

      // Autoscaler: watches nothing but the length of the queue.
      for (let k = 1; k < 5; k++) {
        const pod = pods[k];
        if (pod.on || !pods[k - 1].on || waiting.length < SCALE_UP[k - 1] || t - lastScale <= UP_COOLDOWN || now > LIMIT) continue;
        pod.on = true;
        pod.ready = pod.free = t + GROW;
        pod.lives.push({ born: t, stop: Infinity, leave: Infinity });
        lastScale = t;
      }
      for (let k = 4; k > 0; k--) {
        const pod = pods[k];
        const isLast = k === 4 || !pods[k + 1].on;
        // Like the real one, it waits for the storm to pass before it scales down.
        if (!pod.on || !isLast || now < DECLINE + DOWN_COOLDOWN || waiting.length > SCALE_DOWN[k - 1] || t - lastScale <= DOWN_COOLDOWN) continue;
        pod.on = false;
        const life = pod.lives[pod.lives.length - 1];
        life.stop = t;
        // A stopped pod still finishes the message it is working on.
        life.leave = pod.free === Infinity ? Infinity : Math.max(t, pod.done);
        lastScale = t;
      }

      // The pod that has been idle the longest takes the first message.
      const head = waiting[0];
      if (head && head.s > HEAD - 0.12) {
        const idle = pods.filter((p) => p.on && t >= p.ready && t >= p.free).sort((a, b) => a.free - b.free)[0];
        if (idle) {
          head.pod = pods.indexOf(idle);
          head.taken = t;
          idle.free = Infinity;
        }
      }

      // Messages slide through the queue and lean softly on each other.
      for (let n = 0; n < tube.length; n++) {
        const m = tube[n];
        const front = tube[n - 1];
        m.a = (FLOW - m.v) * 3.2;
        if (front) {
          const overlap = PITCH - (front.s - m.s);
          if (overlap > 0) {
            const push = 900 * overlap + 34 * (m.v - front.v);
            m.a -= push;
            if (front.pod < 0) front.a += Math.max(0, push) * 0.35;
          }
        }
        if (m.pod < 0 && m.s > HEAD) m.a -= 1100 * (m.s - HEAD) + 46 * m.v;
      }
      for (const m of tube) {
        m.v += m.a * dt;
        m.s += m.v * dt;
        if (i % (240 / SAMPLE_RATE) === 0) {
          if (!m.track.length) m.first = t;
          m.track.push(m.s);
        }
      }
      while (tube.length && tube[0].s > TUBE_OUT + 0.12) {
        const m = tube.shift();
        const pod = pods[m.pod];
        m.exit = t;
        m.exitAt = m.s;
        m.exitSpeed = m.v;
        m.arrive = t + FLIGHT_OUT;
        pod.done = m.arrive + DIGEST;
        pod.free = pod.done - 0.35;
        const life = pod.lives[pod.lives.length - 1];
        if (life && life.stop !== Infinity && life.leave === Infinity) life.leave = pod.done;
      }
    }

    const opening = (rounds - 1) * LOOP;
    const inCycle = (t) => t >= opening && t < opening + LOOP;
    const local = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) =>
      [k, ['release', 'spill', 'hop', 'enter', 'reject', 'first', 'taken', 'exit', 'arrive', 'born', 'stop', 'leave'].includes(k) ? v - opening : v]));
    return {
      messages: messages.filter((m) => inCycle(m.release)).map(({ s, v, a, due, track, ...m }) => ({ ...local(m), track: track && Float32Array.from(track) })),
      lives: pods.map((p) => p.lives.filter((l) => inCycle(l.born)).map(local)[0]),
    };
  }

  const story = simulate();

  // Time slows down as the first producer bursts open, and lets go when the pieces start to fall.
  // From here on `t` is the time inside the story and `clock` is what the audience experiences.
  const SLOW = { from: CRASH[1] + 0.02, to: CRASH[1] + 0.95, pace: 0.2 };
  const slowness = (t) => smooth(SLOW.from, SLOW.from + 0.06, t) * (1 - smooth(SLOW.to - 0.35, SLOW.to, t));
  const TICKS = 200;
  const clocks = new Float64Array(LOOP * TICKS + 1);
  for (let i = 1; i < clocks.length; i++) clocks[i] = clocks[i - 1] + 1 / TICKS / lerp(1, SLOW.pace, slowness((i - 0.5) / TICKS));
  const SHOW = clocks[clocks.length - 1];
  const clockAt = (t) => { const f = clamp01(t / LOOP) * (clocks.length - 1), i = Math.min(clocks.length - 2, Math.floor(f)); return lerp(clocks[i], clocks[i + 1], f - i); };
  function storyAt(clock) {
    let low = 0, high = clocks.length - 1;
    while (high - low > 1) { const middle = (low + high) >> 1; if (clocks[middle] > clock) high = middle; else low = middle; }
    return (low + clamp01((clock - clocks[low]) / (clocks[high] - clocks[low]))) / TICKS;
  }

  // The figures on display. A message is waiting from the moment it reaches the queue, even if it has to
  // wait outside, until a pod claims it or the rate limiter turns it away.
  const queued = story.messages.map((m) => [m.spill ?? m.enter, m.taken ?? m.reject]).filter(([since]) => since !== undefined);
  const waitingAt = (t) => queued.reduce((sum, [since, until]) => sum + [t - LOOP, t, t + LOOP].filter((x) => x >= since && x < until).length, 0);
  const podsAt = (t) => 1 + story.lives.filter((life) => life && t >= life.born && t < life.stop).length;

  // Requests per minute, to the nearest ten. Read twice a second, and it ignores the smallest wobbles.
  function perMinute(event) {
    const width = 1.1, times = story.messages.map((m) => m[event]).filter((at) => at !== undefined);
    let shown = 0;
    const table = Array.from({ length: LOOP * 2 }, (_, i) => {
      const exact = (60 / (width * Math.sqrt(TAU))) * times.reduce((sum, at) => sum + [-LOOP, 0, LOOP].reduce((s, lap) => s + Math.exp(-0.5 * ((at + lap - i / 2) / width) ** 2), 0), 0);
      return Math.abs(exact - shown) > 7 || exact < 3 ? (shown = Math.round(exact / 10) * 10) : shown;
    });
    return (t) => table[Math.min(table.length - 1, Math.floor(t * 2))];
  }
  const sentAt = perMinute('release'), servedAt = perMinute('arrive');

  /* ====================================================================
     Stage
     ==================================================================== */

  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const X = V3(1, 0, 0);
  const Y = V3(0, 1, 0);
  const Z = V3(0, 0, 1);

  const LINE = 0.64;
  const PLATE = { x: 6.1, z: 0.3, w: 5.3, d: 6, top: 0.14 };
  const POD = { size: 1.22, height: 1.12, raised: 1.16, sunk: 0.152 };
  const HUB = { x: 6.1, z: -4.75 };
  const PODS = [
    { x: 6.1, z: 0 },
    { x: 4.5, z: -1.6 },
    { x: 7.7, z: 1.6 },
    { x: 7.7, z: -1.6 },
    { x: 4.5, z: 1.6 },
  ];
  const PUBLISHERS = [-2.35, 0, 2.35].map((z) => V3(-6.35, 0.9, z));
  const CAPTIONS = [
    { text: 'PRODUCERS', x: -5.75, z: 3.9, width: 3.3 },
    { text: 'MESSAGE QUEUE', x: -0.1, z: 1.24, width: 4.6 },
    { text: 'CONSUMERS', x: PLATE.x, z: 3.9, width: 3.3 },
  ];
  const FIGURES = [
    { x: -5.75, z: 4.72, size: 0.56, places: 3, unit: 'RPM' },
    { x: -0.1, z: 2.16, size: 0.78, places: 2, unit: 'WAITING' },
    { x: PLATE.x, z: 4.72, size: 0.56, places: 3, unit: 'RPM' },
  ];
  const CAPTION_SIZE = 0.46;
  const CAPTION_DEPTH = 0.52;
  const AZIMUTH = 0.34;
  const ELEVATION = 0.62;
  const K8S_BLUE = 0x326ce5;

  const canvas = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0f1a);
  const camera = new THREE.PerspectiveCamera(24, 16 / 9, 4, 120);

  // The floor is polished: the scene is drawn a second time as seen from below it, small and without the
  // things that lie flat on the ground or would cost too much. Those are kept on a layer of their own.
  camera.layers.enable(1);
  const unreflected = (object) => { object.layers.set(1); return object; };
  const mirror = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const underneath = new THREE.PerspectiveCamera();
  underneath.matrixAutoUpdate = underneath.matrixWorldAutoUpdate = false;
  const reflection = { tMirror: { value: mirror.texture }, uMirror: { value: new THREE.Matrix4() }, uShine: { value: 1 } };

  function polish(material, shine) {
    const before = material.onBeforeCompile;
    material.customProgramCacheKey = () => `${before} ${shine}`;
    material.onBeforeCompile = (shader) => {
      before(shader);
      Object.assign(shader.uniforms, reflection);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uMirror; varying vec4 vMirror;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirror = uMirror * modelMatrix * vec4(position, 1.);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tMirror; uniform float uShine; varying vec4 vMirror;')
        .replace('#include <emissivemap_fragment>', /* glsl */`
          {
            // Crisp where things touch the floor, drawn out into soft streaks further away.
            vec2 at = vMirror.xy / vMirror.w;
            vec3 seen = vec3(0.);
            for (int i = 0; i < 7; i++) {
              float k = float(i) / 6.;
              seen += min(textureLod(tMirror, at + vec2(0., .05 * k * k), .4 + 3.8 * k).rgb, vec3(3.)) * (1. - .7 * k);
            }
            float grazing = 1. - saturate(dot(normal, normalize(vViewPosition)));
            totalEmissiveRadiance += seen / 4.55 * uShine * ${shine.toFixed(2)} * (.35 + 1.3 * grazing * grazing);
          }`);
    };
  }

  /* ---------- Light: one studio, shared by every material ---------- */

  const STUDIO = /* glsl */`
    float softbox(vec3 d, vec3 l, vec2 size, float edge) {
      float k = dot(d, l);
      if (k <= 0.) return 0.;
      vec3 u = normalize(cross(vec3(0., 1., 0.), l)), v = cross(l, u);
      vec2 q = abs(vec2(dot(d, u), dot(d, v)) / k) - size;
      return smoothstep(edge, -edge, length(max(q, 0.)) + min(max(q.x, q.y), 0.));
    }
    const vec3 KEY = vec3(-.500, .820, .278);
    vec3 studio(vec3 d) {
      vec3 c = mix(vec3(.012, .017, .030), vec3(.055, .072, .115), smoothstep(-.4, 1., d.y));
      c += softbox(d, normalize(vec3(-.36, .60, -.71)), vec2(.80, .26), .34) * vec3(.80, .89, 1.) * 1.35;
      c += softbox(d, KEY, vec2(.36, .24), .07) * vec3(1., .97, .93) * 6.5;
      c += softbox(d, normalize(vec3(.96, .26, .10)), vec2(.55, .05), .04) * vec3(.50, .70, 1.) * 3.;
      c += softbox(d, normalize(vec3(.36, .10, .93)), vec2(1., .035), .035) * vec3(.92, .96, 1.) * 1.5;
      return c;
    }`;

  {
    const dome = new THREE.Scene();
    dome.add(new THREE.Mesh(
      new THREE.SphereGeometry(10, 64, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 vD; ${STUDIO} void main() { gl_FragColor = vec4(studio(normalize(vD)), 1.); }`,
      }),
    ));
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(dome, 0, 0.1, 50).texture;
    pmrem.dispose();
  }

  const key = new THREE.SpotLight(0xfff4e6, 2500, 0, 0.44, 1, 2);
  key.target.position.set(1, 0, -0.4);
  key.position.set(-0.5, 0.82, 0.278).multiplyScalar(26).add(key.target.position);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 14;
  key.shadow.camera.far = 40;
  key.shadow.radius = 9;
  key.shadow.blurSamples = 18;
  key.shadow.bias = -0.0004;
  scene.add(key, key.target);

  const aluminium = new THREE.MeshStandardMaterial({ color: 0xb4bfd0, metalness: 0.9, roughness: 0.3 });
  const graphite = new THREE.MeshStandardMaterial({ color: 0x222c3f, metalness: 0.75, roughness: 0.36, envMapIntensity: 1.1 });
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xdfe6f1, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 0.8 });

  /* ---------- Geometry: everything is square, nothing is sharp ---------- */

  const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const rect = (w, h) => [[w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]];
  const polygon = (n, r) => Array.from({ length: n }, (_, i) => { const a = TAU / 4 + (i / n) * TAU; return [r * Math.cos(a), r * Math.sin(a)]; });
  const circle = (r, n = 96) => Array.from({ length: n }, (_, i) => { const c = Math.cos((i / n) * TAU), s = Math.sin((i / n) * TAU); return { x: r * c, y: r * s, nx: c, ny: s }; });

  // Rounds the corners of a convex, counter-clockwise polygon.
  function rounded(corners, radius, steps = 10) {
    return corners.flatMap(([x, y], i) => {
      const [px, py] = corners[(i + corners.length - 1) % corners.length];
      const [qx, qy] = corners[(i + 1) % corners.length];
      const [ax, ay] = unit(x - px, y - py);
      const [bx, by] = unit(qx - x, qy - y);
      const from = Math.atan2(-ax, ay);
      let turn = Math.atan2(-bx, by) - from;
      if (turn < 0) turn += TAU;
      const reach = radius / (1 + ay * by + ax * bx);
      const cx = x - (ay + by) * reach, cy = y + (ax + bx) * reach;
      return Array.from({ length: steps + 1 }, (_, k) => {
        const nx = Math.cos(from + (turn * k) / steps), ny = Math.sin(from + (turn * k) / steps);
        return { x: cx + nx * radius, y: cy + ny * radius, nx, ny };
      });
    });
  }

  function solid(position, normal, index) {
    const p = [V3(), V3(), V3()], n = [V3(), V3(), V3()];
    for (let i = 0; i < index.length; i += 3) {
      for (let k = 0; k < 3; k++) { p[k].fromArray(position, index[i + k] * 3); n[k].fromArray(normal, index[i + k] * 3); }
      p[1].sub(p[0]); p[2].sub(p[0]); p[1].cross(p[2]);
      if (p[1].dot(n[0].add(n[1]).add(n[2])) < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    return geometry;
  }

  const strip = (index, a, b, c, d) => index.push(a, b, c, b, d, c);

  // A plate: outline in XY, thickness along Z, bevelled edges.
  function slab(outline, height, bevel) {
    const position = [], normal = [], index = [], n = outline.length, rings = [];
    for (const [from, base] of [[-1, bevel], [0, height - bevel]]) {
      for (let k = 0; k <= 6; k++) {
        const a = (from + k / 6) * (TAU / 4);
        rings.push([bevel * (1 - Math.cos(a)), base + bevel * Math.sin(a), Math.cos(a), Math.sin(a)]);
      }
    }
    for (const [inset, z, out, up] of rings) {
      for (const o of outline) {
        position.push(o.x - o.nx * inset, o.y - o.ny * inset, z);
        normal.push(o.nx * out, o.ny * out, up);
      }
    }
    for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) strip(index, r * n + i, r * n + ((i + 1) % n), (r + 1) * n + i, (r + 1) * n + ((i + 1) % n));
    for (const [z, up] of [[0, -1], [height, 1]]) {
      const c = position.length / 3;
      position.push(0, 0, z);
      normal.push(0, 0, up);
      for (const o of outline) { position.push(o.x - o.nx * bevel, o.y - o.ny * bevel, z); normal.push(0, 0, up); }
      for (let i = 0; i < n; i++) index.push(c, c + 1 + i, c + 1 + ((i + 1) % n));
    }
    return solid(position, normal, index);
  }

  // A frame: a small profile carried around an outline.
  function sweep(outline, profile) {
    const position = [], normal = [], index = [], n = outline.length, m = profile.length;
    for (const o of outline) {
      for (const p of profile) {
        position.push(o.x + o.nx * p.x, o.y + o.ny * p.x, p.y);
        normal.push(o.nx * p.nx, o.ny * p.nx, p.ny);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) strip(index, i * m + j, i * m + ((j + 1) % m), ((i + 1) % n) * m + j, ((i + 1) % n) * m + ((j + 1) % m));
    return solid(position, normal, index);
  }

  const lying = (geometry) => geometry.rotateX(-TAU / 4);
  const across = (geometry) => geometry.rotateY(TAU / 4);

  // A cube with plump edges.
  function pebble(w, h, d, r, steps = 5) {
    const cells = 2 * steps + 1;
    const geometry = new THREE.BoxGeometry(1, 1, 1, cells, cells, cells);
    const p = geometry.attributes.position, n = geometry.attributes.normal;
    const v = V3(), s = V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      s.set(Math.sign(v.x), Math.sign(v.y), Math.sign(v.z));
      v.addScaledVector(s, -0.5 / cells).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      p.setXYZ(i, s.x * (w / 2 - r) + v.x * r, s.y * (h / 2 - r) + v.y * r, s.z * (d / 2 - r) + v.z * r);
    }
    return geometry;
  }

  function add(geometry, material, x = 0, y = 0, z = 0, parent = scene) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /* ---------- Board ---------- */

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 90).rotateX(-TAU / 4),
    new THREE.MeshStandardMaterial({ color: 0x121a2a, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.55 }),
  );
  ground.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec2 vGround;
        // No grid marks underneath the lettering.
        float quiet(vec2 centre, vec2 size) { vec2 d = abs(vGround - centre) - size; return smoothstep(.05, .3, max(d.x, d.y)); }`)
      .replace('#include <color_fragment>', /* glsl */`
        {
          vec2 cell = abs(fract(vGround / .6) - .5) * .6;
          float size = fwidth(vGround.x) + fwidth(vGround.y);
          float mark = 1. - smoothstep(.022, .022 + size, max(cell.x, cell.y));
          ${[...CAPTIONS, ...FIGURES.map(({ x, z }) => ({ x, z, width: 2.9 }))].map(({ x, z, width }) => `mark *= quiet(vec2(${x.toFixed(2)}, ${z.toFixed(2)}), vec2(${(width / 2).toFixed(2)}, ${(CAPTION_DEPTH / 2).toFixed(2)}));`).join('\n          ')}
          diffuseColor.rgb += vec3(.035, .055, .105) * mark * exp(-dot(vGround, vGround) * .012);
        }`);
  };
  ground.receiveShadow = true;
  polish(ground.material, 0.42);
  scene.add(unreflected(ground));

  const plate = add(lying(slab(rounded(rect(PLATE.w, PLATE.d), 0.55, 16), PLATE.top, 0.05)), graphite.clone(), PLATE.x, 0, PLATE.z);
  plate.material.color.set(0x1a2335);
  polish(plate.material, 0.4);
  unreflected(plate);
  plate.receiveShadow = true;

  /* ---------- Circuit traces: how the autoscaler hears and speaks ---------- */

  const flow = { value: 0 };

  function fillet(points, radius) {
    const path = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i];
      const reach = Math.min(radius, Math.hypot(points[i - 1][0] - x, points[i - 1][1] - y) / 2, Math.hypot(points[i + 1][0] - x, points[i + 1][1] - y) / 2);
      const [ax, ay] = unit(points[i - 1][0] - x, points[i - 1][1] - y);
      const [bx, by] = unit(points[i + 1][0] - x, points[i + 1][1] - y);
      for (let k = 0; k <= 8; k++) {
        const b = (k / 8) ** 2 * reach, a = (1 - k / 8) ** 2 * reach;
        path.push([x + ax * a + bx * b, y + ay * a + by * b]);
      }
    }
    path.push(points[points.length - 1]);
    return path;
  }

  function ribbon(path, width, height) {
    const position = [], along = [], index = [];
    let length = 0;
    path.forEach(([x, z], i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      const [tx, tz] = unit(b[0] - a[0], b[1] - a[1]);
      if (i) length += Math.hypot(x - a[0], z - a[1]);
      for (const side of [-1, 1]) {
        position.push(x - (tz * side * width) / 2, height(x, z), z + (tx * side * width) / 2);
        along.push(length, side);
      }
      if (i) strip(index, 2 * i - 2, 2 * i - 1, 2 * i, 2 * i + 1);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 2));
    geometry.setIndex(index);
    return { geometry, length };
  }

  const onPlate = (x, z) => x > PLATE.x - PLATE.w / 2 && z > PLATE.z - PLATE.d / 2 + 0.05;

  function trace(points) {
    const { geometry, length } = ribbon(fillet(points, 0.24), 0.06, (x, z) => (onPlate(x, z) ? PLATE.top + 0.008 : 0.01));
    const uniforms = { uHead: { value: 0 }, uLevel: { value: 0 }, uPulse: { value: -9 }, uFlow: flow };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 along; varying vec2 vAlong; void main() { vAlong = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`
        uniform float uHead, uLevel, uPulse, uFlow;
        varying vec2 vAlong;
        void main() {
          float core = 1. - smoothstep(.5, 1., abs(vAlong.y));
          float lit = uLevel * (1. - smoothstep(uHead - .2, uHead, vAlong.x));
          float beat = .5 + .5 * smoothstep(-.6, 1., sin(vAlong.x * 6. - uFlow));
          float d = (vAlong.x - uPulse) / .3;
          vec3 c = vec3(.032, .050, .092) + vec3(.06, .24, 1.) * lit * beat * 1.25 * core + vec3(.45, .72, 1.) * 3.4 * exp(-d * d) * core;
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    scene.add(unreflected(mesh));
    return { uniforms, length };
  }

  /* ---------- Queue: a square glass tunnel on a rail ---------- */

  const gateAt = SCALE_UP.map((n) => HEAD - (n - 1.5) * PITCH);
  const tunnelOutline = rounded(rect(0.8, 0.8), 0.19, 12);

  add(lying(slab(rounded(rect(7.3, 1.2), 0.2, 10), 0.13, 0.035)), graphite, -0.24, 0, 0).receiveShadow = true;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, roughness: 0, ior: 1.4, thickness: 0.07, dispersion: 0.6,
    attenuationColor: new THREE.Color(0xa9c8ff), attenuationDistance: 1.4, envMapIntensity: 1, side: THREE.DoubleSide,
  });
  // Sharp refraction instead of the default blurred lookup.
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_pars_fragment>',
      THREE.ShaderChunk.transmission_pars_fragment.replace(/return textureBicubic\([^;]*;/, 'return texture2D( transmissionSamplerMap, fragCoord.xy );'));
  };
  unreflected(add(across(sweep(tunnelOutline, rounded(rect(0.055, 6.7), 0.025, 6))), glass, (TUBE_IN + TUBE_OUT) / 2 - 0.05, LINE, 0)).castShadow = false;
  const portal = across(sweep(tunnelOutline, rounded(rect(0.15, 0.24), 0.05, 6)));
  add(portal, aluminium, TUBE_IN - 0.2, LINE, 0);
  add(portal, aluminium, TUBE_OUT + 0.08, LINE, 0);

  const SLOTS = 11;
  const slots = new THREE.InstancedMesh(pebble(0.42, 0.035, 0.07, 0.016, 3), new THREE.MeshBasicMaterial(), SLOTS);
  for (let i = 0; i < SLOTS; i++) {
    slots.setMatrixAt(i, new THREE.Matrix4().makeTranslation(HEAD - i * PITCH, 0.135, 0.52));
    slots.setColorAt(i, new THREE.Color(0));
  }
  scene.add(slots);

  const glowing = () => new THREE.MeshBasicMaterial({ color: 0 });
  const gateFrame = across(sweep(rounded(rect(0.98, 0.98), 0.24, 12), rounded(rect(0.06, 0.11), 0.02, 5)));
  const gateLight = across(sweep(rounded(rect(1.05, 1.05), 0.275, 12), rounded(rect(0.014, 0.03), 0.006, 3)));
  const gates = gateAt.map((x, k) => {
    add(gateFrame, graphite, x, LINE, 0);
    const light = add(gateLight, glowing(), x, LINE, 0);
    light.castShadow = false;
    const lane = HUB.z + 0.3 - 0.2 * k;
    return { light, wire: trace([[x, -0.6], [x, lane], [HUB.x - 0.92, lane]]) };
  });

  /* ---------- Kubernetes: the helm that steers the replicas ---------- */

  add(lying(slab(rounded(rect(1.8, 1.8), 0.36, 12), 0.2, 0.05)), graphite, HUB.x, 0, HUB.z).receiveShadow = true;
  const hubRing = add(lying(sweep(rounded(rect(1.42, 1.42), 0.28, 12), rounded(rect(0.035, 0.02), 0.008, 3))), glowing(), HUB.x, 0.2, HUB.z);
  hubRing.castShadow = false;

  const emblem = new THREE.Group();
  const badge = add(slab(rounded(polygon(7, 1.2), 0.3, 12), 0.26, 0.08),
    new THREE.MeshPhysicalMaterial({ color: K8S_BLUE, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.1, emissive: K8S_BLUE, emissiveIntensity: 0.25 }), 0, 0, 0, emblem);
  const helm = new THREE.Group();
  {
    const white = new THREE.MeshPhysicalMaterial({ color: 0xf4f7ff, roughness: 0.4, clearcoat: 0.5, emissive: 0xffffff, emissiveIntensity: 0.22 });
    const bar = (w, h) => slab(rounded(rect(w, h), Math.min(w, h) * 0.35, 6), 0.1, 0.025);
    add(sweep(circle(0.53), rounded(rect(0.095, 0.1), 0.03, 5)), white, 0, 0, 0.05, helm);
    add(sweep(circle(0.13, 48), rounded(rect(0.075, 0.1), 0.03, 5)), white, 0, 0, 0.05, helm);
    for (let i = 0; i < 7; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i / 7) * TAU;
      add(bar(0.066, 0.66), white, 0, 0.48, 0, arm);
      add(bar(0.13, 0.17), white, 0, 0.83, 0, arm);
      helm.add(arm);
    }
    helm.position.z = 0.255;
    emblem.add(helm);
    emblem.position.set(HUB.x, 1.62, HUB.z);
    const facing = V3(Math.sin(AZIMUTH) * Math.cos(0.5), Math.sin(0.5), Math.cos(AZIMUTH) * Math.cos(0.5));
    emblem.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(facing, V3(), Y));
    scene.add(emblem);
  }
  const hubLight = new THREE.PointLight(0x3f7bff, 6, 7, 2);
  hubLight.position.set(HUB.x, 0.9, HUB.z + 0.5);
  scene.add(hubLight);

  /* ---------- Markings: stencilled on, like military hardware ---------- */

  // Outlines from Saira Stencil One (SIL Open Font License 1.1): advance and path, 1000 units per em.
  const STENCIL = {
    'P': [645, 'M65 0L65 688L265 688L265 0L65 0ZM307 214L307 367L331 367Q363 367 379 370Q394 372 403 381L403 381Q412 389 415 405Q417 420 417 451L417 451Q417 482 415 498Q412 513 403 522L403 522Q394 530 378 533Q362 535 331 535L331 535L307 535L307 688L390 688Q464 688 511 674Q557 659 581 629L581 629Q604 601 612 559Q620 516 620 451L620 451Q620 389 613 348Q605 307 583 279L583 279Q558 247 512 231Q465 214 390 214L390 214L307 214Z'],
    'R': [674, 'M65 0L65 688L265 688L265 0L65 0ZM435 0L347 234L307 234L307 387L341 387Q372 387 388 390Q404 392 413 399L413 399Q421 406 424 420Q427 434 427 461L427 461Q427 488 424 503Q421 517 413 524L413 524Q405 531 390 533Q374 535 341 535L341 535L307 535L307 688L410 688Q481 688 525 674Q569 660 593 631L593 631Q615 604 623 564Q630 524 630 461L630 461Q630 380 615 336L615 336Q594 280 541 257L541 257L645 0L435 0Z'],
    'O': [698, 'M447 -4L447 344Q447 431 446 458L446 458Q444 499 435 518Q426 536 406 540L406 540Q386 543 349 543L349 543Q306 543 293 539L293 539L293 695Q302 696 320 696L320 696L349 696Q461 696 523 679Q584 661 612 621L612 621Q638 584 645 524Q651 464 651 344L651 344Q651 239 647 183Q642 126 624 89L624 89Q604 47 563 25Q521 3 447 -4L447 -4ZM349 -8Q203 -8 139 24L139 24Q106 40 87 67Q68 94 59 134L59 134Q51 169 49 215Q47 260 47 344L47 344Q47 449 52 505Q56 561 74 599L74 599Q94 640 135 662Q176 684 251 692L251 692L251 344Q251 285 253 231L253 231Q255 190 264 171Q272 152 292 149L292 149Q309 145 349 145L349 145Q390 145 405 148L405 148L405 -7Q396 -8 378 -8L378 -8L349 -8Z'],
    'D': [680, 'M65 0L65 688L265 688L265 0L65 0ZM307 0L307 153L315 153Q364 153 385 158Q405 162 415 179L415 179Q426 197 427 236L427 236Q429 286 429 344L429 344Q429 401 427 453L427 453Q425 492 415 510Q404 528 381 532L381 532Q358 535 315 535L315 535L307 535L307 688L315 688Q395 688 449 681Q502 674 537 659L537 659Q571 644 591 618Q611 592 620 553L620 553Q628 518 631 471Q633 423 633 344L633 344Q633 264 631 217Q628 170 620 135L620 135Q611 96 591 70Q571 44 537 29L537 29Q502 14 449 7Q395 0 315 0L315 0L307 0Z'],
    'U': [690, 'M345 -8Q240 -8 183 9Q126 26 99 64L99 64Q74 99 68 153Q62 207 62 314L62 314L62 688L262 688L262 274Q262 237 264 203L264 203Q266 176 273 164Q280 152 297 149L297 149Q312 145 345 145L345 145L368 145Q376 145 386 147L386 147L386 -7Q379 -8 366 -8L366 -8L345 -8ZM428 -5L428 688L628 688L628 314Q628 216 624 166Q620 116 602 82L602 82Q582 43 541 22Q500 1 428 -5L428 -5Z'],
    'C': [568, 'M293 532L293 695Q301 696 318 696L318 696L344 696Q411 696 475 686L475 686Q508 681 526 676L526 676L526 533Q511 534 476 538L476 538Q429 543 394 543L394 543Q355 543 332 541Q308 538 293 532L293 532ZM344 -8Q244 -8 186 10Q127 27 97 68L97 68Q68 107 58 172Q47 236 47 344L47 344Q47 439 55 498Q62 557 82 597L82 597Q103 638 144 661Q184 683 251 691L251 691L251 344Q251 288 253 236L253 236Q255 196 269 176Q282 156 311 151L311 151Q339 145 394 145L394 145Q451 145 491 150L491 150Q507 151 530 155L530 155L530 10Q481 -1 419 -5L419 -5Q385 -8 344 -8L344 -8Z'],
    'E': [616, 'M65 0L65 688L265 688L265 0L65 0ZM307 535L307 688L561 688L561 535L307 535ZM307 271L307 424L514 424L514 271L307 271ZM307 0L307 153L561 153L561 0L307 0Z'],
    'S': [612, 'M539 530Q506 534 423 541L423 541Q377 543 349 543L349 543Q313 543 281 541L281 541L281 696L306 696Q388 696 476 685L476 685Q504 681 539 674L539 674L539 530ZM374 -7L374 203Q374 224 371 234Q368 243 361 247Q354 250 337 252L337 252L214 267Q105 279 67 338L67 338Q50 363 44 399Q38 435 38 487L38 487Q38 598 95 647L95 647Q141 687 239 694L239 694L239 493Q239 480 240 471Q241 462 244 457L244 457Q247 451 254 449Q261 446 275 445L275 445L413 428Q456 422 483 413Q510 404 529 385L529 385Q574 338 574 218L574 218Q574 91 518 40L518 40Q493 17 458 7Q422 -4 374 -7L374 -7ZM321 -8Q221 -8 135 1L135 1Q84 6 58 11L58 11L58 157Q117 152 193 147L193 147Q241 145 261 145L261 145Q315 145 332 148L332 148L332 -8L321 -8Z'],
    'N': [716, 'M452 0L65 660L65 688L265 688L651 29L651 0L452 0ZM651 112L461 437L461 688L651 688L651 112ZM65 0L65 577L255 252L255 0L65 0Z'],
    'M': [885, 'M374 0L65 658L65 688L249 688L537 76L504 0L374 0ZM630 0L630 289L626 289L559 127L473 311L630 688L820 688L820 0L630 0ZM65 0L65 559L249 167L249 0L65 0Z'],
    'A': [687, 'M2 0L221 688L238 688L317 414L202 0L2 0ZM481 0L446 122L279 122L321 276L401 276L283 688L466 688L685 0L481 0Z'],
    'G': [660, 'M293 528L293 694Q333 696 359 696L359 696Q449 696 524 684L524 684Q562 680 597 672L597 672L597 529Q555 533 534 536L534 536Q517 537 479 541L479 541Q441 543 429 543L429 543Q368 543 340 541Q311 538 293 528L293 528ZM359 -8Q259 -8 200 7Q140 22 107 60L107 60Q74 98 61 165Q47 232 47 344L47 344Q47 439 56 500Q65 561 87 600L87 600Q110 640 149 661Q188 682 251 690L251 690L251 344Q251 273 255 236Q259 198 270 178L270 178Q282 157 305 149Q327 141 369 141L369 141L369 -8L359 -8ZM411 -6L411 264L340 264L340 409L600 409L600 17Q553 6 483 0L483 0Q449 -5 411 -6L411 -6Z'],
    'Q': [698, 'M512 -115L447 -2L447 344Q447 431 446 458L446 458Q444 499 435 518Q426 536 406 540L406 540Q386 543 349 543L349 543Q306 543 293 539L293 539L293 695Q302 696 320 696L320 696L349 696Q461 696 523 679Q584 661 612 621L612 621Q638 584 645 524Q651 464 651 344L651 344Q651 235 643 173Q634 110 604 69L604 69L736 -109L736 -115L512 -115ZM349 -8Q203 -8 139 24L139 24Q106 40 87 67Q68 94 59 134L59 134Q51 169 49 215Q47 260 47 344L47 344Q47 449 52 505Q56 561 74 599L74 599Q94 640 135 662Q176 684 251 692L251 692L251 344Q251 285 253 231L253 231Q255 190 264 171Q272 152 292 149L292 149Q309 145 349 145L349 145Q390 145 405 148L405 148L405 -6Q367 -8 349 -8L349 -8Z'],
    'T': [581, 'M9 528L9 688L572 688L572 528L9 528ZM190 0L190 488L390 488L390 0L190 0Z'],
    'L': [541, 'M65 0L65 688L265 688L265 0L65 0ZM307 0L307 161L521 161L521 0L307 0Z'],
    'I': [330, 'M65 0L65 688L265 688L265 0L65 0Z'],
    '6': [662, 'M521 534Q418 543 387 543Q351 543 329 540Q307 538 293 530L293 695Q308 696 339 696Q400 696 464 689Q529 682 577 672L577 529L521 534ZM160 11Q126 23 104 47Q83 71 71 109Q47 182 47 344Q47 440 56 502Q65 565 87 604Q109 644 148 664Q187 684 251 691L251 222Q251 193 256 178Q260 163 270 155Q279 148 292 146Q306 145 334 145L359 145Q367 145 379 147L379 -7Q373 -8 361 -8L342 -8Q275 -8 232 -4Q190 0 160 11ZM421 215Q421 240 417 254Q413 269 404 276Q395 283 380 285Q364 287 334 287Q310 287 293 284L293 419Q337 440 399 440Q457 440 495 434Q533 427 559 407Q587 385 601 343Q615 301 615 234Q615 172 606 130Q597 88 577 60Q555 32 517 16Q479 0 421 -5L421 215Z'],
    '7': [576, 'M31 688L546 688L546 547L540 533L31 533L31 688ZM314 493L522 493L308 0L89 0L314 493Z'],
    '8': [676, 'M104 43Q73 67 60 102Q47 136 47 184Q47 264 79 302Q107 334 172 349L172 353Q110 368 82 405Q53 442 53 515Q53 597 97 637Q147 682 257 692L257 483Q257 458 260 446Q262 433 271 427Q279 421 294 418Q309 416 338 416Q367 416 382 418Q397 421 406 427Q414 433 416 446Q419 458 419 483Q419 507 416 520Q414 533 406 540Q398 547 383 549Q368 551 338 551L317 551Q309 551 299 549L299 695Q305 696 318 696L338 696Q498 696 563 650Q595 627 609 594Q623 562 623 515Q623 442 594 405Q566 368 504 353L504 349Q569 334 597 302Q629 264 629 184Q629 143 620 112Q610 80 588 57Q540 7 425 -4L425 207Q425 232 421 246Q417 261 408 268Q399 275 384 277Q368 279 338 279Q308 279 292 277Q277 275 268 268Q259 261 255 246Q251 232 251 207Q251 183 254 170Q258 156 268 149Q277 142 293 140Q309 137 338 137L363 137Q371 137 383 139L383 -7Q376 -8 361 -8L338 -8Q170 -8 104 43Z'],
    '9': [662, 'M411 -3L411 466Q411 495 407 511Q402 526 392 534L392 534Q383 541 371 542Q358 543 328 543L328 543L303 543Q295 543 283 541L283 541L283 695Q289 696 301 696L301 696L320 696Q419 696 473 686Q526 675 557 642L557 642Q589 607 602 538Q615 468 615 344L615 344Q615 247 607 186Q598 124 576 85L576 85Q554 45 515 25Q475 4 411 -3L411 -3ZM263 248Q205 248 167 255Q129 262 104 282L104 282Q76 304 62 346Q47 387 47 454L47 454Q47 516 56 559Q65 601 86 629L86 629Q107 657 144 673Q181 688 241 693L241 693L241 473Q241 448 245 434Q249 420 258 413L258 413Q267 406 283 404Q299 401 328 401L328 401Q353 401 369 404L369 404L369 269Q325 248 263 248L263 248ZM369 -7Q294 -8 218 -1Q142 5 85 16L85 16L85 159Q133 154 191 150Q248 145 275 145L275 145Q311 145 333 148Q355 150 369 158L369 158L369 -7Z'],
    'W': [996, 'M166 29Q159 57 148 107L121 217L91 343L10 688L209 688L351 0L173 0L166 29ZM323 344L398 688L603 688L767 0L596 0L588 33L567 120L537 247Q518 324 501 398L495 398L461 247L450 196Q445 175 440 156Q436 137 432 120L412 33L404 0L393 0L323 344ZM727 350L787 688L986 688L904 343L874 217Q855 140 848 107L829 29L822 0L810 0L727 350Z'],
    'H': [716, 'M65 688L265 688L265 0L65 0L65 688ZM451 265L307 265L307 425L451 425L451 688L651 688L651 0L451 0L451 265Z'],
    ' ': [260, ''],
    '-': [379, 'M47 210L47 359L332 359L332 210L47 210Z'],
    '0': [660, 'M409 344Q409 431 408 458Q406 500 400 517Q393 534 378 538Q364 543 330 543Q315 543 293 541L293 695Q299 696 311 696L330 696Q435 696 492 678Q549 661 576 621Q601 584 607 524Q613 464 613 344Q613 236 608 180Q604 124 586 86Q566 44 524 22Q483 1 409 -5L409 344ZM84 68Q59 105 53 164Q47 223 47 344Q47 452 52 508Q56 564 74 602Q94 644 136 666Q177 687 251 693L251 344Q251 258 252 231Q254 191 261 171Q268 154 282 150Q296 145 330 145L350 145Q357 145 367 147L367 -7Q361 -8 349 -8L330 -8Q226 -8 168 10Q111 27 84 68Z'],
    '1': [402, 'M137 0L137 487L10 439L10 595L204 688L337 688L337 0L137 0Z'],
    '2': [614, 'M61 527L61 671Q188 699 323 696L323 696L323 540Q304 543 244 543L244 543Q195 543 123 535L123 535L61 527ZM47 0L47 101Q47 166 51 206Q55 246 68 275L68 275Q82 306 108 329Q133 351 177 369L177 369L294 416Q316 425 332 433Q348 440 354 447L354 447Q361 454 363 464Q365 473 365 491L365 491L365 695Q413 692 448 684Q482 675 507 656L507 656Q565 611 565 500L565 500Q565 404 533 357L533 357Q503 312 435 287L435 287L293 232Q275 225 264 219Q252 213 247 207L247 207Q242 201 241 191Q240 181 240 158L240 158L240 0L47 0ZM282 0L282 156L565 156L565 0L282 0Z'],
    '3': [610, 'M51 529L51 672Q169 696 277 696L277 696Q300 696 311 695L311 695L311 540Q287 543 246 543L246 543Q221 543 175 541L175 541L51 529ZM359 -4L359 207Q359 229 356 242Q352 254 343 261L343 261Q328 271 276 271L276 271L166 271L166 424L276 424Q302 424 317 426Q332 428 340 434L340 434Q348 440 351 451Q353 461 353 483L353 483L353 692Q461 681 509 638Q557 594 557 515L557 515Q557 442 529 405Q500 368 438 353L438 353L438 349Q503 334 531 302L531 302Q563 264 563 184L563 184Q563 100 523 57L523 57Q477 8 359 -4L359 -4ZM283 -8Q228 -8 157 0Q86 7 47 16L47 16L47 159Q168 145 263 145L263 145Q285 145 317 147L317 147L317 -7Q307 -8 283 -8L283 -8Z'],
    '4': [654, 'M30 133L30 269L254 688L472 688L161 133L30 133ZM349 0L349 133L209 133L295 286L350 286L425 423L545 423L545 286L629 286L629 133L545 133L545 0L349 0Z'],
    '5': [628, 'M377 -4L377 215Q377 241 374 255Q370 268 359 275L359 275Q348 282 329 285Q310 287 274 287L274 287Q208 287 134 281L134 281Q87 277 73 276L73 276L73 688L242 688L242 434L275 437Q344 440 373 440L373 440Q492 440 541 383L541 383Q563 357 572 320Q581 282 581 230L581 230Q581 171 572 131Q563 91 541 63L541 63Q519 35 479 19Q438 2 377 -4L377 -4ZM284 533L284 688L530 688L530 533L284 533ZM287 -8Q226 -8 167 -1Q107 6 65 16L65 16L65 159Q180 146 265 146L265 146Q312 146 335 148L335 148L335 -7Q319 -8 287 -8L287 -8Z'],
  };

  // Flat lettering in the XY plane, centred on the origin; `size` is one em.
  function stencil(text, size, spacing, stretch) {
    const path = new THREE.ShapePath();
    let x = 0, px = 0, py = 0;
    for (const letter of text) {
      const [advance, outline] = STENCIL[letter];
      for (const [, command, values] of outline.matchAll(/([MLCQ])([^MLCQZ]+)/g)) {
        const v = values.split(' ').map((n, i) => Number(n) + (i % 2 ? 0 : x));
        const [ex, ey] = v.slice(-2);
        if (command === 'M') path.moveTo(ex, ey);
        if (command === 'C') path.bezierCurveTo(...v);
        if (command === 'Q') path.quadraticCurveTo(...v);
        if (command === 'L') {
          // Short steps, so the letters can follow a rounded corner.
          const steps = Math.ceil(Math.hypot(ex - px, ey - py) / 50);
          for (let i = 1; i <= steps; i++) path.lineTo(lerp(px, ex, i / steps), lerp(py, ey, i / steps));
        }
        px = ex; py = ey;
      }
      x += advance + spacing;
    }
    return new THREE.ShapeGeometry(path.toShapes(), 5).center().scale(size / 1000, (size * stretch) / 1000, 1);
  }

  const floorPaint = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.47, 0.58, 0.78) });
  for (const { text, x, z } of CAPTIONS) {
    scene.add(unreflected(new THREE.Mesh(lying(stencil(text, CAPTION_SIZE, 130, 1.6)).translate(x, 0.012, z), floorPaint)));
  }
  {
    const ink = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.76, 1) });
    const name = lying(stencil('CLUSTER-01', CAPTION_SIZE / 2, 130, 1.6));
    name.computeBoundingBox();
    const { min, max } = name.boundingBox;
    scene.add(unreflected(new THREE.Mesh(name.translate(PLATE.x - PLATE.w / 2 + 0.42 - min.x, PLATE.top + 0.006, PLATE.z + PLATE.d / 2 - 0.3 - max.z), ink)));
    scene.add(new THREE.Mesh(lying(stencil('HPA', 0.46, 90, 1.3)).translate(HUB.x, 0.206, HUB.z + 0.33), ink));
  }

  // Live figures, set into the floor under each caption. Digits have fixed places, so nothing jitters.
  const DIGITS = [...'0123456789'].map((digit) => lying(stencil(digit, 1, 0, 1.6)));
  const figures = FIGURES.map(({ x, z, size, places, unit }) => {
    const ink = new THREE.MeshBasicMaterial();
    const pitch = 0.74 * size, height = 0.688 * 1.6;
    const label = lying(stencil(unit, size * 0.5, 120, 1.6));
    label.computeBoundingBox();
    const width = label.boundingBox.max.x - label.boundingBox.min.x;
    // The usual reading sits in the middle under the caption.
    const usual = unit === 'RPM' ? 3 : 1, edge = x + (usual * pitch - width - 0.18) / 2;
    scene.add(unreflected(new THREE.Mesh(label.translate(edge + 0.18 + width / 2, 0.012, z + (height * size) / 4), floorPaint)));
    const digits = Array.from({ length: places }, (_, i) => {
      const digit = unreflected(new THREE.Mesh(DIGITS[0], ink));
      digit.position.set(edge - (i + 0.5) * pitch, 0.012, z);
      digit.scale.setScalar(size);
      scene.add(digit);
      return digit;
    });
    return {
      ink,
      show(value) {
        digits.forEach((digit, i) => {
          digit.visible = i === 0 || value >= 10 ** i;
          digit.geometry = DIGITS[Math.floor(value / 10 ** i) % 10];
        });
      },
    };
  });

  // The rings of the queue carry the length at which they call for another pod.
  gates.forEach((gate, k) => {
    const tag = new THREE.Group();
    tag.position.set(gateAt[k], LINE + 0.77, 0);
    tag.rotation.set(-0.3, AZIMUTH, 0, 'YXZ');
    add(slab(rounded(rect(0.46, 0.46), 0.13, 8), 0.07, 0.022), graphite, 0, 0, -0.035, tag);
    gate.ink = new THREE.MeshBasicMaterial();
    add(stencil(String(SCALE_UP[k]), 0.36, 0, 1.15), gate.ink, 0, 0, 0.04, tag).castShadow = false;
    scene.add(tag);
  });

  /* ---------- Pods: modules that rise out of the cluster ---------- */

  const podBody = lying(slab(rounded(rect(POD.size, POD.size), 0.27, 12), POD.height, 0.075));
  const podScreen = lying(slab(rounded(rect(0.94, 0.94), 0.18, 10), 0.03, 0.012));
  const podSeam = lying(sweep(rounded(rect(POD.size, POD.size), 0.27, 12), rounded(rect(0.02, 0.04), 0.008, 3)));
  const socket = lying(sweep(rounded(rect(1.36, 1.36), 0.33, 12), rounded(rect(0.03, 0.02), 0.008, 3)));

  // The name wraps around the front of the module and travels with it.
  const stencilPaint = new THREE.MeshStandardMaterial({ color: 0x18202f, roughness: 0.6, metalness: 0.1 });
  function podName(k) {
    const geometry = stencil(`POD-${k + 1}`, 0.33, 0, 1.2);
    const { position, normal } = geometry.attributes;
    const corner = 0.27, flat = POD.size / 2 - corner;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const nx = (Math.sign(x) * Math.max(0, Math.abs(x) - flat)) / corner, nz = Math.sqrt(1 - nx * nx);
      position.setZ(i, flat + corner * nz + 0.005);
      normal.setXYZ(i, nx, 0, nz);
    }
    return geometry;
  }

  const pods = PODS.map((at, k) => {
    const body = add(podBody, ceramic, at.x, 0, at.z);
    add(podName(k), stencilPaint, 0, 0.72, 0, body).castShadow = false;
    const ui = { uOn: { value: 0 }, uProgress: { value: 0 }, uBusy: { value: 0 }, uHeat: { value: 0 } };
    const glassy = new THREE.MeshStandardMaterial({ color: 0x0a1020, roughness: 0.16, metalness: 0.3 });
    glassy.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, ui);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vScreen;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvScreen = position.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uOn, uProgress, uBusy, uHeat; varying vec2 vScreen;')
        .replace('#include <emissivemap_fragment>', /* glsl */`
          {
            vec2 q = abs(vScreen) - .24;
            float d = abs(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .11);
            float line = 1. - smoothstep(.018, .018 + fwidth(d) * 1.5, d);
            float turn = fract(atan(vScreen.x, -vScreen.y) / 6.2831853 + 1.);
            float done = uBusy * (1. - smoothstep(uProgress - .01, uProgress + .01, turn));
            totalEmissiveRadiance += line * uOn * (vec3(.03, .10, .36) + vec3(.35, .66, 1.) * 2.1 * done);
            totalEmissiveRadiance += vec3(1., .42, .07) * uHeat * 1.5 * exp(-dot(vScreen, vScreen) * 15.);
          }`);
    };
    const screen = add(podScreen, glassy, at.x, 0, at.z);
    screen.castShadow = false;
    const seam = add(podSeam, glowing(), at.x, 0, at.z);
    seam.castShadow = false;
    const rim = add(socket, glowing(), at.x, PLATE.top, at.z);
    rim.castShadow = false;

    const side = Math.sign(at.x - PLATE.x), front = at.z > 1;
    const port = HUB.x + side * (front ? 0.25 : 0.5), column = front ? at.x - side * 0.8 : at.x;
    const lane = front ? -3.1 : -3.32;
    const route = side
      ? [[port, HUB.z + 0.92], [port, lane], [column, lane], ...(front ? [[column, at.z], [at.x - side * 0.69, at.z]] : [[column, at.z - 0.69]])]
      : [[port, HUB.z + 0.92], [port, at.z - 0.69]];
    return {
      ...at, body, screen, seam, rim, ui, wire: trace(route), life: story.lives[k], gate: gates[k - 1],
      meals: story.messages.filter((m) => m.pod === k).map((m) => m.arrive),
    };
  });

  /* ---------- Producers: cubes that turn, layer by layer, until they break ---------- */

  // Small seeded generator: the same "random" break-up on every loop and every machine.
  const seeded = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  let random = seeded(11);
  const spread = (size) => (random() - 0.5) * 2 * size;
  const heading = (up = 0) => V3(spread(1), spread(1) + up, spread(1)).normalize();

  const CELL = 0.475;
  const CUBELET = 0.44;
  const CORNER = 0.085;
  const cells = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i || k || j < 0) cells.push([i, j, k]);

  // Every cubelet is scored along the very lines it will break along: one straight cut, then
  // both halves again, then the quarters. The last quarter is left in one piece.
  const CUTS = [
    [0.06, 0.53, 0.85, 0.028],
    [0.11, -0.72, 0.68, 0.019], [-0.56, -0.3, 0.77, 0.038],
    [0.62, 0.74, 0.25, -0.034], [0.47, 0.15, 0.87, -0.042], [0.7, -0.47, 0.53, -0.001], [0, 0, 0, -9],
  ].map((cut) => new THREE.Vector4(...cut).divideScalar(Math.hypot(...cut.slice(0, 3)) || 1));

  // Cuts a cubelet into clean, faceted pieces: solids between planes, with a bevel along every broken edge.
  function fracture() {
    const flat = CUBELET / 2 - CORNER, bevel = 0.012;
    // The skin: flat sides, round edges and corners, approximated by 98 planes.
    const skin = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) < 2) continue;
      const normal = V3(i, j, k).normalize();
      skin.push({ normal, limit: flat * normal.manhattanLength() + CORNER, inner: 0 });
    }

    return [0, 1, 2, 3, 4, 5, 7].map((piece) => {
      let node = 0;
      const planes = skin.concat([4, 2, 1].map((bit) => {
        const { x, y, z, w } = CUTS[node], side = piece & bit ? -1 : 1;
        node = 2 * node + (side > 0 ? 1 : 2);
        return { normal: V3(x, y, z).multiplyScalar(side), limit: w * side, inner: 1 };
      }));

      const position = [], normals = [], inner = [], index = [], corners = [], rims = new Map();
      const cornerAt = (p) => {
        const known = corners.findIndex(({ at }) => at.distanceToSquared(p) < 1e-9);
        return known < 0 ? corners.push({ at: p, copies: new Map() }) - 1 : known;
      };
      const vertex = (at, normal, plane) => {
        position.push(...at.clone().addScaledVector(normal, bevel));
        normals.push(...normal);
        return inner.push(plane.inner) - 1;
      };
      // Broken faces keep their own flat copy of a corner; the skin shares one, shaded round.
      const copy = (i, plane) => {
        const { at, copies } = corners[i], owner = plane.inner ? plane : skin;
        if (!copies.has(owner)) copies.set(owner, vertex(at, plane.inner ? plane.normal : at.clone().sub(at.clone().clampScalar(-flat, flat)).normalize(), plane));
        return copies.get(owner);
      };

      const centre = V3();
      let surface = 0, floor = { area: 0 };
      for (const plane of planes) {
        // A face of the slightly smaller solid; pushed back out, the gaps in between become the bevels.
        const { normal } = plane;
        const u = (Math.abs(normal.y) < 0.8 ? Y : X).clone().cross(normal).normalize(), v = normal.clone().cross(u);
        let points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => normal.clone().multiplyScalar(plane.limit - bevel).addScaledVector(u, a).addScaledVector(v, b));
        for (const other of planes) {
          if (other === plane || points.length < 3) continue;
          points = points.flatMap((p, k) => {
            const q = points[(k + 1) % points.length], limit = other.limit - bevel;
            const a = other.normal.dot(p) - limit, b = other.normal.dot(q) - limit;
            return [...(a <= 0 ? [p] : []), ...(a * b < 0 ? [p.clone().lerp(q, a / (a - b))] : [])];
          });
        }
        const ring = points.map(cornerAt).filter((i, k, all) => i !== all[(k + 1) % all.length]);
        if (ring.length < 3) continue;

        const middle = ring.reduce((sum, i) => sum.add(corners[i].at), V3()).divideScalar(ring.length);
        const hub = vertex(middle, normal, plane), own = ring.map((i) => copy(i, plane));
        let area = 0;
        ring.forEach((i, k) => {
          const next = (k + 1) % ring.length, j = ring[next], twin = rims.get(`${j},${i}`);
          index.push(hub, own[k], own[next]);
          area += corners[i].at.clone().sub(middle).cross(corners[j].at.clone().sub(middle)).length() / 2;
          if (twin && twin[1] !== own[k]) strip(index, own[k], own[next], twin[1], twin[0]);
          rims.set(`${i},${j}`, [own[k], own[next]]);
        });
        surface += area;
        centre.addScaledVector(middle, area);
        if (area > floor.area) floor = { area, normal, limit: plane.limit };
      }
      for (const { copies } of corners) if (copies.size > 2) index.push(...[...copies.values()].slice(0, 3));

      const geometry = solid(position, normals, index);
      geometry.setAttribute('inner', new THREE.Float32BufferAttribute(inner, 1));
      centre.divideScalar(surface);
      geometry.translate(-centre.x, -centre.y, -centre.z);
      return {
        geometry, centre, down: floor.normal, rest: floor.limit - floor.normal.dot(centre),
        radius: Math.max(...corners.map(({ at }) => at.distanceTo(centre))) * 0.62,
      };
    });
  }

  // Aluminium that can glow, crack, cool to dark steel and heal. Per instance: heat, crack, glow, steel / pattern flip, mend.
  function forged(centre) {
    const material = aluminium.clone();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uCuts = { value: CUTS };
      shader.uniforms.uCentre = { value: centre };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', /* glsl */`#include <common>
          attribute vec4 iState, iStyle;
          attribute float inner;
          uniform vec3 uCentre;
          varying vec3 vBody;
          varying vec4 vState;
          varying float vMend, vInner;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = (position + uCentre) * iStyle.xyz; vState = iState; vMend = iStyle.w; vInner = inner;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', /* glsl */`#include <common>
          uniform vec4 uCuts[${CUTS.length}];
          varying vec3 vBody;
          varying vec4 vState;
          varying float vMend, vInner;
          // Distance to the nearest line it breaks along.
          float fissure(vec3 p) {
            float edge = 9.;
            for (int i = 0, node = 0; i < 3; i++) {
              float d = dot(vec4(p, -1.), uCuts[node]);
              edge = min(edge, abs(d));
              node = 2 * node + (d < 0. ? 1 : 2);
            }
            return edge;
          }
          // Hot metal, from dull red to nearly white; blue while it is being mended.
          vec3 glowing(float k) { return mix(vec3(1., .56 * k * k, .16 * k * k * k), vec3(.22 * k, .30 + .32 * k, 1.), vMend) * k * k * 2.2; }`)
        .replace('#include <color_fragment>', /* glsl */`
          float split = fissure(vBody), skin = 1. - vInner;
          // The cracks run across the cube from one corner to the other.
          float grown = skin * smoothstep(0., .25, vState.y * 1.25 - .5 - dot(vBody, vec3(.9, .7, -.6)));
          float vein = smoothstep(.0045 + .0035 * vState.y, .0015, split) * grown;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20, .022, .014), smoothstep(0., .7, vState.x));
          diffuseColor.rgb *= mix(vec3(1.), vec3(.30, .32, .36), vState.w);
          diffuseColor.rgb *= 1. - .85 * smoothstep(.010, .003, split) * grown;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .2, vState.w);')
        .replace('#include <emissivemap_fragment>', /* glsl */`
          {
            float facing = saturate(dot(normal, normalize(vViewPosition)));
            float h = vState.x;
            totalEmissiveRadiance += mix(vec3(.34, .010, .002), vec3(.78, .070, .008), h) * h * h * mix(.10, 1., facing * facing);
            // Where it broke, the heart of the cubelet cools last.
            float heart = 1. - smoothstep(.02, .30, length(vBody));
            totalEmissiveRadiance += glowing(vState.z * (.30 + .70 * heart)) * vInner;
            totalEmissiveRadiance += glowing(vState.z) * (vein + .16 * grown * exp(-split * 60.));
          }`);
    };
    return material;
  }

  function crowd(geometry, centre, count) {
    const mesh = new THREE.InstancedMesh(geometry, forged(centre), count);
    const state = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const style = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(1), 4);
    geometry.setAttribute('iState', state);
    geometry.setAttribute('iStyle', style);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, state, style };
  }

  const wholeGeometry = pebble(CUBELET, CUBELET, CUBELET, CORNER, 4);
  wholeGeometry.setAttribute('inner', new THREE.Float32BufferAttribute(new Float32Array(wholeGeometry.attributes.position.count), 1));
  const whole = crowd(wholeGeometry, V3(), cells.length * PUBLISHERS.length);

  // Half turns, so that neighbouring cubelets do not crack alike.
  const FLIPS = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((s) => ({
    sign: V3(...s),
    quaternion: s.includes(-1) ? new THREE.Quaternion(...s.map((v) => (v > 0 ? 1 : 0)), 0) : new THREE.Quaternion(),
  }));

  const publishers = PUBLISHERS.map((at, index) => {
    add(lying(slab(rounded(rect(1.95, 1.95), 0.36, 12), 0.13, 0.04)), graphite, at.x, 0, at.z).receiveShadow = true;
    const light = new THREE.PointLight(0xff8a2a, 0, 6, 2);
    light.position.copy(at);
    scene.add(light);
    const core = add(pebble(1, 1, 1, 0.24, 4), glowing(), at.x, at.y, at.z);
    core.castShadow = false;
    const traits = cells.map((_, n) => ({ brittle: random() < 0.4, flip: FLIPS[(n * 7 + index) % 4], hash: random() }));
    return {
      index, at, light, core, traits, crash: CRASH[index], repair: REPAIR[index],
      releases: story.messages.filter((m) => m.publisher === index).map((m) => m.release),
    };
  });
  const brittle = publishers.reduce((sum, p) => sum + p.traits.filter((t) => t.brittle).length, 0);
  const shards = fracture().map((shard) => ({ ...shard, ...crowd(shard.geometry, shard.centre, brittle) }));

  /* ---------- Rate limiter: a relief valve clamped on the queue ---------- */

  const VALVE = { x: -2.84, turn: 1.25, top: 2.55 };
  const valve = new THREE.Group();
  valve.position.x = VALVE.x;
  scene.add(valve);
  const armour = slab(rounded(rect(1.56, 1.2), 0.17, 10), 0.17, 0.05);
  add(armour, ceramic, 0, 0.66, 0.5, valve);
  add(armour, ceramic, 0, 0.66, -0.67, valve);
  add(lying(slab(rounded(rect(1.44, 1.04), 0.1, 8), 0.24, 0.05)), graphite, 0, 1.07, 0, valve);
  add(lying(sweep(rounded(rect(0.8, 0.8), 0.18, 10), rounded(rect(0.13, 0.17), 0.04, 5))), aluminium, 0, 1.37, 0, valve);
  for (const [x, y] of [[-0.66, 1.13], [0.66, 1.13], [-0.66, 0.19], [0.66, 0.19]]) add(pebble(0.09, 0.09, 0.05, 0.02, 2), aluminium, x, y, 0.68, valve);
  {
    const label = (text, y, side, size = 0.3) => {
      const geometry = stencil(text, size, 25, 1.2);
      geometry.computeBoundingBox();
      add(geometry, stencilPaint, side - geometry.boundingBox.min.x, y, 0.676, valve).castShadow = false;
    };
    label('RATE', 0.94, -0.56);
    label('LIMITER', 0.63, -0.56);
    label(`${RATE.limit * 60} RPM`, 0.33, -0.56, 0.23);
  }
  const lamp = add(pebble(0.24, 0.24, 0.05, 0.022, 3), glowing(), 0.47, 0.94, 0.68, valve);
  lamp.castShadow = false;
  const chimney = [[0.74, 0], [0.655, 1]].map(([w, level]) => {
    const part = new THREE.Group();
    unreflected(add(lying(sweep(rounded(rect(w, w), 0.15, 10), rounded(rect(0.04, 0.6), 0.018, 4))), glass, 0, 0, 0, part)).castShadow = false;
    const post = w / 2 - 0.03;
    for (const x of [-post, post]) for (const z of [-post, post]) add(pebble(0.055, 0.62, 0.055, 0.02, 2), aluminium, x, 0, z, part);
    if (!level) add(lying(sweep(rounded(rect(w, w), 0.15, 10), rounded(rect(0.09, 0.07), 0.025, 4))), aluminium, 0, 0.29, 0, part);
    valve.add(part);
    return { part, level };
  });
  const crown = add(lying(sweep(rounded(rect(0.7, 0.7), 0.16, 10), rounded(rect(0.11, 0.11), 0.035, 5))), aluminium, 0, 0, 0, chimney[1].part);
  crown.position.y = 0.3;
  const flaps = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * 0.37, 0.37, 0);
    add(lying(slab(rounded(rect(0.36, 0.72), 0.06, 6), 0.045, 0.015)), ceramic, -side * 0.185, 0, 0, hinge);
    chimney[1].part.add(hinge);
    return { hinge, side };
  });

  /* ---------- Fragments of light: sparks, grains, status codes, shock waves ---------- */

  const cloud = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.setColorAt(0, new THREE.Color());
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const streaks = cloud(cube, new THREE.MeshBasicMaterial(), 420);
  const MAX_MOTES = 1600;
  const dust = cloud(cube.clone(), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), MAX_MOTES);

  const HAZE = /* glsl */`
    float hash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float haze(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + 1.), f.x), f.y), f.z);
    }`;

  // Per instance: how far a code has appeared, and how far it has evaporated.
  const MAX_CODES = 24;
  const codes = cloud(stencil('429', 0.42, 45, 1), new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vState, vGlyph; void main() { vState = instanceColor.rg; vGlyph = position.xy; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`
      varying vec2 vState, vGlyph;
      ${HAZE}
      void main() {
        float left = .55 * (.5 - vGlyph.y / .3) + .45 * haze(vec3(vGlyph * 22. + 30., 5.)) - 1.08 * vState.y + .06;
        vec3 color = vec3(.84, .94, 1.) * 1.12 + vec3(.4, .7, 1.) * 1.6 * step(.001, vState.y) * smoothstep(.14, 0., left);
        gl_FragColor = vec4(color, vState.x * smoothstep(0., .07, left));
      }`,
    transparent: true, depthWrite: false, depthTest: false,
  }), MAX_CODES);
  codes.renderOrder = 10;
  unreflected(codes);
  unreflected(dust);

  const steam = new THREE.Mesh(new THREE.PlaneGeometry(2, 3.4).translate(0, 1.7, 0), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSteam: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main() { vP = vec2(position.x, position.y / 3.4); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */`
      uniform float uTime, uSteam;
      varying vec2 vP;
      ${HAZE}
      void main() {
        float x = (vP.x - .10 * vP.y * sin(vP.y * 6. - uTime * 1.7)) / (.22 + .30 * vP.y);
        float wisps = .6 * haze(vec3(vP.x * 3.6 + 20., vP.y * 6. - uTime * 2.1 + 200., 3.)) + .4 * haze(vec3(vP.x * 9. + 20., vP.y * 12. - uTime * 3.1 + 300., 8.));
        float body = exp(-x * x * 1.7) * smoothstep(0., .06, vP.y) * pow(max(1. - vP.y, 0.), 1.25) * smoothstep(1., .8, abs(vP.x));
        gl_FragColor = vec4(vec3(.34, .56, 1.) * .36 * uSteam * body * smoothstep(.22, .85, wisps), 1.);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  steam.position.set(VALVE.x, VALVE.top - 0.12, 0);
  scene.add(unreflected(steam));

  const RED = new THREE.Color(1, 0.16, 0.03);
  const COOL = new THREE.Color(0.2, 0.48, 1);
  const ICE = new THREE.Color(0.52, 0.8, 1);
  const LILAC = new THREE.Color(0.78, 0.7, 1);
  const waves = [
    ...publishers.map((p) => ({ start: p.crash, x: p.at.x, z: p.at.z, tint: RED, size: 3.6 })),
    ...publishers.map((p) => ({ start: p.repair + REBUILD - 0.12, x: p.at.x, z: p.at.z, tint: COOL, size: 1.7 })),
    { start: LIMIT + 0.85, x: VALVE.x, z: 0, tint: COOL, size: 2.6 },
  ].map((wave) => {
    const uniforms = { uAge: { value: 0 }, uTint: { value: wave.tint } };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-TAU / 4), new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`
        uniform float uAge; uniform vec3 uTint; varying vec2 vP;
        void main() {
          float r = .12 + .8 * (1. - exp(-uAge * 3.4)), corner = r * .3;
          vec2 q = abs(vP) - r + corner;
          float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - corner;
          float front = exp(-pow(d / .022, 2.)) * 1.6 + exp(-abs(d) * 14.) * .4 * step(d, 0.);
          gl_FragColor = vec4(uTint * front * exp(-uAge * 3.) * smoothstep(1., .9, max(abs(vP.x), abs(vP.y))), 1.);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    mesh.position.set(wave.x, 0.16, wave.z);
    mesh.scale.setScalar(wave.size);
    scene.add(unreflected(mesh));
    return { ...wave, mesh, uniforms };
  });

  /* ---------- Messages: glass cubes with a live core ---------- */

  const MAX_MESSAGES = 110;
  const packets = new THREE.InstancedMesh(
    pebble(2, 2, 2, 0.34, 6),
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */`
        attribute vec2 iFate;
        varying vec2 vFate;
        varying vec3 vLocal, vNormalL, vEye;
        varying mat3 vTurn;
        void main() {
          vFate = iFate;
          vLocal = position;
          vNormalL = normal;
          vEye = (inverse(instanceMatrix) * vec4(cameraPosition, 1.)).xyz;
          vTurn = mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz));
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vFate;
        varying vec3 vLocal, vNormalL, vEye;
        varying mat3 vTurn;
        ${STUDIO}
        ${HAZE}
        const float CORE = .5;
        void main() {
          float left = 1.;
          if (vFate.x > 0.) {
            float ragged = mix(haze(vLocal * 3.2 + 20.), haze(vLocal * 9. + 40.), .35);
            left = .62 * (.5 - .5 * vLocal.y) + .38 * ragged - 1.03 * vFate.x;
            if (left < 0.) discard;
          }

          vec3 V = normalize(vLocal - vEye), N = normalize(vNormalL);
          float facing = clamp(-dot(V, N), 0., 1.);
          float fresnel = .04 + .96 * pow(1. - facing, 5.);
          vec3 d = refract(V, N, 1. / 1.3);

          // Far wall of the shell, seen through tinted glass.
          vec3 far = (sign(d) - vLocal) / d;
          float depth = min(min(far.x, far.y), far.z);
          vec3 wall = abs(vLocal + d * depth);
          float rim = smoothstep(.80, .98, wall.x + wall.y + wall.z - max(max(wall.x, wall.y), wall.z) - min(min(wall.x, wall.y), wall.z));
          vec3 color = mix(vec3(.30, .085, .010), vec3(.62, .22, .030), rim) * (.55 + .45 * smoothstep(-1., 1., vLocal.y));

          // The core: a smaller cube of light.
          float nearest = length(vLocal + d * max(-dot(vLocal, d), 0.));
          color += vec3(1., .36, .045) * .85 * exp(-nearest * nearest * 2.6);
          vec3 a = (-CORE * sign(d) - vLocal) / d, b = (CORE * sign(d) - vLocal) / d;
          float enter = max(max(a.x, a.y), a.z), leave = min(min(b.x, b.y), b.z);
          float inside = smoothstep(0., .07, leave - enter);
          vec3 hit = (vLocal + d * enter) / CORE, q = abs(hit);
          float edge = q.x + q.y + q.z - max(max(q.x, q.y), q.z) - min(min(q.x, q.y), q.z);
          vec3 face = step(.985, q) * sign(hit);
          float shade = .72 + .42 * (vTurn * face).y + .16 * (vTurn * face).z;
          vec3 core = mix(vec3(1., .50, .10), vec3(1., .74, .36), smoothstep(.62, .96, edge)) * (1.15 * shade + .9 * smoothstep(.80, 1., edge));
          color = mix(color, core, inside);

          color = mix(color, min(studio(vTurn * reflect(V, N)), vec3(3.5)), clamp(fresnel * 1.5, 0., 1.));
          // Turned away: the amber drains out and only pale crystal is left, bright where it evaporates.
          float light = dot(color, vec3(.52, .42, .06));
          color = mix(color, vec3(.46, .70, 1.) * light * 1.1 + vec3(.03, .05, .09), vFate.y);
          color += vec3(.60, .86, 1.) * 2.2 * step(.001, vFate.x) * smoothstep(.075, 0., left);
          gl_FragColor = vec4(color, 1.);
        }`,
    }),
    MAX_MESSAGES,
  );
  const iFate = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MESSAGES * 2), 2);
  packets.geometry.setAttribute('iFate', iFate);
  packets.castShadow = true;
  packets.frustumCulled = false;
  scene.add(packets);

  // Soft light that glowing things leave on the board.
  const MAX_GLOWS = MAX_MESSAGES + PODS.length + 1;
  const glows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-TAU / 4),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vP; varying vec3 vColor; void main() { vP = position.xz; vColor = instanceColor; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vP; varying vec3 vColor; void main() { float d = dot(vP, vP); gl_FragColor = vec4(vColor * exp(-d * 5.) * smoothstep(1., .5, d), 1.); }',
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }),
    MAX_GLOWS,
  );
  glows.setColorAt(0, new THREE.Color());
  glows.frustumCulled = false;
  scene.add(unreflected(glows));

  /* ====================================================================
     Motion
     ==================================================================== */

  // Calls fn with "time since event" for every repetition of the loop that can matter.
  const around = (t, event, fn) => { fn(t - event - LOOP); fn(t - event); fn(t - event + LOOP); };

  function hermite(out, p0, v0, p1, v1, s) {
    const s2 = s * s, s3 = s2 * s;
    const a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = 3 * s2 - 2 * s3, d = s3 - s2;
    return out.set(
      a * p0.x + b * v0.x + c * p1.x + d * v1.x,
      a * p0.y + b * v0.y + c * p1.y + d * v1.y,
      a * p0.z + b * v0.z + c * p1.z + d * v1.z,
    );
  }

  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const still = new THREE.Quaternion();
  const scale = V3(), spot = V3();
  const color = new THREE.Color();
  const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

  // How loudly the whole system is screaming.
  const alarm = (t) => smooth(FLOOD + 1.5, FLOOD + 5, t) * (1 - smooth(OPEN + 0.3, OPEN + 2.6, t));

  /* ---------- Messages ---------- */

  const MOUTH = V3(TUBE_IN, LINE, 0);
  const from = V3(), to = V3(), leave = V3(), into = V3();
  const REST = POD.raised + SIZE / 2 + 0.01;

  // Seconds since a message was turned away: it evaporates, its status code appears, lingers and follows.
  const DISSOLVE = { from: 0.84, span: 1 };
  const CODE = { from: 1.16, fade: 1.95, to: 2.5 };

  // Straight up, like steam from a relief valve: quick in the chimney, unhurried above it.
  const PLUME = { bend: 0.34, climb: 3.6, drift: 1.25, ease: 0.34 };
  const HATCH = PLUME.bend + (VALVE.top - VALVE.turn) / PLUME.climb;
  function plumeHeight(s) {
    const free = s - HATCH;
    if (free < 0) return VALVE.top + PLUME.climb * free;
    return VALVE.top + PLUME.drift * free + (PLUME.climb - PLUME.drift) * PLUME.ease * (1 - Math.exp(-free / PLUME.ease));
  }

  // Where spilled messages pile up: two heaps, left and right of the entrance.
  const HEAP = [];
  for (const [level, columns, rows] of [[0, [-4.27, -4.89], [0.68, 1.28, 1.88, 2.48]], [1, [-4.27, -4.89], [0.98, 1.58, 2.18]], [2, [-4.58], [1.28, 1.88]]]) {
    for (const z of rows) for (const side of [1, -1]) for (const x of columns) {
      HEAP.push({ at: V3(x + spread(0.035), SIZE / 2 + level * (SIZE + 0.01), side * z + spread(0.03)), yaw: spread(0.2) });
    }
  }
  for (const m of story.messages) {
    if (m.spill !== undefined) {
      m.nest = HEAP[m.slot];
      m.bounce = V3(-4.12 + spread(0.16), 0.95 + random() * 0.45, Math.sign(m.nest.at.z) * (0.1 + random() * 0.3));
    }
  }

  // Position, size and tumble of a message at time t; false when it is not on stage.
  function locate(m, t, out) {
    if (t < m.release - FORM || t > (m.reject !== undefined ? m.reject + DISSOLVE.from + DISSOLVE.span : m.arrive + DIGEST)) return false;
    out.size = 1;
    out.spill = 1;
    out.tumble = out.yaw = out.fade = out.pale = 0;
    out.inTube = false;
    const at = PUBLISHERS[m.publisher];
    const arrival = m.release + FLIGHT_IN;
    if (t < m.release) {
      out.position.copy(at);
      out.size = 0.84 * smooth(0, 1, (t - m.release + FORM) / FORM);
    } else if (t < arrival) {
      const k = (t - m.release) / FLIGHT_IN;
      const eased = 0.25 * k + 1.5 * k * k - 0.75 * k * k * k;
      if (m.bounce) into.set(1.9, -1.4, 0);
      else into.set(FLOW * FLIGHT_IN, 0, 0);
      hermite(out.position, at, leave.set(0, 9.5, 0), m.bounce || MOUTH, into, eased);
      out.size = lerp(0.84, 1, smooth(0, 0.4, k));
      out.tumble = smooth(0.22, 0.95, eased);
    } else if (t < m.hop) {
      // No room: it knocks against the queue in front and drops onto the heap.
      const s = t - m.spill, k = clamp01(s / FALL), rest = Math.max(0, s - FALL);
      out.position.copy(m.bounce).lerp(m.nest.at, k);
      out.position.y += 2 * k * (1 - k) + 0.09 * Math.abs(Math.sin(rest * 15)) * Math.exp(-rest * 9);
      out.tumble = 1 + k;
      out.yaw = m.nest.yaw * k;
    } else if (t < m.hop + HOP) {
      const k = (t - m.hop) / HOP;
      hermite(out.position, m.nest.at, leave.set(0, 4.2, 0), MOUTH, into.set(FLOW * HOP, 0, 0), k);
      out.tumble = smooth(0, 1, k);
      out.yaw = m.nest.yaw * (1 - k);
    } else if (m.reject !== undefined) {
      // Turned away: up the chimney, out through the hatch, gone.
      const s = t - m.reject, { bend, climb } = PLUME, free = Math.max(0, s - HATCH);
      if (s < bend) hermite(out.position, MOUTH, leave.set(FLOW * bend, 0, 0), to.set(VALVE.x, VALVE.turn, 0), into.set(0, climb * bend, 0), s / bend);
      else out.position.set(VALVE.x, plumeHeight(s), 0);
      out.yaw = (free * free) / (free + 0.4);
      out.pale = smooth(0.3, 0.85, s);
      out.fade = clamp01((s - DISSOLVE.from) / DISSOLVE.span);
    } else if (t < m.exit) {
      const f = Math.max(0, (t - m.first) * SAMPLE_RATE);
      const i = Math.min(m.track.length - 1, Math.floor(f));
      const j = Math.min(m.track.length - 1, i + 1);
      out.position.set(lerp(m.track[i], m.track[j], Math.min(1, f - i)), LINE, 0);
      out.inTube = true;
    } else if (t < m.arrive) {
      const pod = PODS[m.pod], k = (t - m.exit) / FLIGHT_OUT;
      hermite(out.position, from.set(m.exitAt, LINE, 0), leave.set(m.exitSpeed * FLIGHT_OUT, 0, 0), to.set(pod.x, REST, pod.z), into.set(0, -6.5, 0), k);
      out.tumble = smooth(0.12, 0.85, k);
      out.spill = 1 - smooth(0, 0.6, k);
    } else {
      const pod = PODS[m.pod], since = t - m.arrive;
      out.position.set(pod.x, REST - (SIZE + 0.04) * smooth(0.05, DIGEST, since), pod.z);
      out.size = 1 - 0.12 * smooth(0, DIGEST, since);
      out.spill = 0;
    }
    return true;
  }

  const levels = new Float32Array(SLOTS);

  function moveMessages(t) {
    const visible = [];
    for (const m of story.messages) {
      for (const shift of [-LOOP, 0, LOOP]) {
        const pose = { position: V3() };
        if (locate(m, t + shift, pose)) visible.push(pose);
      }
    }
    const line = visible.filter((v) => v.inTube).sort((a, b) => b.position.x - a.position.x);
    levels.fill(0);
    line.forEach((v, i) => {
      const gap = i ? line[i - 1].position.x - v.position.x : PITCH;
      v.squeeze = Math.min(1, Math.max(0.9, gap / PITCH));
      const slot = (HEAD - v.position.x) / PITCH;
      for (const s of [Math.floor(slot), Math.floor(slot) + 1]) if (s >= 0 && s < SLOTS) levels[s] = Math.max(levels[s], 1 - Math.abs(slot - s) * 1.25);
    });
    const panic = alarm(t);
    visible.forEach((v, i) => {
      turn.setFromAxisAngle(Y, v.yaw).multiply(spin.setFromAxisAngle(Z, -Math.PI * v.tumble));
      const half = (SIZE / 2) * v.size, squeeze = v.squeeze || 1;
      matrix.compose(v.position, turn, scale.set(half * squeeze, half / Math.sqrt(squeeze), half / Math.sqrt(squeeze)));
      packets.setMatrixAt(i, matrix);
      iFate.setXY(i, v.fade, v.pale);

      const floor = onPlate(v.position.x, v.position.z) ? PLATE.top + 0.012 : 0.014;
      const height = v.position.y - floor;
      glows.setMatrixAt(i, matrix.compose(spot.set(v.position.x, floor, v.position.z), still, scale.setScalar(1.1 + height * 0.35)));
      glows.setColorAt(i, color.setRGB(1, 0.38 - 0.16 * panic, 0.06).multiplyScalar((0.42 * v.size * v.spill * (1 - v.pale)) / (0.6 + height * height)));
    });
    const blink = panic * (0.65 + 0.35 * Math.sin(t * TAU * 2));
    for (let i = 0; i < SLOTS; i++) slots.setColorAt(i, color.setRGB(1, lerp(0.43, 0.06, panic), lerp(0.07, 0.02, panic)).multiplyScalar(levels[i] * (1.7 + 0.9 * blink)).add({ r: 0.02, g: 0.032, b: 0.06 }));
    packets.count = visible.length;
    packets.instanceMatrix.needsUpdate = iFate.needsUpdate = slots.instanceColor.needsUpdate = true;
    return visible.length;
  }

  /* ---------- Rejected messages evaporate; only a status code is left, and then that is gone too ---------- */

  const spin = new THREE.Quaternion();
  const rejects = story.messages.filter((m) => m.reject !== undefined);
  const motes = Array.from({ length: 210 }, () => {
    const p = [spread(0.5), spread(0.5), spread(0.5)];
    // Most of the dust comes off the surface.
    if (random() < 0.7) { const face = Math.floor(random() * 3); p[face] = 0.5 * Math.sign(p[face]); }
    return {
      offset: V3(...p).multiplyScalar(SIZE),
      order: 0.62 * (0.5 - p[1]) + 0.38 * (0.2 + 0.6 * random()),
      lift: 1.5 + 1.5 * random() ** 2,
      life: 0.55 + 0.75 * random(),
      size: 0.014 + 0.026 * random() ** 2,
      phase: random() * TAU,
      tint: random(),
    };
  });

  function moveRejects(t) {
    let n = 0, c = 0, vapour = 0;
    rejects.forEach((m, index) => {
      const s = t - m.reject;
      if (s < 0 || s > 3.4) return;
      vapour += smooth(0.6, 1, s) * (1 - smooth(1.2, 2.6, s));
      const cos = Math.cos(index * 2.4), sin = Math.sin(index * 2.4);
      for (const mote of motes) {
        const loose = DISSOLVE.from + mote.order * DISSOLVE.span, age = s - loose;
        if (age < 0 || age > mote.life || n >= MAX_MOTES) continue;
        const k = age / mote.life, widen = 1 + 0.35 * k, sway = 0.06 * k;
        const x = (mote.offset.x * cos - mote.offset.z * sin) * widen, z = (mote.offset.x * sin + mote.offset.z * cos) * widen;
        spot.set(
          VALVE.x + x + sway * Math.sin(age * 4.5 + mote.phase),
          plumeHeight(loose) + mote.offset.y + mote.lift * age,
          z + sway * Math.cos(age * 4.5 + mote.phase),
        );
        dust.setMatrixAt(n, matrix.compose(spot, still, scale.setScalar(mote.size * (1 - k) ** 0.5)));
        const twinkle = 0.7 + 0.3 * Math.sin(age * 21 + mote.phase * 3);
        dust.setColorAt(n++, color.copy(ICE).lerp(LILAC, mote.tint).multiplyScalar(2.3 * twinkle * (1 - k) ** 1.3));
      }
      if (s > CODE.from && s < CODE.to && c < MAX_CODES) {
        const shown = smooth(0, 0.32, s - CODE.from);
        spot.set(VALVE.x, plumeHeight(s), 0);
        codes.setMatrixAt(c, matrix.compose(spot, camera.quaternion, scale.setScalar(0.84 + 0.16 * shown)));
        codes.setColorAt(c++, color.setRGB(shown, clamp01((s - CODE.fade) / (CODE.to - CODE.fade)), 0));
      }
    });
    dust.count = n;
    codes.count = c;
    dust.visible = n > 0;
    codes.visible = c > 0;
    dust.instanceMatrix.needsUpdate = dust.instanceColor.needsUpdate = codes.instanceMatrix.needsUpdate = codes.instanceColor.needsUpdate = true;
    steam.visible = vapour > 0;
    steam.material.uniforms.uTime.value = t;
    steam.material.uniforms.uSteam.value = 1 - Math.exp(-vapour);
    steam.rotation.y = Math.atan2(camera.position.x - VALVE.x, camera.position.z);
  }

  /* ---------- Producers: work, overheat, burst, hang in the air, fall, and pull themselves together ---------- */

  const HANG = 1.1;
  const SETTLE = 3.5;

  // The state of the mechanism: how far each layer has turned and how strained it is.
  function gears(p, t) {
    let open = 0, forming = 0;
    const angles = [0, 0, 0];
    for (const release of p.releases) {
      around(t, release, (since) => {
        open += bump(since - 0.06, 0.24);
        forming += smooth(-FORM, -0.1, since) * (1 - smooth(0.05, 0.45, since));
        for (let j = 0; j < 3; j++) angles[j] += easeInOut((since + 0.98 - j * 0.1) / 0.72);
      });
    }
    const left = p.crash - t;
    const strain = left > 0 ? smooth(2.8, 0, left) : 0;
    const pulse = left > 0 ? Math.max(0, Math.sin(26 / (left + 1.5))) ** 5 : 0;
    const swallow = left > 0 ? smooth(0.2, 0.03, left) : 0;
    for (let j = 0; j < 3; j++) angles[j] += 0.13 * strain * strain * Math.sin(t * (17 + 5 * j) + j * 2);
    return { open: Math.min(open, 1.1), forming: Math.min(forming, 1.3), angles, strain, swallow, bulge: strain * (0.05 + 0.1 * pulse) - 0.2 * swallow };
  }

  function cubelet(p, n, gear, out) {
    const [i, j, k] = cells[n];
    const a = gear.angles[j + 1] * (TAU / 4) * (j ? 1 : -1);
    const reach = CELL * (1 + 0.17 * gear.open + gear.bulge);
    const c = Math.cos(a), s = Math.sin(a);
    out.position.set(p.at.x + (i * c + k * s) * reach, p.at.y + j * CELL * (1 + 0.1 * gear.open + gear.bulge), p.at.z + (k * c - i * s) * reach);
    out.quaternion.setFromAxisAngle(Y, a);
  }

  const groundAt = (x, z) => ((Math.abs(x + 6.35) < 1 && publishers.some((p) => Math.abs(z - p.at.z) < 1)) || (x > -3.95 && Math.abs(z) < 0.65) ? 0.13 : 0);

  // One rehearsal of the break-up, recorded once and replayed on every loop.
  function rehearse(p) {
    const gear = gears(p, p.crash - 0.001);
    const pieces = [];
    const pose = { position: V3(), quaternion: new THREE.Quaternion() };
    cells.forEach((cell, n) => {
      cubelet(p, n, gear, pose);
      const { flip } = p.traits[n];
      const delay = (cell[1] + 1) * 0.2 + random() * 0.16;
      const lone = !p.traits[n].brittle;
      const seat = lone ? -1 : p.broken++;
      for (const shard of lone ? [null] : shards) {
        const start = pose.quaternion.clone();
        const at = pose.position.clone();
        const flat = new THREE.Quaternion().setFromAxisAngle(Y, random() * TAU);
        if (shard) {
          start.multiply(flip.quaternion);
          at.add(shard.centre.clone().applyQuaternion(start));
          flat.multiply(new THREE.Quaternion().setFromUnitVectors(shard.down, V3(0, -1, 0)));
        }
        // Blown apart in good order: the whole cube expands, and each broken cubelet opens around its own middle.
        const out = at.clone().sub(pose.position).multiplyScalar(2).addScaledVector(pose.position.clone().sub(p.at), 1.35);
        out.add(V3(spread(0.12) - 0.15, spread(0.1) + 0.75, spread(0.12)));
        pieces.push({
          n, shard, seat, delay, start, flat, at,
          radius: shard ? shard.radius : 0.27,
          rest: shard ? shard.rest : CUBELET / 2,
          v: out.multiplyScalar(6), hang: HANG + 0.4 * random(),
          axis: heading(), spin: (shard ? 5 : 3) * (0.5 + random()), land: Infinity, track: [], before: V3(),
        });
      }
    });

    const dt = 1 / 120;
    const standing = publishers.filter((o) => o.crash > p.crash);
    for (let i = 0; i <= SETTLE * 120; i++) {
      const s = i * dt;
      if (i % 2 === 0) for (const q of pieces) q.track.push(q.at.x, q.at.y, q.at.z);
      for (const q of pieces) {
        q.before.copy(q.at);
        // First it all flies apart and slows to a hover; then gravity remembers the pieces, one after the other.
        const falling = smooth(q.hang - 0.12, q.hang + 0.25, s);
        q.v.multiplyScalar(Math.exp(-lerp(6, 0.3, falling) * dt));
        q.v.y -= 12 * falling * dt;
        if (falling) q.v.x -= (Math.max(0, q.at.x + 5.4) - Math.max(0, -8 - q.at.x)) * 70 * dt;
        q.at.addScaledVector(q.v, dt);
        for (const o of standing) {
          const x = q.at.x - o.at.x, z = q.at.z - o.at.z, wall = 0.74 + q.radius * 0.8;
          if (Math.abs(x) < wall && Math.abs(z) < wall && q.at.y < 1.7) { q.at.z = o.at.z + Math.sign(z) * wall; q.v.z *= -0.3; }
        }
        const floor = groundAt(q.at.x, q.at.z) + q.rest;
        if (q.at.y >= floor) continue;
        q.at.y = floor;
        if (falling > 0.5 && q.land === Infinity) q.land = s;
        q.v.y = q.v.y < -1 ? q.v.y * -0.3 : 0;
        if (falling) { q.v.x *= 0.86; q.v.z *= 0.86; }
      }
      if (s > HANG) {
        for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) {
          const p1 = pieces[a].at, p2 = pieces[b].at, reach = pieces[a].radius + pieces[b].radius;
          const x = p2.x - p1.x, y = p2.y - p1.y, z = p2.z - p1.z, d2 = x * x + y * y + z * z;
          if (d2 >= reach * reach || d2 < 1e-8) continue;
          const d = Math.sqrt(d2), push = ((reach - d) / d) * 0.25;
          const share = pieces[a].radius / reach;
          p1.x -= x * push * (1 - share); p1.y -= y * push * (1 - share); p1.z -= z * push * (1 - share);
          p2.x += x * push * share; p2.y += y * push * share; p2.z += z * push * share;
        }
      }
      // The heap comes to rest gently instead of stopping dead when the recording ends.
      const drowsy = smooth(SETTLE - 1.1, SETTLE, s);
      if (drowsy) for (const q of pieces) q.at.lerp(q.before, drowsy);
    }
    return pieces.map(({ at, v, before, track, ...q }) => ({ ...q, track: Float32Array.from(track) }));
  }
  random = seeded(747896272);
  let seats = 0;
  for (const p of publishers) { p.broken = seats; p.pieces = rehearse(p); seats = p.broken; }

  const goal = { position: V3(), quaternion: new THREE.Quaternion() };
  const body = { position: V3(), quaternion: new THREE.Quaternion() };

  function movePublishers(t) {
    const breaking = publishers.some((p) => t >= p.crash && t < p.repair + REBUILD);
    for (const shard of shards) shard.mesh.visible = breaking;
    if (breaking) for (const shard of shards) for (let i = 0; i < brittle; i++) shard.mesh.setMatrixAt(i, GONE);

    for (const p of publishers) {
      const gear = gears(p, t);
      const first = p.index * cells.length;
      const since = t - p.crash, mended = t - p.repair;
      const fever = t < p.crash ? smooth(FLOOD + 0.4, p.crash - 0.6, t) : 0;
      const flicker = 0.86 + 0.14 * Math.sin(t * 31 + p.index * 2) * Math.sin(t * 19);

      if (since < 0 || mended > REBUILD) {
        cells.forEach((_, n) => {
          const { hash, flip } = p.traits[n];
          cubelet(p, n, gear, body);
          const shiver = 0.02 * gear.strain * gear.strain;
          body.position.x += shiver * Math.sin(t * 71 + n * 1.7);
          body.position.y += shiver * Math.sin(t * 83 + n * 2.9);
          body.position.z += shiver * Math.sin(t * 67 + n * 0.7);
          whole.mesh.setMatrixAt(first + n, matrix.compose(body.position, body.quaternion, scale.setScalar(1)));
          const heat = clamp01(fever * 1.2 - 0.2 * hash);
          const crack = since < 0 ? smooth(0.15 * hash, 0.8 + 0.2 * hash, (t - p.crash + 4.8) / 4.8) : 0;
          const settle = mended > REBUILD ? Math.exp(-(mended - REBUILD) * 5) : 0;
          whole.state.setXYZW(first + n, heat * 0.8 + gear.swallow * 0.6, crack + settle * 0.7, (crack * (0.55 + 0.6 * gear.strain) + 1.4 * gear.swallow) * flicker + settle * 0.7, 0);
          whole.style.setXYZW(first + n, flip.sign.x, flip.sign.y, flip.sign.z, since < 0 ? 0 : 1);
        });
      } else {
        for (const q of p.pieces) {
          const { flip } = p.traits[q.n];
          const last = q.track.length / 3 - 1;
          const f = Math.min(last, since * 60), i = Math.min(last - 1, Math.floor(f));
          body.position.fromArray(q.track, i * 3).lerp(spot.fromArray(q.track, i * 3 + 3), f - i);
          body.quaternion.setFromAxisAngle(q.axis, q.spin * ((1 - Math.exp(-6 * since)) / 6 + 0.12 * since)).multiply(q.start);
          body.quaternion.slerp(q.flat, smooth(q.land - 0.16, q.land + 0.22, since));

          // Repair: everything lifts off, swirls home and snaps into place.
          const travel = (mended - q.delay) / 1.05, home = easeInOut(travel);
          if (travel > 0) {
            cubelet(p, q.n, gear, goal);
            if (q.shard) {
              goal.quaternion.multiply(flip.quaternion);
              goal.position.add(spot.copy(q.shard.centre).applyQuaternion(goal.quaternion));
            }
            body.position.lerp(goal.position, home).sub(p.at).applyAxisAngle(Y, 1.5 * Math.sin(Math.PI * home) * (1 - home)).add(p.at);
            body.position.y += 0.55 * Math.sin(Math.PI * home);
            body.quaternion.slerp(goal.quaternion, smooth(0.1, 0.9, home));
          }

          const done = travel >= 1, snap = done ? Math.exp(-(travel - 1) * 7) : 0;
          const mend = smooth(-0.15, 0.2, travel);
          // The skin turns to dark steel at once, the broken faces stay hot much longer.
          const cooling = Math.exp(-Math.max(0, since - 0.3) / 0.85);
          const heat = 0.8 * Math.exp(-since / 0.2) * (1 - mend);
          const glow = done ? 1.3 * snap : lerp(0.14 + 0.03 * Math.sin(t * 3 + q.n) + 0.86 * cooling * flicker, 0.7, mend);
          const steel = smooth(0, 0.4, since) * (1 - smooth(0.35, 0.95, home));
          const intact = !q.shard;
          const target = intact || done ? whole : q.shard;
          if (!intact && done) {
            // The pieces have become one again.
            if (q.shard !== shards[0]) continue;
            cubelet(p, q.n, gear, body);
          }
          const slot = target === whole ? first + q.n : q.seat;
          if (!intact && !done && q.shard === shards[0]) whole.mesh.setMatrixAt(first + q.n, GONE);
          target.mesh.setMatrixAt(slot, matrix.compose(body.position, body.quaternion, scale.setScalar(1)));
          target.state.setXYZW(slot, heat, done ? snap : 1, glow, steel);
          if (target === whole) whole.style.setXYZW(slot, flip.sign.x, flip.sign.y, flip.sign.z, mend);
          else target.style.setXYZW(slot, 1, 1, 1, mend);
        }
      }

      const flash = since >= 0 ? Math.exp(-since * 7) : 0;
      const ember = since >= 0 && mended < 0 ? 0.08 + Math.exp(-since * 1.1) : 0;
      const healing = bump(mended - REBUILD * 0.6, 0.6);
      p.light.color.setRGB(1, lerp(0.26, since < 0 ? 0.05 : 0.3, Math.min(1, fever + ember)), lerp(0.03, 0.008, fever)).lerp(COOL, healing);
      p.light.intensity = (since < 0 || mended > REBUILD ? 1.2 + 9 * gear.forming : 0) + 11 * fever * flicker + 7 * gear.strain + 90 * flash + 7 * ember + 10 * healing;

      const heart = since < 0 ? 0.42 * gear.strain : 0.42 + 0.5 * smooth(0, 0.07, since) - 0.92 * smooth(0.07, 0.3, since);
      p.core.visible = heart > 0.01;
      p.core.scale.setScalar(Math.max(0.001, heart * (1 + 0.06 * Math.sin(t * 47))));
      p.core.rotation.set(t * 1.3, t * 1.9, 0);
      p.core.material.color.setRGB(1, 0.44, 0.10).multiplyScalar(since < 0 ? 2 + 2 * gear.strain : 3.4 + 5 * flash);
    }
    for (const group of [whole, ...(breaking ? shards : [])]) group.mesh.instanceMatrix.needsUpdate = group.state.needsUpdate = group.style.needsUpdate = true;
  }

  /* ---------- Sparks ---------- */

  const sparks = [];
  for (const p of publishers) {
    for (let i = 0; i < 40; i++) {
      const dir = heading(0.2);
      const face = Math.max(Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z));
      sparks.push({ start: p.crash - 3 * random() ** 1.6, at: dir.clone().multiplyScalar(0.72 / face).add(p.at), v: dir.multiplyScalar(1.4 + 2.4 * random()), life: 0.35 + 0.4 * random(), size: 0.013, pull: 7, tint: 0 });
    }
    for (let i = 0; i < 80; i++) sparks.push({ start: p.crash, at: heading().multiplyScalar(0.35).add(p.at), v: heading(0.35).multiplyScalar(4 + 9 * random()), life: 0.4 + 0.9 * random(), size: 0.012 + 0.012 * random(), pull: 8, tint: 0 });
    for (let i = 0; i < 36; i++) sparks.push({ start: p.crash + 1.1 + 2.2 * random(), at: V3(spread(1.3), 0.15, spread(1)).add(V3(p.at.x, 0, p.at.z)), v: V3(spread(0.25), 0.7 + 0.8 * random(), spread(0.25)), life: 0.9 + 1.3 * random(), size: 0.017, pull: -0.2, tint: 0 });
  }
  for (let i = 0; i < 36; i++) {
    const a = random() * TAU;
    sparks.push({ start: LIMIT + 0.85, at: V3(VALVE.x + Math.cos(a) * 0.7, 0.2, Math.sin(a) * 0.6), v: V3(Math.cos(a) * (2 + 3 * random()), 1 + 2.5 * random(), Math.sin(a) * (2 + 3 * random())), life: 0.3 + 0.4 * random(), size: 0.013, pull: 9, tint: 1 });
  }

  function moveSparks(t) {
    let n = 0;
    for (const s of sparks) {
      const age = t - s.start;
      if (age < 0 || age > s.life) continue;
      const drag = 1.8, slow = (1 - Math.exp(-drag * age)) / drag, sink = s.pull / drag;
      spot.set(s.at.x + s.v.x * slow, s.at.y + (s.v.y + sink) * slow - sink * age, s.at.z + s.v.z * slow);
      spot.y = Math.abs(spot.y - 0.02) + 0.02;
      const fall = Math.exp(-drag * age);
      into.set(s.v.x * fall, (s.v.y + sink) * fall - sink, s.v.z * fall);
      const speed = into.length(), k = age / s.life;
      turn.setFromUnitVectors(X, into.normalize());
      const thick = s.size * (1 - k * k);
      streaks.setMatrixAt(n, matrix.compose(spot, turn, scale.set(thick + 0.028 * speed * (1 - k), thick, thick)));
      streaks.setColorAt(n++, (s.tint ? color.setRGB(0.4, 0.68, 1) : color.setRGB(1, lerp(0.62, 0.16, k), lerp(0.24, 0.02, k))).multiplyScalar(5 * (1 - 0.7 * k)));
    }
    streaks.count = n;
    streaks.visible = n > 0;
    streaks.instanceMatrix.needsUpdate = streaks.instanceColor.needsUpdate = true;
    for (const wave of waves) {
      const age = t - wave.start;
      wave.mesh.visible = age > 0 && age < 1.8;
      wave.uniforms.uAge.value = age;
    }
  }

  /* ---------- Rate limiter ---------- */

  const TOUCHDOWN = LIMIT + 0.85;

  function moveValve(t) {
    const age = t - LIMIT, landed = t - TOUCHDOWN, leaving = t - LIFT;
    valve.visible = age > 0 && leaving < 1.7;
    if (!valve.visible) return;
    const drop = Math.min(1, age / 0.85);
    const bounce = landed > 0 ? 0.13 * Math.abs(Math.sin((landed * Math.PI) / 0.24)) * Math.exp(-landed * 11) : 0;
    valve.position.y = 8 * (1 - drop * drop) + bounce + 9 * Math.max(0, (leaving - 0.45) / 1.1) ** 2;

    let vent = 0, refuse = 0;
    for (const m of rejects) {
      const s = t - m.reject;
      if (s < 0 || s > 1.6) continue;
      vent = Math.max(vent, smooth(0.34, 0.6, s) * (1 - smooth(1, 1.5, s)));
      refuse = Math.max(refuse, smooth(0, 0.08, s) * (1 - smooth(0.14, 0.36, s)));
    }
    const rise = easeOutBack((landed - 0.12) / 0.45) * (1 - easeInOut(leaving / 0.4));
    chimney[0].part.position.y = 1.2 + 0.56 * rise;
    chimney[1].part.position.y = 1.2 + 1.06 * rise;
    for (const { part } of chimney) part.visible = rise > 0.03;
    for (const { hinge, side } of flaps) hinge.rotation.z = -side * (2.0 * vent + 0.05 * vent * Math.sin(t * 43 + side));
    lamp.material.color.copy(COOL).lerp(ICE, refuse).multiplyScalar(smooth(0.1, 0.3, landed) * (1.5 + 1.7 * refuse));
  }

  /* ---------- Pods and Kubernetes ---------- */

  const BLUE = new THREE.Color(0.10, 0.32, 1);
  const LIT = new THREE.Color(0.42, 0.72, 1.5);
  const AMBER = new THREE.Color(1.25, 0.62, 0.16);
  const BLOOD = new THREE.Color(1.7, 0.2, 0.06);
  const tone = new THREE.Color();

  function movePods(t, glowIndex) {
    let steer = 0, call = 0;
    // Overworked pods glow like embers until the rate limiter brings relief.
    tone.copy(BLUE).lerp(RED, 0.9 * alarm(t));
    pods.forEach((pod, k) => {
      let height = 1, on = 1, wire = 1, level = 0.8, pulse = -9;
      if (pod.life) {
        const age = t - pod.life.born, stopped = t - pod.life.stop, rest = t - pod.life.leave;
        height = easeOutBack((age - 0.95) / 0.7) * (1 - easeInOut((rest - 0.1) / 0.8));
        on = smooth(1.15, 1.6, age) * (1 - smooth(-0.1, 0.3, rest));
        wire = smooth(0.6, 1, age);
        level = 0.8 * smooth(0.55, 0.7, age) * (1 - smooth(0, 0.6, rest));
        pulse = age > 0.5 && age < 1.2 ? lerp(-0.4, pod.wire.length + 0.6, (age - 0.55) / 0.5) : -9;
        steer += easeInOut((stopped - 0.1) / 0.75) - easeInOut((age - 0.3) / 0.75);
        call += bump(age - 0.55, 0.3) + 0.6 * bump(stopped - 0.4, 0.3);

        const { light, wire: ear } = pod.gate;
        const heard = smooth(0, 0.12, age) * (1 - smooth(0, 0.35, stopped));
        light.material.color.copy(BLUE).multiplyScalar(0.05 + 1.5 * heard + 2 * bump(age - 0.1, 0.18));
        pod.gate.ink.color.setRGB(0.36, 0.45, 0.62).lerp(LIT, heard).multiplyScalar(1 + 1.6 * bump(age - 0.1, 0.22));
        ear.uniforms.uHead.value = ear.length * 1.1 * smooth(0, 0.4, age);
        ear.uniforms.uLevel.value = 0.8 * heard;
        ear.uniforms.uPulse.value = age > 0 && age < 0.6 ? lerp(-0.4, ear.length + 0.6, age / 0.45) : -9;
      }
      let progress = 0, busy = 0, heat = 0, bounce = 0;
      for (const meal of pod.meals) {
        around(t, meal, (since) => {
          if (since < 0 || since > DIGEST + 0.5) return;
          progress = clamp01(since / DIGEST);
          busy = 1 - smooth(DIGEST + 0.1, DIGEST + 0.45, since);
          heat = smooth(0, 0.3, since) * (1 - smooth(DIGEST * 0.7, DIGEST + 0.3, since));
          bounce = 0.05 * Math.exp(-since * 7) * Math.sin(since * 20);
        });
      }
      const top = lerp(POD.sunk, POD.raised, height) - bounce;
      pod.body.position.y = top - POD.height;
      pod.screen.position.y = top - 0.018;
      pod.seam.position.y = top - 0.74;
      pod.seam.visible = top > PLATE.top + 0.78;
      pod.seam.material.color.copy(tone).multiplyScalar(on * (0.9 + 1.1 * heat));
      pod.rim.material.color.copy(tone).multiplyScalar(0.07 + 0.75 * on);
      pod.ui.uOn.value = on; pod.ui.uProgress.value = progress; pod.ui.uBusy.value = busy; pod.ui.uHeat.value = heat;
      const w = pod.wire;
      w.uniforms.uHead.value = w.length * 1.1 * wire;
      w.uniforms.uLevel.value = level;
      w.uniforms.uPulse.value = pulse;

      glows.setMatrixAt(glowIndex + k, matrix.compose(spot.set(pod.x, PLATE.top + 0.01, pod.z), still, scale.setScalar(1.75)));
      glows.setColorAt(glowIndex + k, color.copy(tone).multiplyScalar(0.3 * on));
    });
    helm.rotation.z = (steer * TAU) / 7;
    emblem.position.y = 1.62 + 0.05 * Math.sin((t / LOOP) * TAU * 12);
    badge.material.emissiveIntensity = 0.22 + 0.5 * call;
    hubRing.material.color.copy(BLUE).multiplyScalar(0.7 + 1.6 * call);
    hubLight.intensity = 7 + 12 * call;
    const last = glowIndex + pods.length;
    glows.setMatrixAt(last, matrix.compose(spot.set(HUB.x, 0.013, HUB.z), still, scale.setScalar(2.6)));
    glows.setColorAt(last, color.copy(BLUE).multiplyScalar(0.22 + 0.3 * call));
    glows.count = last + 1;
    glows.instanceMatrix.needsUpdate = glows.instanceColor.needsUpdate = true;
  }

  function moveFigures(t) {
    const [sent, waiting, served] = figures, panic = alarm(t);
    sent.show(sentAt(t));
    waiting.show(waitingAt(t));
    served.show(servedAt(t));
    sent.ink.color.copy(AMBER).lerp(BLOOD, panic * smooth(150, 250, sentAt(t)));
    waiting.ink.color.copy(AMBER).lerp(BLOOD, panic);
    served.ink.color.copy(LIT);
  }

  /* ====================================================================
     Picture: camera, bloom, grade
     ==================================================================== */

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const chain = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));

  const screen = new THREE.BufferGeometry();
  screen.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const FULL = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
  const effect = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

  const down = effect(/* glsl */`
    uniform sampler2D map; uniform vec2 texel; uniform float knee; varying vec2 vUv;
    vec3 tap(vec2 o) { vec3 c = min(texture2D(map, vUv + o * texel).rgb, vec3(6.)); return knee > 0. ? c * smoothstep(knee, knee * 3., max(c.r, max(c.g, c.b))) : c; }
    void main() { gl_FragColor = vec4((tap(vec2(0.)) * 4. + tap(vec2(1.)) + tap(vec2(-1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.))) / 8., 1.); }`,
  { map: { value: null }, texel: { value: new THREE.Vector2() }, knee: { value: 0 } });

  const up = effect(/* glsl */`
    uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
    vec3 tap(float x, float y) { return texture2D(map, vUv + vec2(x, y) * texel).rgb; }
    void main() { gl_FragColor = vec4((tap(-2., 0.) + tap(2., 0.) + tap(0., -2.) + tap(0., 2.) + 2. * (tap(-1., 1.) + tap(1., 1.) + tap(1., -1.) + tap(-1., -1.))) / 12., 1.); }`,
  { map: { value: null }, texel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });

  const grade = effect(/* glsl */`
    uniform sampler2D map, glow; uniform float seed, aspect, alarm; varying vec2 vUv;
    float noise(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 color = texture2D(map, vUv).rgb + texture2D(glow, vUv).rgb * .09;
      vec2 c = (vUv - .5) * vec2(min(aspect, 1.9), 1.);
      color *= 1.12 - .5 * smoothstep(.4, 1.15, length(c));
      color = mix(color, color * vec3(1.10, .86, .82), alarm) + vec3(.050, .004, .001) * alarm * smoothstep(.3, 1.1, length(c));
      gl_FragColor = vec4(color, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (noise(gl_FragCoord.xy + seed) + noise(gl_FragCoord.xy + seed + 71.7) - 1.) * .012;
    }`,
  { map: { value: null }, glow: { value: null }, seed: { value: 0 }, aspect: { value: 1 }, alarm: { value: 0 } });

  const quad = new THREE.Mesh(screen, grade);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const flat = new THREE.Camera();

  function pass(material, output, clear = true) {
    quad.material = material;
    renderer.autoClear = clear;
    renderer.setRenderTarget(output);
    renderer.render(quadScene, flat);
    renderer.autoClear = true;
  }

  const look = V3();
  let distance = 40;
  let quality = Math.min(window.devicePixelRatio || 1, 2);

  // The camera follows the story: to the autoscaler for the first new pod, to the producers when they
  // break, to the rate limiter when it lands. In between it steps back and shows everything.
  const SHOTS = [
    { from: 4.4, to: 10.6, rise: 1.8, fall: 2.2, at: V3(1.7, 0.4, -0.3), zoom: 0.9 },
    { from: FLOOD + 2, to: LIMIT + 1.2, rise: 3.2, fall: 1.7, at: V3(-4.2, 0.95, 0.5), zoom: 0.74 },
    { from: LIMIT - 0.3, to: OPEN + 5.2, rise: 1.4, fall: 2.4, at: V3(-2.1, 1.5, 0), zoom: 0.8 },
  ];
  const SWING = { from: clockAt(SLOW.from), to: clockAt(SLOW.to) + 0.5, back: 2.6 };
  const view = { centre: V3(), zoom: 1, moving: false, lift: V3() };

  function frameUp(t, clock) {
    view.centre.copy(look);
    view.zoom = 1;
    view.moving = false;
    for (const { from, to, rise, fall, at, zoom } of SHOTS) {
      const close = smooth(from, from + rise, t) * (1 - smooth(to - fall, to, t));
      view.centre.lerp(spot.copy(at).addScaledVector(view.lift, zoom), close);
      view.zoom = lerp(view.zoom, zoom, close);
      if (close > 0 && close < 1) view.moving = true;
    }
    // While time stands still, the camera drifts around the explosion.
    view.swing = smooth(SWING.from, SWING.to, clock) * (1 - smooth(SWING.to, SWING.to + SWING.back, clock));
    view.zoom *= 1 - 0.08 * view.swing;
  }

  function aim(azimuth, elevation, eye = camera) {
    eye.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance * view.zoom).add(view.centre);
    eye.lookAt(view.centre);
    eye.updateMatrixWorld();
  }

  // The same picture, seen from below the floor. Its near plane is the floor itself, so nothing underneath shows.
  const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);
  const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const floorPlane = new THREE.Plane(), clip = new THREE.Vector4(), farCorner = new THREE.Vector4();
  let polished = true;

  function reflect() {
    reflection.uShine.value = polished ? 1 : 0;
    if (!polished) return;
    underneath.matrixWorld.copy(camera.matrixWorld).premultiply(FLIP).multiply(FLIP);
    underneath.matrixWorldInverse.copy(underneath.matrixWorld).invert();
    underneath.projectionMatrix.copy(camera.projectionMatrix);
    reflection.uMirror.value.copy(BIAS).multiply(underneath.projectionMatrix).multiply(underneath.matrixWorldInverse);
    const e = underneath.projectionMatrix.elements;
    floorPlane.set(Y, 0).applyMatrix4(underneath.matrixWorldInverse);
    clip.set(...floorPlane.normal, floorPlane.constant);
    farCorner.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(farCorner));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    underneath.projectionMatrixInverse.copy(underneath.projectionMatrix).invert();

    const { background } = scene, landed = valve.visible;
    scene.background = null;
    valve.visible = landed && valve.position.y < 1.2;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, underneath);
    scene.background = background;
    valve.visible = landed;
  }

  const JOLTS = [...CRASH.map((at) => [at, 0.09]), [TOUCHDOWN, 0.05]];

  function shake(t) {
    for (const [at, power] of JOLTS) {
      const age = t - at;
      if (age < 0 || age > 1) continue;
      const force = power * Math.exp(-age * 6);
      camera.position.x += force * Math.sin(age * 61);
      camera.position.y += force * Math.cos(age * 53);
    }
    camera.updateMatrixWorld();
  }

  const LANDMARKS = [
    V3(-7.3, 0, 3.3), V3(-7.3, 1.65, 3.05), V3(-7.3, 1.65, -3.05), V3(-6.35, 2.3, -2.35),
    V3(8.75, 0, 3.3), V3(3.45, 0, 3.3), V3(8.75, 1.2, -2.7), V3(HUB.x - 1.1, 2.3, HUB.z), V3(HUB.x + 0.3, 2.95, HUB.z),
    V3(VALVE.x - 0.6, 5.55, 0), V3(VALVE.x + 0.6, 5.55, 0),
    ...CAPTIONS.flatMap(({ x, z, width }) => [-1, 1].map((side) => V3(x + (side * width) / 2, 0, z + CAPTION_DEPTH / 2))),
    ...FIGURES.flatMap(({ x, z, size }) => [-1.2, 1.2].map((side) => V3(x + side, 0, z + 0.6 * size))),
  ];

  // Slides and pulls back the camera until every landmark sits inside the frame.
  const chart = document.getElementById('chart');

  function fit() {
    look.set(0.7, 0, 0);
    distance = 40;
    view.zoom = 1;
    // The chart keeps the bottom of the picture for itself.
    const taken = (window.innerHeight - chart.getBoundingClientRect().top) / window.innerHeight;
    const p = V3(), right = V3(), above = V3();
    for (let i = 0; i < 14; i++) {
      view.centre.copy(look);
      aim(AZIMUTH, ELEVATION);
      let left = 9, bottom = 9, east = -9, north = -9;
      for (const mark of LANDMARKS) {
        p.copy(mark).project(camera);
        left = Math.min(left, p.x); east = Math.max(east, p.x);
        bottom = Math.min(bottom, p.y); north = Math.max(north, p.y);
      }
      const half = distance * Math.tan((camera.fov * Math.PI) / 360);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      above.setFromMatrixColumn(camera.matrixWorld, 1);
      look.addScaledVector(right, ((left + east) / 2) * half * camera.aspect).addScaledVector(above, ((bottom + north) / 2 - taken) * half);
      distance *= Math.max((east - left) / 2 / 0.93, (north - bottom) / 2 / (0.92 * (1 - taken)));
      view.lift.copy(above).multiplyScalar(-taken * distance * Math.tan((camera.fov * Math.PI) / 360));
    }
  }

  /* ====================================================================
     Notes: every step explained, with an arrow to the part that matters
     ==================================================================== */

  // One short sentence each: people have about five seconds and are watching the show at the same time.
  // `at` is what the arrow points to and `stand` is where it leaves the note, both on the board; `exit` is the
  // side of the note it leaves from. It runs straight ahead, unless it `turns` a corner on the way.
  const NOTES = [
    {
      from: 0.5, to: 5.5, tone: 'amber',
      title: 'A queue in the middle', text: 'Messages wait here until a pod is free.',
      at: V3(-0.2, 1.3, 0), stand: V3(-0.2, 3.5, 0), exit: 'bottom', align: 0.5,
    },
    {
      from: 6, to: ALL_UP - 0.1, tone: 'blue',
      title: 'The queue grows', text: `At ${SCALE_UP.slice(0, -1).join(', ')} and ${SCALE_UP.at(-1)} waiting, the HPA adds a pod.`,
      at: V3(HUB.x - 1.25, 1.95, HUB.z), stand: V3(4.1, 4.6, 0), exit: 'right',
    },
    {
      from: ALL_UP + 0.4, to: FLOOD - 0.3, tone: 'blue',
      title: 'In balance', text: 'Five pods keep up with the traffic.',
      at: V3(4.5, 2.75, -1.6), stand: V3(5.1, 4.9, 0), exit: 'bottom', align: 1,
    },
    {
      from: FLOOD + 0.2, to: CRASH[1] - 0.3, tone: 'red',
      title: 'Traffic triples', text: 'The queue is full, messages pile up.',
      at: V3(-4.2, 1.9, 0), stand: V3(-2.7, 4.6, 0), exit: 'left', turns: true,
    },
    {
      from: CRASH[1] + 0.1, to: LIMIT, tone: 'red',
      title: 'The producers crash', text: 'The full queue takes them down.',
      at: V3(-5.3, 1.8, -2.35), stand: V3(-2.7, 3.75, 0), exit: 'left',
    },
    {
      from: LIMIT + 0.9, to: OPEN + 5.4, tone: 'ice',
      title: 'A rate limiter steps in', text: 'It only lets in what the pods can handle.',
      at: V3(VALVE.x + 0.72, 1.32, 0.1), stand: V3(-1.5, 4.4, 0), exit: 'left', turns: true,
    },
    {
      from: OPEN + 5.9, to: STEADY, tone: 'ice',
      title: '429 Too Many Requests', text: 'Extra messages are refused. Retry later.',
      at: V3(VALVE.x + 0.5, 4.5, 0), stand: V3(-1.5, 4.4, 0), exit: 'left',
    },
    {
      from: STEADY + 0.5, to: DECLINE + 0.3, tone: 'amber',
      title: 'Just under the limit', text: 'Nothing is refused, the pods keep up.',
      at: V3(-0.2, 1.3, 0), stand: V3(-0.2, 3.5, 0), exit: 'bottom', align: 0.5,
    },
    {
      from: DECLINE + 0.9, to: LIFT, tone: 'blue',
      title: 'Less traffic, fewer pods', text: 'The HPA removes them one by one.',
      at: V3(HUB.x - 1.25, 1.95, HUB.z), stand: V3(4.1, 4.6, 0), exit: 'right',
    },
    {
      from: LIFT + 0.5, to: LOOP - 0.6, tone: 'blue',
      title: 'Back to one pod', text: 'You only pay for what you use.',
      at: V3(5.36, 0.55, 0.1), stand: V3(3.95, 4.3, 0), exit: 'bottom', align: 1, turns: true,
    },
  ];

  const board = document.getElementById('notes');
  const [line, tip] = board.querySelectorAll('path');
  const notes = NOTES.map((note) => {
    const card = document.createElement('article');
    for (const [tag, words] of [['h2', note.title], ['p', note.text]]) card.appendChild(document.createElement(tag)).textContent = words;
    return { ...note, from: clockAt(note.from), to: clockAt(note.to), card: board.appendChild(card) };
  });

  // A second camera that never sways, so that a note keeps still while it is being read.
  const calm = camera.clone();
  let current, em = 16;

  const onScreen = (point, eye) => {
    const { x, y } = spot.copy(point).project(eye);
    return { x: (x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - y * 0.5) * window.innerHeight };
  };
  const between = (low, x, high) => Math.max(low, Math.min(x, high));

  function moveNotes(clock) {
    const note = notes.find(({ from, to }) => clock > from && clock < to);
    if (note !== current) {
      current?.card.classList.remove('shown');
      note?.card.classList.add('shown');
      board.dataset.tone = note ? note.tone : '';
      current = note;
    }
    if (!note) return;

    const { card, at, stand, align } = note;
    const width = card.offsetWidth, height = card.offsetHeight, margin = 1.4 * em, pad = 1.5 * em;
    const age = clock - note.from, leaving = smooth(note.to - 0.4, note.to, clock);
    aim(AZIMUTH, ELEVATION, calm);
    const base = onScreen(stand, calm);
    // On a narrow screen there is only room above everything else.
    const narrow = width > window.innerWidth * 0.5, exit = narrow ? 'bottom' : note.exit;
    if (narrow) { base.x = window.innerWidth / 2; base.y = Math.min(...LANDMARKS.map((mark) => onScreen(mark, calm).y)) - margin; }
    const across = narrow ? 0.5 : { left: 0, right: 1, bottom: align }[exit];
    const left = between(margin, base.x - width * across, window.innerWidth - width - margin);
    const top = between(margin, base.y - height * (exit === 'bottom' ? 1 : 0.5), window.innerHeight - height - margin);
    // Whole pixels keep the lettering crisp, except on the move.
    const snap = view.moving || view.swing ? (x) => x : Math.round;
    card.style.transform = `translate(${snap(left)}px, ${snap(top) + 0.6 * em * (1 - easeInOut(age / 0.6))}px)`;
    card.style.opacity = smooth(0, 0.35, age) * (1 - leaving);
    card.style.setProperty('--title', smooth(0.05, 0.65, age));
    card.style.setProperty('--text', smooth(0.2, 0.9, age));

    // The arrow: out of the note, around one soft corner if it turns, up to the target.
    const end = onScreen(at, camera), down = exit === 'bottom';
    const lane = down ? between(left + pad, end.x, left + width - pad) : between(top + pad, end.y, top + height - pad);
    const start = down ? { x: lane, y: top + height } : { x: left + width * across, y: lane };
    // The camera sways and the note does not. A straight arrow slides along the note and never bends to keep up.
    if (narrow || !note.turns) end[down ? 'x' : 'y'] = lane;
    const corner = down ? { x: start.x, y: end.y } : { x: end.x, y: start.y };
    const before = Math.hypot(corner.x - start.x, corner.y - start.y), after = Math.hypot(end.x - corner.x, end.y - corner.y);
    const bend = Math.min(1.1 * em, before, after);
    const towards = (to, length) => (length ? `${lerp(corner.x, to.x, bend / length)} ${lerp(corner.y, to.y, bend / length)}` : `${corner.x} ${corner.y}`);
    line.setAttribute('d', `M${start.x} ${start.y}L${towards(start, before)}Q${corner.x} ${corner.y} ${towards(end, after)}L${end.x} ${end.y}`);

    const length = line.getTotalLength(), reach = length * easeInOut((age - 0.3) / 0.7);
    const front = line.getPointAtLength(reach), behind = line.getPointAtLength(Math.max(0, reach - 1));
    line.style.strokeDasharray = `${reach} ${length}`;
    line.style.opacity = tip.style.opacity = smooth(0.3, 0.45, age) * (1 - leaving);
    tip.setAttribute('transform', `translate(${front.x} ${front.y}) rotate(${(Math.atan2(front.y - behind.y, front.x - behind.x) * 360) / TAU}) scale(${em / 16})`);
  }

  /* ====================================================================
     Chart: the whole story in one line, drawn as it happens
     ==================================================================== */

  const [area, curve, stairs] = chart.querySelectorAll('g path');
  const counts = chart.querySelectorAll('b'), reveal = chart.querySelector('rect');
  const heads = chart.querySelectorAll('.head'), marks = chart.querySelector('ol');
  const PEAK = Math.max(...Array.from({ length: LOOP * 4 }, (_, i) => waitingAt(i / 4)));
  // Averaged over a second, so that the line flows. The figures next to it are exact.
  const crowdAt = (t) => [-0.5, -0.25, 0, 0.25, 0.5].reduce((sum, d) => sum + waitingAt(clamp01((t + d) / LOOP) * LOOP), 0) / 5 / PEAK;
  const staffAt = (t) => (podsAt(t) / pods.length) * 0.8;
  {
    const N = 600, points = [], steps = [];
    for (let i = 0; i <= N; i++) {
      const t = storyAt((i / N) * SHOW), x = (i / N) * 1000;
      points.push(`${x.toFixed(1)} ${(100 - 100 * crowdAt(t)).toFixed(1)}`);
      steps.push(`${i ? 'H' : `M0 ${100 - 100 * staffAt(0)}H`}${x.toFixed(1)}V${(100 - 100 * staffAt(t)).toFixed(1)}`);
    }
    curve.setAttribute('d', `M${points.join('L')}`);
    area.setAttribute('d', `M0 100L${points.join('L')}L1000 100Z`);
    stairs.setAttribute('d', steps.join(''));
    for (const { from } of notes) marks.appendChild(document.createElement('li')).style.left = `${(100 * from) / SHOW}%`;
  }

  function moveChart(t, clock) {
    const done = clock / SHOW;
    chart.style.setProperty('--drawn', smooth(0, 0.6, clock) * (1 - smooth(SHOW - 0.7, SHOW - 0.1, clock)));
    reveal.setAttribute('width', 1000 * done);
    [crowdAt(t), staffAt(t)].forEach((level, i) => { heads[i].style.left = `${100 * done}%`; heads[i].style.bottom = `${100 * level}%`; });
    [waitingAt(t), podsAt(t)].forEach((value, i) => { if (counts[i].textContent !== String(value)) counts[i].textContent = value; });
    notes.forEach(({ from }, i) => marks.children[i].classList.toggle('past', clock >= from));
  }

  function resize() {
    const width = window.innerWidth, height = window.innerHeight;
    renderer.setPixelRatio(quality);
    renderer.setSize(width, height, false);
    const w = Math.max(1, Math.round(width * quality)), h = Math.max(1, Math.round(height * quality));
    target.setSize(w, h);
    mirror.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    chain.forEach((level, i) => level.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    camera.aspect = grade.uniforms.aspect.value = width / height;
    camera.updateProjectionMatrix();
    calm.copy(camera);
    em = parseFloat(getComputedStyle(board).fontSize);
    fit();
    stale = true;
  }

  renderer.shadowMap.autoUpdate = false;

  function draw(clock) {
    const t = storyAt(clock), phase = (t / LOOP) * TAU;
    frameUp(t, clock);
    aim(AZIMUTH + 0.055 * Math.sin(phase * 2) - 0.3 * view.swing, ELEVATION + 0.02 * Math.cos(phase * 2) - 0.1 * view.swing);
    shake(t);
    flow.value = phase * 56;

    movePublishers(t);
    movePods(t, moveMessages(t));
    moveRejects(t);
    moveSparks(t);
    moveValve(t);
    moveFigures(t);

    reflect();
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);

    let source = target;
    chain.forEach((level, i) => {
      down.uniforms.map.value = source.texture;
      down.uniforms.texel.value.set(1 / source.width, 1 / source.height);
      down.uniforms.knee.value = i === 0 ? 0.8 : 0;
      pass(down, level);
      source = level;
    });
    for (let i = chain.length - 1; i > 0; i--) {
      up.uniforms.map.value = chain[i].texture;
      up.uniforms.texel.value.set(0.5 / chain[i].width, 0.5 / chain[i].height);
      pass(up, chain[i - 1], false);
    }
    grade.uniforms.map.value = target.texture;
    grade.uniforms.glow.value = chain[0].texture;
    grade.uniforms.seed.value = (t * 61.7) % 97;
    grade.uniforms.alarm.value = alarm(t);
    pass(grade, null);

    moveNotes(clock);
    moveChart(t, clock);
  }

  /* ====================================================================
     Playback: it runs by itself; space pauses, the arrow keys step through the notes
     ==================================================================== */

  let clock = 0, held = false, until = 0, stale = true;

  function hold(on) {
    held = on;
    until = clock;
    chart.classList.toggle('held', held);
    chart.querySelector('span').textContent = held ? 'play' : 'pause';
  }

  function step(direction) {
    const now = notes.findLastIndex(({ from }) => from <= clock);
    // Going back returns to the start of a step first, unless that step has only just begun.
    const next = direction > 0 || now < 0 || clock - notes[now].from < 2 ? now + direction : now;
    clock = notes[(Math.max(next, direction > 0 ? 0 : -1) + notes.length) % notes.length].from;
    // On hold it still plays the entrance of the note, and stops there.
    until = clock + 1.3;
  }

  // Page up and down are what presentation remotes send.
  const KEYS = { ' ': () => hold(!held), ArrowRight: () => step(1), PageDown: () => step(1), ArrowLeft: () => step(-1), PageUp: () => step(-1) };
  window.addEventListener('keydown', (event) => {
    const act = KEYS[event.key];
    if (!act || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (event.key === ' ' && event.repeat) return;
    act();
  });

  window.addEventListener('resize', resize);
  resize();

  let last, rest, slow = 0, frames = 0, before = 0, misses = 0;
  const full = quality;
  const idle = [];

  // Trades beauty for smoothness, first the reflection and then the resolution, but only where it helps:
  // a browser that caps the frame rate to save battery gains nothing from a poorer picture.
  function adapt(pace) {
    if (misses > 2) return;
    if (before && pace > before * 0.9 && ++misses > 2) {
      quality = full;
      polished = true;
      resize();
      return;
    }
    before = 0;
    if (pace < 21 || pace < rest * 1.2 || quality < 0.7) return;
    before = pace;
    if (polished) polished = false;
    else quality *= 0.8;
    resize();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = now - (last ?? now), playing = !held || clock < until;
    last = now;
    if (!playing && !stale) return;

    // After a visit to another tab it carries on where it was.
    if (playing) clock += Math.min(elapsed, 100) / 1000;
    if (held) clock = Math.min(clock, until);
    clock %= SHOW;
    stale = false;
    draw(clock);

    if (playing && elapsed < 250 && ++frames > 40) slow += elapsed;
    if (frames >= 100) {
      adapt(slow / 60);
      slow = frames = 0;
    }
  }

  requestAnimationFrame(function warmUp(now) {
    // A few empty frames show the pace this browser allows.
    if (last !== undefined) idle.push(now - last);
    last = now;
    if (idle.length < 9) return requestAnimationFrame(warmUp);
    rest = idle.sort((a, b) => a - b)[4];
    // Compile and upload everything before the clock starts.
    for (const t of [CRASH[2] + 0.4, OPEN + 1.6, 0]) draw(clockAt(t));
    last = undefined;
    requestAnimationFrame(frame);
    setTimeout(() => chart.classList.remove('hint'), 8000);
  });
})();
