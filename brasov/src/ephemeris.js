import * as THREE from 'three';
import { DEG, TAU } from './util.js';

// Where the Sun, the Moon and the stars really stand over Brașov on the evening of the presentation.
// Sun: NOAA low-precision formulas (about 0.01°). Moon: the main terms of Meeus, chapter 47 (about 0.3°).
export const PLACE = { lat: 45.6422, lon: 25.5888, tz: 2 };
export const DATE = { y: 2026, m: 12, d: 22 };

export function julian(hour, { y, m, d } = DATE) {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  const jdn = d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  return jdn - 0.5 + (hour - PLACE.tz) / 24;
}
const norm = (x) => ((x % 360) + 360) % 360;
export const siderealDeg = (jd) => norm(280.46061837 + 360.98564736629 * (jd - 2451545) + PLACE.lon);

// right ascension and declination (degrees) -> { elev, az } in degrees, azimuth clockwise from north
export function horizontal(ra, dec, jd) {
  const H = (siderealDeg(jd) - ra) * DEG, d = dec * DEG, p = PLACE.lat * DEG;
  const elev = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(d), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.cos(H) * Math.sin(p));
  return { elev: elev / DEG, az: norm(az / DEG) };
}
const ecl2eq = (lon, lat, eps) => {
  const l = lon * DEG, b = lat * DEG, e = eps * DEG;
  return { ra: norm(Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)) / DEG), dec: Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)) / DEG };
};
function sunLon(T) {
  const L0 = 280.46646 + 36000.76983 * T, M = (357.52911 + 35999.05029 * T) * DEG;
  return norm(L0 + (1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M) - 0.00569);
}
export function sun(hour) {
  const jd = julian(hour), T = (jd - 2451545) / 36525, eps = 23.4393 - 0.013 * T;
  const q = ecl2eq(sunLon(T), 0, eps), h = horizontal(q.ra, q.dec, jd);
  // refraction near the horizon (Bennett)
  if (h.elev > -1.5) h.elev += 1.02 / Math.tan((h.elev + 10.3 / (h.elev + 5.11)) * DEG) / 60;
  return h;
}
export function moon(hour) {
  const jd = julian(hour), T = (jd - 2451545) / 36525, eps = 23.4393 - 0.013 * T;
  const Lp = 218.3165 + 481267.8813 * T, D = (297.8502 + 445267.1115 * T) * DEG, M = (357.5291 + 35999.0503 * T) * DEG, Mp = (134.9634 + 477198.8676 * T) * DEG, F = (93.2721 + 483202.0175 * T) * DEG;
  const s = Math.sin;
  const lon = norm(Lp + 6.289 * s(Mp) + 1.274 * s(2 * D - Mp) + 0.658 * s(2 * D) + 0.214 * s(2 * Mp) - 0.186 * s(M) - 0.114 * s(2 * F) + 0.059 * s(2 * D - 2 * Mp) + 0.057 * s(2 * D - M - Mp) + 0.053 * s(2 * D + Mp) + 0.046 * s(2 * D - M));
  const lat = 5.128 * s(F) + 0.281 * s(Mp + F) + 0.278 * s(Mp - F) + 0.173 * s(2 * D - F);
  const q = ecl2eq(lon, lat, eps), h = horizontal(q.ra, q.dec, jd);
  h.phase = (1 - Math.cos((lon - sunLon(T)) * DEG)) / 2;             // lit fraction of the disc
  h.elev -= 0.95 * Math.cos(h.elev * DEG);                            // parallax: the Moon is close
  return h;
}
// azimuth clockwise from north, elevation -> scene direction (x east, y up, z south)
export function dirOf({ elev, az }, out = new THREE.Vector3()) {
  const e = elev * DEG, a = az * DEG;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export function equatorialMatrix(hour, out = new THREE.Matrix4()) {
  // rotation from equatorial axes (x to RA 0, z to the north pole) to the scene
  const th = siderealDeg(julian(hour)) * DEG, p = PLACE.lat * DEG;
  const st = Math.sin(th), ct = Math.cos(th), sp = Math.sin(p), cp = Math.cos(p);
  const east = [-st, ct, 0], north = [-sp * ct, -sp * st, cp], up = [cp * ct, cp * st, sp];
  return out.set(east[0], east[1], east[2], 0, up[0], up[1], up[2], 0, -north[0], -north[1], -north[2], 0, 0, 0, 0, 1);
}
export const clock = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export { TAU };
