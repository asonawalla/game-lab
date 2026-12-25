// Small pure helpers about a mission's sky and wind, shared by missions, the daily mission and scoring.
import { SITES } from '../world/sites.js';
import { RAD, DEG } from '../shared/units.js';

const headingDeg = (m) => (SITES[m?.site]?.runways?.[m?.runway]?.headingTrue ?? 0) * DEG;
const wrap360 = (d) => ((d % 360) + 360) % 360;

/** Wind is authored the way a pilot thinks about it: headwind (- = tailwind) and crosswind (+ = from the right), in knots. */
export function windFor(site, runway, headKt, crossKt, extra) {
  const kt = Math.hypot(headKt, crossKt), rel = Math.atan2(crossKt, headKt) * DEG;
  return { kt: Math.round(kt * 10) / 10, fromDeg: Math.round(wrap360(headingDeg({ site, runway }) + rel) * 10) / 10 % 360, shear: 1, gust: 0, ...extra };
}
export const crosswindKt = (m) => (m?.wind?.kt || 0) * Math.sin(((m?.wind?.fromDeg || 0) - headingDeg(m)) * RAD);
export const headwindKt = (m) => (m?.wind?.kt || 0) * Math.cos(((m?.wind?.fromDeg || 0) - headingDeg(m)) * RAD);

export const dayOfYear = (y, month, day) => Math.round((Date.UTC(y, month - 1, day) - Date.UTC(y, 0, 1)) / 864e5) + 1;
const declination = (doy) => -23.44 * RAD * Math.cos((2 * Math.PI * (doy + 10)) / 365.25);

/** Local solar time from UTC, so that a real landing gets the sky it really had. */
export function solarHours(utcHours, lonDeg, doy) {
  const b = (2 * Math.PI * (doy - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b); // minutes
  return Math.round((((utcHours + lonDeg / 15 + eot / 60) % 24) + 24) % 24 * 100) / 100;
}
/** Geometric sun elevation in degrees at the mission's site and local solar time. */
export function sunElevationDeg(m) {
  const lat = (SITES[m?.site]?.lat ?? 30) * RAD, dec = declination(m?.dayOfYear ?? 80), ha = ((m?.timeOfDay ?? 12) - 12) * 15 * RAD;
  return Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)) * DEG;
}
/** Dark enough that the runway is something you find by its lights. */
export const isNight = (m) => sunElevationDeg(m) < -5;
