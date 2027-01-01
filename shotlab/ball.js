// A cheap proposal pass for orange basketballs. Work on a small image and
// keep only component centres and apparent radii for the temporal pass.
export function components({ data, width, height }, targetWidth, targetHeight) {
  const n = width * height,
    mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = data[4 * i],
      g = data[4 * i + 1],
      b = data[4 * i + 2];
    mask[i] =
      r > 60 && r - g > Math.max(18, 0.2 * r) && r - b > Math.max(18, 0.22 * r) && g > b - 10;
  }
  return regions(mask, width, height, targetWidth, targetHeight);
}

function regions(mask, width, height, targetWidth, targetHeight) {
  const n = width * height,
    queue = new Int32Array(n);
  const found = [];
  for (let start = 0; start < n; start++) {
    if (!mask[start]) continue;
    mask[start] = 0;
    let end = 1,
      top = height,
      bottom = 0,
      left = width,
      right = 0;
    queue[0] = start;
    for (let head = 0; head < end; head++) {
      const i = queue[head],
        x = i % width,
        y = (i / width) | 0;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      for (const j of [i - width, i + width, x ? i - 1 : -1, x + 1 < width ? i + 1 : -1]) {
        if (mask[j]) {
          mask[j] = 0;
          queue[end++] = j;
        }
      }
    }
    const w = right - left + 1,
      h = bottom - top + 1,
      fill = end / (w * h);
    if (w < 5 || h < 5 || w > width * 0.24 || w / h < 0.55 || w / h > 1.8 || fill < 0.37) continue;
    const sx = targetWidth / width,
      sy = targetHeight / height;
    found.push({
      x: ((right + left + 1) * sx) / 2,
      y: ((top + bottom + 1) * sy) / 2,
      r: (w * sx + h * sy) / 4,
      quality: fill * Math.min(w / h, h / w),
    });
  }
  return found.sort((a, b) => b.quality * b.r - a.quality * a.r).slice(0, 24);
}

// Only refine a pose event with a visible, rising track that separates
// from the wrist. An orange object near a hand alone is insufficient.
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function advance(poses, first, second, key = "balls") {
  const path = [first, second];
  for (let i = second.frame + 1; i < poses.length; i++) {
    const a = path.at(-2),
      b = path.at(-1),
      dt = poses[i].t - b.t;
    if (dt > 0.085 || poses[i].t - first.t > 0.6) break;
    const u = dt / (b.t - a.t);
    const prediction = { x: b.x + u * (b.x - a.x), y: b.y + u * (b.y - a.y) };
    let best,
      score = 1.35;
    for (const p of poses[i][key] || []) {
      if (p.r < first.r * 0.58 || p.r > first.r * 1.5) continue;
      const error = distance(p, prediction) / first.r + Math.abs(p.r / b.r - 1) * 0.5;
      if (error < score) {
        best = p;
        score = error;
      }
    }
    if (best) path.push({ ...best, t: poses[i].t, frame: i });
  }
  return path;
}

export function ballRelease(poses, events, wristId) {
  const wrist = (i) => poses[i]?.points?.[wristId];
  const t0 = poses[events.Release].t;
  let best;
  for (
    let i = events.SetPoint + 1;
    i < (events.FollowThrough ?? events.Release + 1) && i < poses.length;
    i++
  ) {
    const { balls, t, points } = poses[i];
    if (!balls || Math.abs(t - t0) > 0.38 || !(wrist(i)?.v >= 0.3)) continue;
    const elbow = points[wristId - 2],
      arm = distance(wrist(i), elbow);
    for (const p of balls) {
      if (p.r < 0.21 * arm || p.r > 0.85 * arm || distance(wrist(i), p) > 2 * p.r) continue;
      const j = i + 1,
        next = poses[j];
      if (!next || !(wrist(j)?.v >= 0.3) || next.t <= t || next.t - t > 0.08) continue;
      for (const q of next.balls || []) {
        if (
          distance(wrist(j), q) <= 2 * q.r ||
          q.y >= p.y ||
          distance(p, q) > 3.6 * p.r ||
          Math.abs(q.r / p.r - 1) > 0.38
        )
          continue;
        const track = advance(poses, { ...p, t, frame: i }, { ...q, t: next.t, frame: j });
        if (track.length < 5 || track.at(-1).t - t < 0.1) continue;
        const far = track.find((point) => distance(p, point) >= 4 * p.r);
        if (!far || far.y > p.y - 1.5 * p.r || Math.abs(p.x - far.x) < p.r) continue;
        // Require increasing clearance and coherent horizontal motion in
        // the launch interval. Discard paths that change target or reverse.
        const direction = Math.sign(far.x - p.x);
        if (
          track
            .slice(2, 5)
            .some(
              (point, k) =>
                direction * (point.x - track[k + 1].x) < -0.25 * p.r ||
                (wrist(point.frame)?.v >= 0.3 && distance(point, wrist(point.frame)) < 2 * p.r),
            )
        )
          continue;
        if (!best || best.track.length < track.length) best = { frame: j, track };
      }
    }
  }
  return best;
}

// Keep changes present on both sides of the current frame. A simple
// two-frame subtraction leaves a second "ball" where it used to be.
// Work in luminance so a dark ball against a wall can also be tracked.
export function motionSampler() {
  const history = [];
  let cursor = 0;
  return ({ data, width, height }, targetWidth, targetHeight, sample) => {
    const grey = new Uint8Array(width * height);
    for (let i = 0; i < grey.length; i++)
      grey[i] = (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) >> 2;
    history.push({ grey, sample });
    while (sample.t - history[cursor].sample.t >= 0.075) {
      const mid = history[cursor++];
      while (mid.sample.t - history[1].sample.t >= 0.075) {
        history.shift();
        cursor--;
      }
      const before = history[0];
      if (mid.sample.t - before.sample.t < 0.05 || sample.t - before.sample.t > 0.27) continue;
      const mask = new Uint8Array(grey.length);
      let count = 0;
      for (let i = 0; i < grey.length; i++) {
        const value = mid.grey[i];
        if (Math.abs(value - grey[i]) > 20 && Math.abs(value - before.grey[i]) > 20) {
          mask[i] = 1;
          count++;
        }
      }
      // Camera shake or a cut can light up most of the court.
      if (count < grey.length * 0.13)
        mid.sample.motion = regions(mask, width, height, targetWidth, targetHeight);
    }
  };
}

export function ballSampler() {
  const motion = motionSampler();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return (source, width, height, sample) => {
    if (!canvas.dataset.ready) {
      const scale = 480 / Math.max(width, height);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.dataset.ready = "yes";
    }
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (sample) motion(pixels, width, height, sample);
    return components(pixels, width, height);
  };
}

// Fit x(t) with a line and image y(t) with a quadratic. Centring the
// observation times avoids subtracting large, nearly equal time powers.
// Reject short, noisy, near-vertical and non-gravity-like tracks. This is
// the tangent of the projection, not a calibrated 3D launch angle.
export function flightFit(track, releaseTime) {
  const samples = track.filter((p) => p.t >= releaseTime && p.t - releaseTime <= 0.55);
  const n = samples.length;
  if (n < 7 || samples.at(-1).t - samples[0].t < 0.2) return null;
  const mean = (f) => samples.reduce((sum, p) => sum + f(p), 0) / n;
  const t = mean((p) => p.t),
    x = mean((p) => p.x),
    y = mean((p) => p.y),
    radius = mean((p) => p.r);
  const u = (p) => p.t - t;
  const t2 = mean((p) => u(p) ** 2),
    t3 = mean((p) => u(p) ** 3);
  const v = (p) => u(p) ** 2 - t2;
  const var2 = mean((p) => v(p) ** 2),
    det = t2 * var2 - t3 ** 2;
  if (!(det > 0 && radius > 0)) return null;
  const vx = mean((p) => u(p) * (p.x - x)) / t2;
  const a = mean((p) => u(p) * (p.y - y)),
    b = mean((p) => v(p) * (p.y - y));
  const vy = (a * var2 - b * t3) / det,
    curve = (b * t2 - a * t3) / det;
  const initial = vy + 2 * curve * (releaseTime - t);
  const error = Math.sqrt(
    mean((p) => (p.x - x - vx * u(p)) ** 2 + (p.y - y - vy * u(p) - curve * v(p)) ** 2),
  );
  if (
    curve <= 0 ||
    initial >= 0 ||
    Math.abs(vx) * (samples.at(-1).t - releaseTime) < 4 * radius ||
    error > radius * 0.6
  )
    return null;
  return {
    degrees: (Math.atan2(-initial, Math.abs(vx)) * 180) / Math.PI,
    residual: error,
    count: n,
  };
}

// Independently look for an object leaving the shooting hand. The first
// complete silhouette may only appear a frame after contact. Use actual
// sample times and require sustained clearance, not just upward movement.
export function motionRelease(poses, wristId) {
  const flights = [];
  for (let i = 0; i + 1 < poses.length; i++) {
    const { t, points, motion } = poses[i];
    if (!motion?.length || !points) continue;
    const w = points[wristId],
      s = points[wristId - 4],
      h = points[wristId + 8];
    if (!w || !s || !h || Math.min(w.v, s.v, h.v) < 0.3) continue;
    const scale = distance(s, h);
    if (s.y - w.y < 0.32 * scale || s.y - w.y > 1.6 * scale) continue;
    const next = poses[i + 1],
      dt = next.t - t;
    if (!(dt > 0 && dt < 0.08)) continue;
    for (const p of motion) {
      const r = p.r;
      if (
        r < 0.1 * scale ||
        r > 0.31 * scale ||
        p.y > w.y ||
        distance(p, w) > 3.75 * r ||
        p.quality < 0.35
      )
        continue;
      for (const q of next.motion || []) {
        if (Math.abs(q.r / r - 1) > 0.4 || p.y - q.y < 0.15 * r || distance(p, q) > 4 * r) continue;
        const path = advance(
          poses,
          { ...p, t, frame: i },
          { ...q, t: next.t, frame: i + 1 },
          "motion",
        );
        if (path.length < 5 || path.at(-1).t - t < 0.115) continue;
        const radius = path.map((b) => b.r).sort((a, b) => a - b)[Math.floor(path.length / 2)];
        const far = path.findIndex(
          (b, j) => j >= 3 && distance(b, p) > 3.5 * radius && p.y - b.y > 2.8 * radius,
        );
        if (far < 0 || path[far].t - t > 0.32) continue;
        // Over the short launch interval the path should be close to a
        // straight line and keep moving forward. Reject swaps onto a head,
        // raised hand or unrelated background feature.
        const end = path[far];
        const launch = path.slice(0, far + 1);
        if (
          launch.some((b, k) => {
            const u = (b.t - t) / (end.t - t);
            const error = distance(b, { x: p.x + u * (end.x - p.x), y: p.y + u * (end.y - p.y) });
            return error > 0.8 * r || (k && b.y > path[k - 1].y + 0.2 * r);
          })
        )
          continue;
        const gap = (b) => {
          const hand = poses[b.frame].points?.[wristId];
          return hand?.v >= 0.3 ? distance(b, hand) / radius : null;
        };
        const k = launch.findIndex((b) => gap(b) > 2.15);
        if (
          k < 0 ||
          k >= far ||
          !(gap(end) >= 4.25) ||
          launch.slice(k + 1).some((b) => gap(b) !== null && gap(b) < 2)
        )
          continue;
        const frame = path[k].frame;
        const prev = flights.at(-1);
        if (prev && poses[frame].t - poses[prev.frame].t < 0.6) {
          if (prev.track.length >= path.length) continue;
          flights.pop();
        }
        flights.push({ frame, track: path });
      }
    }
  }
  return flights;
}
