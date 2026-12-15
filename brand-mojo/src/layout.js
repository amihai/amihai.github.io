import * as THREE from 'three';

// Where things live in the universe (m; x right, y up, z toward the first camera).
export const STAGE = new THREE.Vector3(0, 3.2, 0);      // the centre: floating shapes, then Mojo
export const GALLERY = new THREE.Vector3(60, 0, 0);     // slide 7: a white gallery
export const CITY = new THREE.Vector3(-60, 0, 0);       // slide 8: a small town of surfaces
export const APPS = new THREE.Vector3(0, 0, -90);       // slide 9: app and chat windows

// The six dimensions of a style (AestheticID): what was learned and where the value came from.
export const DIMENSIONS = [
  { id: 'mood', name: 'Mood', value: 'Fun and warm', status: 'confirmed' },
  { id: 'colors', name: 'Colors', value: 'White chocolate · raspberry · dark chocolate', status: 'confirmed' },
  { id: 'imagery', name: 'Imagery', value: 'Rich, 3D, glossy', status: 'confirmed' },
  { id: 'typography', name: 'Typography', value: 'Playful handwritten script', status: 'confirmed' },
  { id: 'layout', name: 'Layout', value: 'Airy and spacious', status: 'suggested' },
  { id: 'voice', name: 'Voice', value: 'Warm and encouraging', status: 'suggested' },
];

// the constellations hang in a wide arc behind the stage
export const CONST_POS = DIMENSIONS.map((d, k) => {
  const th = THREE.MathUtils.degToRad(-50 + k * 20);
  const R = 44;
  return new THREE.Vector3(Math.sin(th) * R, 7 + [0, 3, -1, 4, 1, 2.5][k], -Math.cos(th) * R + 4);
});
