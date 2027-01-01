// Original articulated side-view fixture. Feed only joint coordinates to the
// detector, never the times used to construct the motion.
const rad = Math.PI / 180;
const point = (x, y) => ({ x, y, v: 1 });
const shift = (p, x, y) => point(p.x + x, p.y + y);
const bone = (p, l, deg) => shift(p, l * Math.cos(rad * deg), -l * Math.sin(rad * deg));
function ease(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}
function pose(i) {
  const rep = Math.floor(i / 180),
    t = (i % 180) / 60;
  const delay = [0.32, 0.37, 0.3, 0.43, 0.35, 0.33][rep];
  const release = Math.round((1 + delay) * 60) / 60,
    load = 0.63;
  const curve = (rest, dip, set, peak, hold) =>
    rest +
    (dip - rest) * ease(t / load) +
    (set - dip) * ease((t - load) / (1 - load)) +
    (peak - set) * ease((t - 1) / delay) +
    (hold - peak) * ease((t - release) / 0.33) +
    (rest - hold) * ease((t - release - 0.33) / 0.6);
  const knee = curve(162, [105, 98, 110, 92, 102, 100][rep], 141, 174, 159);
  const elbow = curve(
    120,
    104,
    [80, 86, 79, 92, 85, 90][rep],
    [173, 168, 176, 161, 171, 174][rep],
    156,
  );
  const jump = Math.max(0, 1 - ((t - release - 0.04) / 0.245) ** 2);
  const ankle = point(294 + 30 * ease((t - 0.97) / 0.55), 360 - 36 * jump);
  const shin = 90 - (180 - knee) * 0.44;
  const k = bone(ankle, 61, shin),
    hip = bone(k, 63, shin + 180 - knee);
  const shoulder = bone(hip, 78, curve(83, 68, 83, 91, 89));
  const forearm = curve(28, 31, 86, 62, 57);
  const e = bone(shoulder, 47, forearm + elbow - 180),
    wrist = bone(e, 44, forearm);
  const p = [];
  p[0] = shift(shoulder, 7, -29);
  [p[12], p[14], p[16], p[24], p[26], p[28]] = [shoulder, e, wrist, hip, k, ankle];
  p[11] = shift(shoulder, 9, -2);
  p[13] = shift(e, 13, 4);
  p[15] = shift(wrist, 12 + 14 * ease((t - 1) / delay), 8 + 31 * ease((t - 1) / delay));
  p[23] = shift(hip, 9, -1);
  p[25] = shift(k, 18, -3);
  p[27] = shift(ankle, 27, -5);
  return { points: p, t: i / 60, flight: t - release };
}
export const sample = () => Array.from({ length: 1080 }, (_, i) => pose(i));
