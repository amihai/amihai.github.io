import * as THREE from 'three';
import { patchWorld } from './materials.js';
import { canvasTexture } from './util.js';

// Enamel street plates.
export function plate(text, w = .62, h = .2) {
  const k = 512 / w, map = canvasTexture(512, Math.round(h * k), (g, W, H) => {
    g.fillStyle = '#17386b'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f2f0ea'; g.lineWidth = 7; g.beginPath(); g.roundRect(13, 13, W - 26, H - 26, 12); g.stroke();
    g.fillStyle = '#f7f5ef'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 74; do { g.font = `600 ${s}px "Helvetica Neue", Arial, sans-serif`; s -= 2; } while (g.measureText(text).width > W - 70); g.fillText(text, W / 2, H / 2 + 4);
    g.fillStyle = '#c9c6bd'; for (const x of [30, W - 30]) { g.beginPath(); g.arc(x, H / 2, 5, 0, 7); g.fill(); }
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .012), patchWorld(new THREE.MeshStandardMaterial({ map, roughness: .28, metalness: .1 }))); m.castShadow = false; m.receiveShadow = true; return m;
}
export function streetPlates(group, T, rope) {
  const put = (s, sd, y) => { const a = rope.at(s), n = [-a.dz * sd, a.dx * sd], q = plate('STRADA SFORII'); q.position.set(a.x - n[0] * (a.w / 2 - .012), T.at(a.x, a.z) + y, a.z - n[1] * (a.w / 2 - .012)); q.rotation.y = Math.atan2(n[0], n[1]); group.add(q); };
  put(38.4, -1, 2.35);
  // beside the vaulted entrance, on the front of the house: the wall runs from (-40.25, 254.1) to (-47.85, 258.8)
  const d = [-.8505, .5260], o = [.5260, .8505], q = plate('STRADA SFORII', .8, .25), t = 5.75, x = -40.25 + d[0] * t, z = 254.1 + d[1] * t; q.position.set(x - o[0] * .03, T.at(-46.5, 257) + 2.75, z - o[1] * .03); q.rotation.y = Math.atan2(-o[0], -o[1]); group.add(q);
}
