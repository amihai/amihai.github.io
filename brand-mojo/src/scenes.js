import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glossy, matte, revealMaterial, screenMaterial, paintable, DECAL } from './materials.js';
import {
  canvasTex, GREY, drawPoster, drawScreen, drawSizeTag, drawBillboard, drawBoxLabel, drawPhone, drawShopSign, drawAwning, drawApp, APP_KINDS,
} from './draw.js';
import { GALLERY, CITY, APPS } from './layout.js';
import { clamp, smoothstep, easeOutBack, lerp } from './util.js';

const plane = (w, h, mat) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);

// ---------------- slide 7: the white gallery ----------------
// the side door in the left wall (local z range and height): Mojo's arc from the stage comes in through it
const GALLERY_DOOR = { z0: 0.35, z1: 2.75, h: 3.4 };
const PRINT_Z = -5.91;
// the print's flight: up out of the printer, then level and straight into its frame, facing the room
const PRINT_PATH = new THREE.CubicBezierCurve3(
  new THREE.Vector3(5.6, 2.0, -3.3), new THREE.Vector3(5.6, 5.2, -3.3), new THREE.Vector3(5.6, 3.6, -4.6), new THREE.Vector3(5.6, 3.6, PRINT_Z),
);

export class Gallery {
  constructor() {
    const g = this.group = new THREE.Group();
    g.position.copy(GALLERY);
    this.paint = { uPaintX: { value: -1e4 }, uPaintOn: { value: 1 }, uPaintA: { value: new THREE.Color() }, uPaintB: { value: new THREE.Color() } };
    const floorPaint = { ...this.paint, uPaintOn: { value: 0.28 } };
    const wallMat = paintable(matte({ color: 0xf3f2ef, roughness: 0.85 }), this.paint);
    const floorMat = paintable(new THREE.MeshStandardMaterial({ color: 0xeeece8, roughness: 0.32 }), floorPaint);
    // solid walls, so the room reads as a room from outside too (thin planes vanish when seen from behind,
    // and the camera seemed to fly through them); the inner faces stay at x = ±13 and z = -6
    const T = 0.3, H = 8.5, D = GALLERY_DOOR;
    const slab = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.receiveShadow = true; g.add(m);
      return m;
    };
    slab(26 + 2 * T, 0.3, 16.3, 0, -0.15, 1.85, floorMat);
    slab(26 + 2 * T, H, T, 0, H / 2, -6 - T / 2, wallMat);
    slab(T, H, 14.15, 13 + T / 2, H / 2, 0.925, wallMat);
    const lx = -13 - T / 2;
    slab(T, H, D.z0 + 6.15, lx, H / 2, (D.z0 - 6.15) / 2, wallMat);
    slab(T, H, 8 - D.z1, lx, H / 2, (D.z1 + 8) / 2, wallMat);
    slab(T, H - D.h, D.z1 - D.z0, lx, (H + D.h) / 2, (D.z0 + D.z1) / 2, wallMat);
    // light bars along the top of the walls
    const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.95) });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(24, 0.08, 0.3), barMat); bar.position.set(0, 8.2, -5.6); g.add(bar);
    this.lamp = new THREE.PointLight(0xfff1e0, 45, 26, 1.6); this.lamp.position.set(0, 6.6, 1.5); g.add(this.lamp);

    this.frameMat = glossy({ color: 0x3d2219, roughness: 0.35 });
    // the poster
    this.posterGrey = canvasTex(400, 600); this.posterGrey.redraw((c, w, h) => { c.fillStyle = '#efeeeb'; c.fillRect(0, 0, w, h); });
    this.posterTex = canvasTex(800, 1200);
    this.posterMat = revealMaterial({ gray: this.posterGrey.tex, style: this.posterTex.tex, origin: [0.5, 0], aspect: 2 / 3, gain: 0.95 });
    const poster = plane(2.4, 3.6, this.posterMat); poster.position.set(-6.2, 3.5, -5.915);
    const pframe = new THREE.Mesh(new THREE.BoxGeometry(2.62, 3.82, 0.07), this.frameMat); pframe.position.set(-6.2, 3.5, -5.97); pframe.castShadow = true;
    g.add(poster, pframe);
    // the screen: the same request, with and without a style
    this.scrBase = canvasTex(1600, 900); this.scrFull = canvasTex(1600, 900);
    this.screenMat = screenMaterial({ base: this.scrBase.tex, full: this.scrFull.tex });
    const screen = plane(4.8, 2.7, this.screenMat); screen.position.set(0.9, 3.5, -5.875);
    const bezel = new THREE.Mesh(new RoundedBoxGeometry(5.0, 2.9, 0.12, 3, 0.04), glossy({ color: 0x101114, roughness: 0.3 })); bezel.position.set(0.9, 3.5, -5.95); bezel.castShadow = true;
    g.add(screen, bezel);
    // the printer on a plinth, the print, and its frame
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.0), matte({ color: 0xf5f4f1, roughness: 0.7 })); plinth.position.set(5.6, 0.55, -3.3);
    plinth.castShadow = plinth.receiveShadow = true;
    this.printerMat = glossy({ color: 0x2b2b2e, roughness: 0.35 });
    const printer = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.36, 0.75, 4, 0.08), this.printerMat); printer.position.set(5.6, 1.28, -3.3); printer.castShadow = true;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.02, 0.06), new THREE.MeshBasicMaterial({ color: 0x050505 })); slot.position.set(5.6, 1.465, -3.3);
    g.add(plinth, printer, slot);
    this.printTex = canvasTex(400, 600);
    this.print = plane(0.8, 1.2, new THREE.MeshBasicMaterial({ map: this.printTex.tex, side: THREE.DoubleSide, ...DECAL }));
    this.print.castShadow = true;
    g.add(this.print);
    const fframe = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.46, 0.07), this.frameMat); fframe.position.set(5.6, 3.6, -5.97); fframe.castShadow = true;
    this.matMat = matte({ color: 0xf6f1e8, ...DECAL });
    const fmat = plane(0.94, 1.34, this.matMat); fmat.position.set(5.6, 3.6, -5.925);
    this.tagTex = canvasTex(512, 64);
    const tag = plane(1.6, 0.2, new THREE.MeshBasicMaterial({ map: this.tagTex.tex, transparent: true })); tag.position.set(5.6, 2.62, -5.94);
    g.add(fframe, fmat, tag);
    this.tag = tag;
  }

  restyle(P) {
    this.posterTex.redraw((c, w, h) => drawPoster(c, w, h, P));
    this.printTex.redraw((c, w, h) => drawPoster(c, w, h, P));
    this.scrBase.redraw((c, w, h) => drawScreen(c, w, h, P, { left: false, right: false }));
    this.scrFull.redraw((c, w, h) => drawScreen(c, w, h, P));
    this.tagTex.redraw((c, w, h) => drawSizeTag(c, w, h, P));
  }

  // a = { paintX (world), poster, screenOn, screenA, screenB, emerge, fly }
  update(a, C) {
    this.paint.uPaintX.value = a.paintX;
    this.paint.uPaintA.value.copy(C.rose).lerp(C.pink, 0.25);
    this.paint.uPaintB.value.copy(C.cream);
    this.frameMat.color.copy(C.dark);
    this.posterMat.uniforms.uReveal.value = a.poster;
    this.posterMat.uniforms.uEdge.value.copy(C.pink).multiplyScalar(1.5);
    const su = this.screenMat.uniforms;
    su.uOn.value = a.screenOn; su.uA.value = a.screenA; su.uB.value = a.screenB;
    this.tag.material.opacity = smoothstep(0.8, 1, a.fly);
    // the print: out of the slot, then it floats up and glides level, straight into its frame (it never
    // slides along the wall or through the frame); a light flutter, but always facing the room
    const p = this.print;
    p.visible = a.emerge > 0.001;
    if (a.fly <= 0) {
      p.position.set(5.6, lerp(0.86, 2.0, smoothstep(0, 1, a.emerge)), -3.3);
      p.rotation.set(0, 0, 0);
    } else {
      const u = smoothstep(0, 1, a.fly), s = Math.sin(Math.PI * u);
      PRINT_PATH.getPoint(u, p.position);
      p.rotation.set(-0.3 * s, -0.25 * s, 0.1 * Math.sin(2 * Math.PI * u) * (1 - u));
    }
  }
}

// ---------------- slide 8: a small town of surfaces ----------------
export class City {
  constructor() {
    const g = this.group = new THREE.Group();
    g.position.copy(CITY);
    this.floorMat = new THREE.MeshStandardMaterial({ color: 0xcfd1d4, roughness: 0.6 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 96), this.floorMat);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    g.add(floor);
    this.greyMat = () => matte({ color: 0xa9adb3, roughness: 0.8 });
    this.surfaces = [];
    const surface = (obj) => { this.surfaces.push(obj); return obj; };

    // 0 · the shop window (right, first to be touched)
    {
      const s = new THREE.Group(); s.position.set(7.2, 0, -5);
      const wallMat = this.greyMat();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4.4, 0.35), wallMat); wall.position.y = 2.2; wall.castShadow = wall.receiveShadow = true;
      const glass = plane(3.7, 1.9, new THREE.MeshPhysicalMaterial({ color: 0x20262c, roughness: 0.05, metalness: 0.1, clearcoat: 1, ...DECAL })); glass.position.set(0, 1.5, 0.19);
      const signT = [canvasTex(1024, 200), canvasTex(1024, 200)];
      const signM = revealMaterial({ gray: signT[0].tex, style: signT[1].tex, aspect: 5, origin: [0.5, 0.5] });
      const sign = plane(3.9, 0.76, signM); sign.position.set(0, 3.55, 0.19);
      const awT = [canvasTex(512, 128), canvasTex(512, 128)];
      const awM = revealMaterial({ gray: awT[0].tex, style: awT[1].tex, aspect: 4, origin: [0.5, 1], side: THREE.DoubleSide });
      const awning = plane(4.4, 1.1, awM); awning.position.set(0, 2.78, 0.62); awning.rotation.x = -0.85;
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 0.55), matte({ color: 0xbfc2c6 })); ledge.position.set(0, 0.55, 0.45);
      const prodMats = [0, 1, 2].map(() => glossy({ color: 0x9a9ea5 }));
      const prods = [
        new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 16), prodMats[0]),
        new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 8, 16), prodMats[1]),
        new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 4, 0.12), prodMats[2]),
      ];
      prods[0].position.set(-1.2, 0.93, 0.45); prods[1].position.set(0, 0.92, 0.45); prods[2].position.set(1.2, 0.89, 0.45);
      prods.forEach((p) => { p.castShadow = true; });
      s.add(wall, glass, sign, awning, ledge, ...prods);
      g.add(s);
      surface({ kind: 'shop', reveals: [signM, awM], texs: [signT, awT], wallMat, prodMats, draw: [drawShopSign, drawAwning] });
    }
    // 1 · the phone with a social post
    {
      const s = new THREE.Group(); s.position.set(2.5, 0, -2.9); s.rotation.y = -0.12;
      const bodyMat = glossy({ color: 0x8e9299, roughness: 0.3 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(1.8, 3.7, 0.2, 5, 0.09), bodyMat); body.position.y = 2.15; body.castShadow = true;
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 32), matte({ color: 0xb8bbc0 })); stand.position.y = 0.15; stand.castShadow = true;
      const T = [canvasTex(512, 1080), canvasTex(512, 1080)];
      const M = revealMaterial({ gray: T[0].tex, style: T[1].tex, aspect: 0.474, origin: [0.5, 0.15] });
      const scr = plane(1.62, 3.42, M); scr.position.set(0, 2.15, 0.115);
      s.add(body, stand, scr);
      g.add(s);
      surface({ kind: 'phone', reveals: [M], texs: [T], bodyMat, draw: [drawPhone] });
    }
    // 2 · the box (Mojo lands on it)
    {
      const s = new THREE.Group(); s.position.set(-2.2, 0, -1.2);
      const sharp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), this.greyMat()); sharp.position.y = 0.8; sharp.castShadow = sharp.receiveShadow = true;
      const roundMat = glossy({ color: 0xe2336b, roughness: 0.28 });
      const round = new THREE.Mesh(new RoundedBoxGeometry(1.6, 1.6, 1.6, 6, 0.24), roundMat); round.position.y = 0.8; round.castShadow = round.receiveShadow = true;
      const T = [canvasTex(512, 512), canvasTex(512, 512)];
      const M = revealMaterial({ gray: T[0].tex, style: T[1].tex, origin: [0.5, 1] });
      const label = plane(1.15, 1.15, M); label.position.set(0, 0.8, 0.815);
      s.add(sharp, round, label);
      g.add(s);
      surface({ kind: 'box', reveals: [M], texs: [T], sharp, round, roundMat, draw: [drawBoxLabel] });
    }
    // 3 · the billboard (left)
    {
      const s = new THREE.Group(); s.position.set(-7, 0, -4.6); s.rotation.y = 0.28;
      const postMat = this.greyMat();
      for (const x of [-1.9, 1.9]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 12), postMat); p.position.set(x, 1.6, -0.05); p.castShadow = true; s.add(p); }
      const backMat = this.greyMat();
      const backB = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.7, 0.14), backMat); backB.position.set(0, 4.45, -0.09); backB.castShadow = true;
      const T = [canvasTex(1024, 512), canvasTex(1024, 512)];
      const M = revealMaterial({ gray: T[0].tex, style: T[1].tex, aspect: 2, origin: [0.15, 0.1] });
      const board = plane(5.0, 2.5, M); board.position.set(0, 4.45, 0);
      s.add(backB, board);
      g.add(s);
      surface({ kind: 'billboard', reveals: [M], texs: [T], postMat, backMat, draw: [drawBillboard] });
    }
    this.grey = new THREE.Color(0xa9adb3);
    for (const sf of this.surfaces) sf.texs.forEach((T, i) => T[0].redraw((c, w, h) => sf.draw[i](c, w, h, GREY, false)));
  }

  restyle(P) {
    for (const sf of this.surfaces) sf.texs.forEach((T, i) => T[1].redraw((c, w, h) => sf.draw[i](c, w, h, P, true)));
  }

  // paint[k] 0..1 per surface (in touch order: shop, phone, box, billboard)
  update(paint, C) {
    const tmp = new THREE.Color();
    const all = paint.reduce((a, b) => a + b, 0) / paint.length;
    this.floorMat.color.set(0xcfd1d4).lerp(tmp.copy(C.cream).multiplyScalar(0.92), all);
    this.surfaces.forEach((sf, k) => {
      const p = paint[k];
      for (const m of sf.reveals) { m.uniforms.uReveal.value = p; m.uniforms.uEdge.value.copy(C.pink).multiplyScalar(1.6); }
      const e = smoothstep(0, 1, p);
      if (sf.kind === 'shop') {
        sf.wallMat.color.copy(this.grey).lerp(C.cream, e);
        sf.prodMats.forEach((m, i) => m.color.copy(this.grey).lerp(C.role([1, 0, 2][i]), e));
      } else if (sf.kind === 'phone') {
        sf.bodyMat.color.copy(this.grey).lerp(C.dark, e);
      } else if (sf.kind === 'box') {
        const sharpS = 1 - smoothstep(0.05, 0.5, p), roundS = p <= 0.05 ? 0 : easeOutBack(clamp((p - 0.05) / 0.6, 0, 1), 2.2);
        sf.sharp.scale.setScalar(Math.max(1e-4, sharpS)); sf.sharp.visible = sharpS > 0.001;
        sf.round.scale.setScalar(Math.max(1e-4, roundS)); sf.round.visible = roundS > 0.001;
        sf.roundMat.color.copy(C.pink);
      } else {
        sf.postMat.color.copy(this.grey).lerp(C.dark, e);
        sf.backMat.color.copy(this.grey).lerp(C.dark, e);
      }
    });
  }
}

// ---------------- slide 9: app and AI chat windows ----------------
export const APP_WINDOWS = APP_KINDS.map((kind, k) => ({
  kind,
  pos: new THREE.Vector3(APPS.x + (k - 2) * 5.3, 3.4 + [0.3, -0.35, 0.45, -0.25, 0.35][k], APPS.z + [0.8, -0.6, 0.2, -0.8, 0.6][k]),
}));

export class Apps {
  constructor() {
    this.group = new THREE.Group();
    this.items = APP_WINDOWS.map((wdef, k) => {
      const T = [canvasTex(840, 620), canvasTex(840, 620)];
      const M = revealMaterial({ gray: T[0].tex, style: T[1].tex, aspect: 840 / 620, origin: [0.5, 0.5], gain: 1.05 });
      const win = new THREE.Group();
      win.position.copy(wdef.pos);
      win.rotation.y = -(wdef.pos.x - APPS.x) * 0.02;
      win.rotation.z = [0.02, -0.025, 0.015, -0.02, 0.02][k];
      const frameMat = glossy({ color: 0xc8cbd0, roughness: 0.35 });
      // the frame sits well behind the face: from the stage (100+ m away) a 1 cm gap z-fought and flickered
      const frame = new THREE.Mesh(new RoundedBoxGeometry(4.5, 3.35, 0.08, 4, 0.03), frameMat); frame.position.z = -0.09;
      const face = plane(4.4, 3.25, M); face.position.z = 0.0;
      win.add(frame, face);
      this.group.add(win);
      T[0].redraw((c, w, h) => drawApp(wdef.kind, c, w, h, GREY, false));
      return { win, M, T, frameMat, kind: wdef.kind };
    });
    this.grey = new THREE.Color(0xc8cbd0);
  }
  restyle(P) { this.items.forEach((it) => it.T[1].redraw((c, w, h) => drawApp(it.kind, c, w, h, P, true))); }
  update(paint, time, C) {
    this.items.forEach((it, k) => {
      it.M.uniforms.uReveal.value = paint[k];
      it.M.uniforms.uEdge.value.copy(C.pink).multiplyScalar(1.8);
      it.frameMat.color.copy(this.grey).lerp(C.cream, smoothstep(0, 1, paint[k]));
      it.win.position.y = APP_WINDOWS[k].pos.y + Math.sin(time * 0.8 + k * 1.7) * 0.08;
    });
  }
}
