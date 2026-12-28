import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { glazed } from './materials.js';
import { mesh, plate } from './shapes.js';

// A flat logo as an object one could hold: every filled shape of the SVG gets a thickness, round edges and a material in its
// own colour. It stands on y = 0 and faces +z.
//   scene.add(await logo('assets/img/logo.svg', { height: 0.2 }));
//   await logo(url, { height: 0.2, material: () => metal('brass', 0.3) });          // all of it in brass
// Use it once, large, as a thing in the scene (on a wall, on a table), not on every slide.
export async function logo(url, { height = 0.2, depth = height * 0.14, bevel = height * 0.006, material = (color) => glazed(color, { roughness: 0.35 }) } = {}) {
  const { paths } = await new SVGLoader().loadAsync(url), g = new THREE.Group(), box = new THREE.Box2();
  const list = paths.filter((p) => p.userData?.style?.fill !== 'none').flatMap((p) => p.toShapes().map((s) => [p.color, s]));
  for (const [, s] of list) for (const v of s.getPoints(12)) box.expandByPoint(v);
  const k = height / (box.max.y - box.min.y), x = (box.min.x + box.max.x) / 2, at = (v) => [(v.x - x) * k, (box.max.y - v.y) * k + bevel], mats = new Map();
  for (const [color, s] of list) {
    const key = color.getHexString();
    if (!mats.has(key)) mats.set(key, material(color));
    g.add(mesh(plate(s.getPoints(24).map(at), depth, { bevel, holes: s.holes.map((h) => h.getPoints(24).map(at)) }), mats.get(key)));
  }
  return g;
}
