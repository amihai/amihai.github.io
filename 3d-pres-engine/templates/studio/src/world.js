import { Assets, Studio } from '@engine';
import { buildRadio } from './radio.js';

export async function buildWorld(ctx) {
  const tex = await new Assets('../../assets/', ctx).sets({ oak: 'diff nor rough' });
  await ctx.progress(0.6, 'Setting the light…');
  const studio = new Studio(ctx, { size: 0.27, backdrop: '#ebe4d8', key: [46, 222] }), radio = buildRadio(tex);
  ctx.scene.add(radio.root);
  let last = -1;
  return {
    daylight: studio, mirrors: studio.mirrors, anchors: radio.anchors,
    update(dt, time, deck) {
      const k = deck.state.explode;
      if (Math.abs(k - last) > 1e-4) { last = k; radio.explode(k); studio.dirty = true; }
    },
  };
}
