import * as THREE from 'three';
import { smoothstep } from './util.js';

// The style being learned. The first palette is the one from the deck (AestheticID "fun and warm" brand);
// the others are only for "Restart in another style".
export const PALETTES = [
  { id: 'choco', colors: [
    { name: 'White chocolate cream', hex: '#F3E5CC' },
    { name: 'Raspberry pink', hex: '#E2336B' },
    { name: 'Dark chocolate', hex: '#3D2219' },
  ] },
  { id: 'citrus', colors: [
    { name: 'Lemon cream', hex: '#FFF3C9' },
    { name: 'Tangerine', hex: '#FF7A1A' },
    { name: 'Leaf green', hex: '#1F4A2A' },
  ] },
  { id: 'ocean', colors: [
    { name: 'Sea foam', hex: '#E2F4EC' },
    { name: 'Lagoon', hex: '#10A49B' },
    { name: 'Deep navy', hex: '#13284A' },
  ] },
  { id: 'lilac', colors: [
    { name: 'Lilac mist', hex: '#F0E8FF' },
    { name: 'Electric violet', hex: '#7B4DF2' },
    { name: 'Night plum', hex: '#26143F' },
  ] },
];

// the void: cool, almost monochrome greys
const GRAY = ['#B8BCC3', '#8A8F98', '#4D5159'];

const toCols = (p) => p.colors.map((c) => new THREE.Color(c.hex));

export class LivePalette {
  constructor() {
    this.index = 0;
    this.pal = toCols(PALETTES[0]);       // the palette itself (linear)
    this.from = this.pal.map((c) => c.clone());
    this.to = this.pal.map((c) => c.clone());
    this.mixT = 1;
    this.gray = GRAY.map((h) => new THREE.Color(h));
    // what the world shows right now (grey -> palette by `color`)
    this.cream = new THREE.Color(); this.pink = new THREE.Color(); this.dark = new THREE.Color();
    this.rose = new THREE.Color(); this.light = new THREE.Color(); this.cocoa = new THREE.Color();
    this.version = 0;
  }
  get current() { return PALETTES[this.index]; }
  hex(k) { return '#' + this.pal[k].getHexString().toUpperCase(); }
  hexes() { return [0, 1, 2].map((k) => this.hex(k)); }
  // palette used by canvas drawings (target palette, not the in-between)
  targetHexes() { return PALETTES[this.index].colors.map((c) => c.hex); }

  setIndex(i) {
    this.from = this.pal.map((c) => c.clone());
    this.index = i;
    this.to = toCols(PALETTES[i]);
    this.mixT = 0;
    this.version++;
  }

  update(dt, colorAmt) {
    if (this.mixT < 1) {
      this.mixT = Math.min(1, this.mixT + dt / 2.4);
      const e = smoothstep(0, 1, this.mixT);
      for (let k = 0; k < 3; k++) this.pal[k].lerpColors(this.from[k], this.to[k], e);
    }
    this.cream.lerpColors(this.gray[0], this.pal[0], colorAmt);
    this.pink.lerpColors(this.gray[1], this.pal[1], colorAmt);
    this.dark.lerpColors(this.gray[2], this.pal[2], colorAmt);
    this.rose.lerpColors(this.cream, this.pink, 0.45);
    this.light.copy(this.cream).lerp(new THREE.Color(1, 1, 1), 0.4);
    this.cocoa.lerpColors(this.pink, this.dark, 0.55);
  }
  role(r) { return [this.cream, this.pink, this.dark, this.rose][r]; }
}
