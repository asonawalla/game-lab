// How bright is the sky behind the glass? The answer comes from the very table that the sky dome draws (world/atmosphere.js), so nobody has to tell the HUD
// what time it is or which way the sun went: a black night stays black, and a dawn counts only while the nose points at it. Nothing is allocated.
import { DataUtils } from 'three';
import { atmosphereUniforms } from '../world/atmosphere.js';
import { LUT_D, LUT_H, LUT_REACH, LUT_SOFT, LUT_TOP, LUT_W, PLANET_R } from '../world/scattering.js';

/**
 * Luminance (linear, before exposure) in the unit direction (x, y, z) from height h, 0 below the horizon. The CPU twin of atmSky() in world/atmosphere.js, to the
 * nearest texel, without the glow around the sun and over the towns. 0.06 is the horizon of the darkest night, 1 the brightest strip of a dawn.
 */
export function skyLight(x, y, z, h) {
  const u = atmosphereUniforms, table = u.atmTable.value.image.data, sun = u.atmSunAz.value; h = h > 0 ? h : 0;
  const len = Math.sqrt(Math.max(1 - y * y, 1e-6)), dip2 = Math.min(2 * h / PLANET_R, 0.05), s = y * Math.sqrt(1 - dip2) + len * Math.sqrt(dip2); // sine of the angle above the true horizon
  if (!(s > 0)) return 0;
  const away = Math.min(1, Math.max(0, 0.5 - 0.5 * (x * sun.x + z * sun.y) / len)) * (LUT_W - 1) ** 2;
  const i = Math.round((Math.sqrt(away + LUT_SOFT * LUT_SOFT) - LUT_SOFT) / LUT_REACH * (LUT_W - 1)), j = Math.round(Math.sqrt(Math.min(1, s)) * (LUT_H - 1)), k = Math.round(Math.sqrt(Math.min(1, h / LUT_TOP)) * (LUT_D - 1));
  const o = ((k * LUT_H + j) * LUT_W + i) * 4, of = DataUtils.fromHalfFloat;
  return 0.2126 * of(table[o]) + 0.7152 * of(table[o + 1]) + 0.0722 * of(table[o + 2]);
}
