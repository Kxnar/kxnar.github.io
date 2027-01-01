// Foreshortening can make a bent arm appear straight, or a fully extended
// arm appear bent. Look for a sustained, coordinated rise of wrist and
// elbow in torso units. No interpolation across gaps or person changes.
import { angle, joints } from "./vision.js";

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// A second wrist by the ball pocket distinguishes a two-handed gather
// from a single-arm reach. Check several samples so one swap is not enough.
function gathered(poses, ids, start, end) {
  let count = 0;
  const opposite = ids[2] === 16 ? 15 : 16;
  for (let i = start; i < end; i++) {
    const points = poses[i].points;
    const guide = points?.[opposite],
      hand = points?.[ids[2]];
    if (!(guide?.v >= 0.3 && hand?.v >= 0.3)) continue;
    const shoulder = points[ids[0]];
    const scale = distance(shoulder, points[ids[3]]);
    if (guide.y <= shoulder.y + 0.1 * scale && distance(guide, hand) < 0.55 * scale && ++count >= 2)
      return true;
  }
  return false;
}

function arm({ points, t }, ids, frame) {
  if (!points) return;
  const [s, e, w, h] = ids.map((id) => points[id]);
  if (!s || !e || !w || !h) return;
  const scale = distance(s, h);
  if (!(scale > 0 && Math.min(s.v, h.v, w.v, e.v) >= 0.3)) return;
  if (distance(s, e) + distance(e, w) > 2 * scale) return;
  return {
    frame,
    t,
    s,
    scale,
    wrist: (s.y - w.y) / scale,
    elbow: (s.y - e.y) / scale,
    bend: angle(s, e, w),
    confidence: Math.min(e.v, w.v),
  };
}

function connected(a, b) {
  return (
    a &&
    b &&
    b.t - a.t <= 0.085 &&
    distance(a.s, b.s) < 0.35 * a.scale &&
    Math.abs(b.scale / a.scale - 1) < 0.25
  );
}

export function extensions(poses, side) {
  const ids = joints(side);
  const arms = poses.map((p, i) => arm(p, ids, i));
  const events = [];
  let last = -Infinity;
  for (const [i, peak] of arms.entries()) {
    if (!peak || peak.t - last < 0.72 || peak.wrist < 0.52 || peak.elbow < 0.18 || peak.bend < 135)
      continue;
    // Require several high samples and at least one more extended elbow.
    let hi = i;
    while (
      connected(arms[hi], arms[hi + 1]) &&
      arms[hi + 1].wrist >= 0.33 &&
      arms[hi + 1].elbow >= 0.09 &&
      arms[hi + 1].t - peak.t <= 0.52
    )
      hi++;
    if (hi - i < 2 || arms[hi].t - peak.t < 0.075) continue;
    const support = arms.slice(i, hi + 1);
    if (!support.some((a) => a.bend >= 143 && a.confidence >= 0.5)) continue;
    // Keep the last low point before the push. Prefer the deepest elbow
    // bend within the gather, not the lowest wrist during an earlier dribble.
    let set;
    for (let j = i - 1; j >= 0 && connected(arms[j], arms[j + 1]); j--) {
      const a = arms[j];
      if (peak.t - a.t > 0.52 || a.wrist < -0.18) break;
      if (
        peak.t - a.t < 0.09 ||
        a.bend < 10 ||
        a.wrist < 0.02 ||
        a.bend > 115 ||
        a.elbow > 0.05 ||
        peak.wrist - a.wrist < 0.31 ||
        peak.elbow - a.elbow < 0.29 ||
        peak.bend - a.bend < 42
      )
        continue;
      if (!set || a.bend < set.bend - 3) set = a;
    }
    if (!set) continue;
    // A single step can be a hard edit. Look for intermediate positions
    // of the upper arm and limit backtracking before extension.
    const rise = peak.elbow - set.elbow;
    const push = arms.slice(set.frame + 1, i);
    if (
      !push.some((a) => a.elbow > set.elbow + 0.17 * rise && a.elbow < peak.elbow - 0.17 * rise) ||
      push.some((a) => a.elbow < set.elbow - 0.16 || a.wrist > peak.wrist + 0.15)
    )
      continue;
    // Keep a long hold connected to the same push. A later ball
    // separation can distinguish a pause at set from an early release.
    while (
      connected(arms[hi], arms[hi + 1]) &&
      arms[hi + 1].wrist >= 0.4 &&
      arms[hi + 1].elbow >= 0.1 &&
      arms[hi + 1].t - set.t < 2.8
    )
      hi++;
    const release = support.find((a) => a.bend >= 150 && a.t - peak.t <= 0.09) ?? peak;
    events.push({
      events: { SetPoint: set.frame, Release: release.frame, FollowThrough: hi },
      gathered: gathered(poses, ids, set.frame, release.frame),
      reliable: peak.confidence >= 0.7 && set.confidence >= 0.55,
    });
    last = arms[hi].t;
  }
  return events;
}

// On a side view the far arm may be hidden behind the torso. Accept the
// visible arm's timing only if the selected wrist also rose with it. Angle
// readings always stay on the selected side and can be missing.
export function pairedExtensions(poses, side) {
  const ids = joints(side);
  const other = side === "Right" ? "Left" : "Right";
  return extensions(poses, other).filter(({ events, reliable }) => {
    if (!reliable) return false;
    const { SetPoint, Release } = events;
    let low = false;
    for (let i = SetPoint; i < poses.length; i++) {
      const dt = poses[i].t - poses[Release].t;
      if (dt > 0.1) break;
      const a = arm(poses[i], ids, i);
      if (!a) continue;
      if (dt < -0.07 && a.wrist < 0.32 && a.elbow < 0.05) low = true;
      if (low && dt >= -0.1 && a.wrist >= 0.46 && a.elbow >= 0.15) return true;
    }
    return false;
  });
}

// A ball may leave the hand before the projected elbow ever has a local
// maximum. Work back from separation on the visible arm in that case.
export function gatherBeforeFlight(poses, side, frame) {
  const ids = joints(side);
  const high = arm(poses[frame], ids, frame);
  if (!high || high.wrist < 0.35 || high.elbow < 0.02) return;
  let previous = high,
    set,
    raised = 0;
  for (let j = frame - 1; j >= 0; j--) {
    const a = arm(poses[j], ids, j);
    if (!connected(a, previous) || high.t - a.t > 0.58) break;
    if (a.wrist < -0.6) {
      // A one-frame downward spike surrounded by raised wrists may
      // occur as the hand crosses the face. Never bridge lost shoulders.
      const before = j > 0 && arm(poses[j - 1], ids, j - 1);
      if (connected(before, previous) && before.wrist > 0 && previous.wrist > 0) continue;
      break;
    }
    if (a.wrist > 0.22) raised++;
    if (
      high.t - a.t >= 0.09 &&
      a.bend >= 10 &&
      a.bend < 132 &&
      a.elbow < high.elbow - 0.14 &&
      a.wrist < high.wrist - 0.22 &&
      a.wrist >= -0.25 &&
      (!set || a.bend < set.bend - 3)
    )
      set = a;
    previous = a;
  }
  if (!set || raised < 2) return;
  return { SetPoint: set.frame, Release: frame };
}
