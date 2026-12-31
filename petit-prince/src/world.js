import * as THREE from 'three';
import { Air } from './air.js';
import { Light } from './light.js';
import { makeNoise } from './noise.js';
import { Heavens } from './sky.js';
import { Terrain } from './terrain.js';
import { Grass } from './grass.js';
import { Flora } from './plants.js';
import { Water } from './water.js';
import { Weather } from './weather.js';
import { Rain } from './rain.js';
import { Fields } from './fields.js';
import { ears } from './sound.js';
import { makeThings } from './things.js';
import { AT, R, smooth } from './planet.js';

export async function buildWorld(ctx) {
  const { renderer, scene, camera, deck, progress } = ctx, base = 'assets/';
  await progress(0.02, 'Gathering air…');
  const noise = makeNoise(renderer), air = new Air(renderer), light = new Light(air, noise), heavens = new Heavens(ctx, light, air);
  heavens.turn = heavens.turnFor(AT.meadow, 46, false);
  const land = new Terrain(light), sky = heavens.load(`${base}sky/`), flora = new Flora(light, ctx.density), grown = flora.load(base);
  await land.build(renderer, `${base}tex/`, (p) => { deck.progress(0.06 + 0.5 * p, 'Rounding the planet…'); });
  scene.add(land.group);
  await sky;
  await progress(0.62, 'Growing trees…'); await grown; flora.settle(); const fields = new Fields(light, ctx.density).sow(noise, flora.violet); scene.add(flora.group, fields.group);
  const grass = new Grass(light, ctx.density); scene.add(grass.group);
  await progress(0.7, 'Growing grass…'); const sown = Promise.all(['meadow', 'lake', 'rain', 'chair', 'rose', 'lamp', 'hill'].map((k) => grass.prepare(AT[k], k === 'meadow' ? 40 : 30)));
  const water = new Water(light, land.water, heavens), up = new THREE.Vector3(0, 1, 0);
  for (const m of land.pieces) m.layers.enable(1);
  heavens.reflect();
  const weather = new Weather(light, noise, heavens, AT.meadow); Object.assign(weather.mistU.uLake.value, AT.lake);
  water.u.tPano.value = weather.pano.texture; water.u.uPanoOn.value = 1;
  const overlay = new THREE.Scene(), rain = new Rain(light); overlay.add(rain.group, heavens.makeShell());
  await progress(0.86, 'Putting things in place…');
  const things = await makeThings({ light, weather, soils: land.soils, base, scene, overlay, flora, solids: flora.solids, renderer });
  await sown; const hear = ears({ flora, heavens });
  const out = {
    up, weather, overlay, rain, things, listen: hear.listen, floorAt: hear.floorAt,
    daylight: { update() {}, place: () => { weather.jump(); out.jumped = true; } },
    resize(w, h, mk) { weather.resize(w, h, mk); },
    before(r, cam, pic) { weather.before(r, cam, up, pic); water.u.uPano.value.copy(weather.panoU.uFrom.value).transpose(); },
    after(r, cam, pic) { weather.after(r, cam, up, pic); },
    heavens, light, land, noise, grass, flora, fields, water, solids: flora.solids,
    // three ways to spend the time of a frame: how fine clouds are marched, how far one sees every leaf, how often shadows move
    onQuality(t) {
      const k = { high: 0, medium: 1, low: 2 }[t.id] ?? 1; this.every = [2, 3, 4][k]; weather.scale = [0.42, 0.36, 0.30][k]; weather.steps = [30, 24, 18][k]; const near = [1, 0.8, 0.62][k]; grass.spend(near, Math.min(1, [1, 0.72, 0.5][k] / grass.density)); flora.spend(near);
      const m = heavens.lamp.shadow; if (m.mapSize.x !== t.shadow) { m.mapSize.setScalar(t.shadow); m.map?.dispose(); m.map = null; }
      this.jumped = true;
    },
    every: 2, frames: 0,
    update(dt, time) {
      up.copy(camera.position).normalize(); light.u.ppEye.value.copy(camera.position);
      heavens.update(dt, time, camera, up);
      weather.update(dt, time); const e = heavens.heightAt(AT.lake); weather.mistU.uDawn.value = smooth(-10, -3, e) * (1 - smooth(9, 22, e));
      rain.update(dt, time, camera, up); things.tick(time, dt, heavens, camera);
      land.update(camera, up); grass.update(camera, up, camera.position.length() - R > 40);
      flora.update(camera, up); fields.update(camera, up);
      const p = deck.pipeline; p.exposure = heavens.exposure;
      // white balance: noon is white, evening keeps its gold, night its blue
      p.temp = heavens.elev > 0 ? -0.75 + 0.75 * (1 - smooth(3, 26, heavens.elev)) : 0;
      const h = heavens.earthDir; (heavens.earthLook ||= new THREE.Vector3()).copy(camera.position).addScaledVector(h, 100);
      renderer.shadowMap.needsUpdate = this.frames++ % this.every === 0 || this.jumped; this.jumped = false;
    },
  };
  return out;
}
