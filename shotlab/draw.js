import { joints } from "./vision.js";
function line(c, points, color, width = 1) {
  c.beginPath();
  for (const p of points) c.lineTo(p.x, p.y);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
const at = (x, y) => ({ x, y });
const shift = ({ x, y }, a, b) => at(x + a, y + b);
function dot(c, p, r, color) {
  c.beginPath();
  c.arc(p.x, p.y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function court(c) {
  const g = c.createRadialGradient(335, 185, 0, 340, 210, 420);
  g.addColorStop(0, "#354352");
  g.addColorStop(1, "#141b23");
  c.fillStyle = g;
  c.fillRect(0, 0, 720, 420);
  for (let y = 0; y < 330; y += 30)
    for (let x = 0; x < 720; x += 30) dot(c, at(x, y), 0.9, "#ffffff29");
  const white = "#a6c6e431";
  c.fillStyle = "#26313c";
  c.fillRect(0, 328, 720, 92);
  for (let x = -720; x <= 1440; x += 90)
    line(c, [at(360 + (x - 360) * 0.43, 328), at(x, 420)], "#b9dcff0e");
  for (const y of [328, 342, 360, 385, 417]) line(c, [at(0, y), at(720, y)], "#b9dcff19");
  c.beginPath();
  c.ellipse(300, 374, 260, 47, 0, 0, Math.PI * 2);
  c.strokeStyle = white;
  c.lineWidth = 2;
  c.stroke();
  line(c, [at(481, 340), at(720, 340)], white, 2);
  line(c, [at(497, 404), at(720, 404)], white, 2);
  c.beginPath();
  c.ellipse(315, 375, 69, 8, 0, 0, Math.PI * 2);
  c.fillStyle = "#10182099";
  c.fill();
}
function athlete(c, { points: p, flight }, release) {
  const [s, e, w, h, k, a] = joints("Right").map((i) => p[i]);
  const fabric = "#edf1f5",
    shadow = "#aab7c7",
    skin = "#c98f72",
    dark = "#131e2b";
  c.lineCap = "round";
  c.lineJoin = "round";
  line(c, [p[11], p[13], p[15]], "#976954", 14);
  for (const near of [false, true]) {
    const [, , , hip, knee, ankle] = joints(near ? "Right" : "Left").map((i) => p[i]);
    line(c, [hip, knee], near ? skin : "#996953", 21);
    line(c, [knee, ankle], near ? skin : "#996953", 15);
    line(c, [shift(ankle, 0, -16), ankle], near ? fabric : shadow, 16);
    line(c, [shift(ankle, -5, 6), shift(ankle, 19, 9)], dark, 13);
    line(c, [shift(ankle, -7, 12), shift(ankle, 22, 14)], near ? fabric : shadow, 3);
    line(
      c,
      [hip, at(hip.x * 0.33 + knee.x * 0.67, hip.y * 0.33 + knee.y * 0.67)],
      near ? "#435365" : "#263747",
      32,
    );
  }
  line(c, [h, s], shadow, 40);
  line(c, [shift(h, -4, -4), shift(s, -4, 3)], fabric, 35);
  line(c, [shift(h, -13, -4), shift(s, -14, 12)], shadow, 4);
  line(c, [shift(h, -16, 0), shift(h, 19, 0)], "#1a2b3b", 7);
  line(c, [s, p[0]], skin, 16);
  const head = p[0];
  dot(c, head, 16, skin);
  dot(c, shift(head, 13, 2), 4, skin);
  dot(c, shift(head, -4, -6), 15, dark);
  dot(c, shift(head, 5, -10), 10, dark);
  dot(c, shift(head, -1, 2), 4, skin);
  line(c, [s, e], skin, 19);
  line(c, [e, w], skin, 14);
  line(c, [w, shift(w, 13, flight > 0 ? 4 : -6), shift(w, 18, flight > 0 ? 11 : -12)], skin, 7);
  const hand = flight > 0 ? release.points[16] : w;
  const t = Math.max(0, flight);
  const ball = shift(hand, 12 + t * 560, -21 - 465 * t + 715 * t * t);
  c.save();
  c.translate(ball.x, ball.y);
  c.rotate(-0.55 - t * 8);
  dot(c, at(0, 0), 19, "#ff702f");
  line(c, [at(0, -19), at(0, 19)], dark, 1.5);
  line(c, [at(-19, 0), at(19, 0)], dark, 1.5);
  for (const sign of [-1, 1]) {
    c.beginPath();
    c.moveTo(13 * sign, -14);
    c.quadraticCurveTo(2 * sign, 0, 13 * sign, 14);
    c.stroke();
  }
  c.restore();
}
const deg = (v) => (Number.isFinite(v) ? Math.round(v) + "°" : "—");
export function draw(canvas, video, poses, row, release, side, overlay, trail, track = []) {
  const c = canvas.getContext("2d");
  const [frame, , elbow, knee] = row;
  const pose = poses[frame];
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.lineCap = "round";
  c.lineJoin = "round";
  let scale = 1,
    dx = 0,
    dy = 0;
  if (video) {
    scale = Math.min(720 / video.videoWidth, 420 / video.videoHeight);
    dx = (720 - video.videoWidth * scale) / 2;
    dy = (420 - video.videoHeight * scale) / 2;
    c.fillStyle = "#11161c";
    c.fillRect(0, 0, 720, 420);
    c.drawImage(video, dx, dy, 720 - 2 * dx, 420 - 2 * dy);
  } else {
    court(c);
    c.translate(18, 26);
    c.scale(0.94, 0.93);
    athlete(c, pose, release);
  }
  if (video && trail) {
    const project = (p) => at(p.x * scale + dx, p.y * scale + dy);
    const history = poses
      .slice(Math.max(0, frame - 24), frame + 1)
      .flatMap((p) => (p.ball ? [p.ball] : []));
    const path = track.length ? track : history;
    for (const item of path) {
      const pt = project(item);
      const future = item.frame > frame;
      dot(c, pt, 3.7, future ? "#1920279c" : "#101820");
      dot(c, pt, 2.5, future ? "#ffbb77" : "#ff752a");
    }
    const ball = track.find((p) => p.frame === frame) ?? pose.ball;
    if (ball) {
      const center = project(ball);
      c.beginPath();
      c.arc(center.x, center.y, ball.r * scale + 3, 0, Math.PI * 2);
      c.strokeStyle = "#121a22";
      c.lineWidth = 4;
      c.stroke();
      c.strokeStyle = "#ffb24d";
      c.lineWidth = 2;
      c.stroke();
    }
  }
  if (!overlay || !pose.points || elbow == null) return;
  const [s, e, w, h, k, a] = joints(side)
    .map((i) => pose.points[i])
    .map((p) => ({ ...at(p.x * scale + dx, p.y * scale + dy), v: p.v }));
  const chain = knee == null ? [w, e, s, h] : [w, e, s, h, k, a];
  const accent = "#ff753c";
  for (let i = 1; i < chain.length; i++) {
    if (Math.min(chain[i - 1].v, chain[i].v) < 0.3) continue;
    const pair = chain.slice(i - 1, i + 1);
    line(c, pair, "#18222d99", 5);
    line(c, pair, i <= 2 ? accent : i >= 4 ? "#6ee4de" : "#ffffff", 2.5);
  }
  for (const p of chain)
    if (p.v >= 0.3) {
      dot(c, p, 5, "#18222d");
      dot(c, p, 3.5, "white");
    }
  if (video) {
    // Anchor the readouts on the side away from the ball. Keep them
    // within the frame even for portrait and partially cropped footage.
    const direction = e.x > 355 ? 1 : -1;
    for (const [p, val, name] of [
      [e, elbow, "Elbow"],
      [k, knee, "Knee"],
    ]) {
      if (!Number.isFinite(val) || p.v < 0.3) continue;
      const anchorX = Math.max(65, Math.min(655, p.x + direction * 119));
      const anchorY = Math.max(74, Math.min(352, p.y + 16));
      line(c, [p, at(anchorX, anchorY)], "#ffffffc9", 1.3);
      c.fillStyle = "#0e151dea";
      c.beginPath();
      c.roundRect(anchorX - 48, anchorY - 15, 96, 30, 5);
      c.fill();
      c.textAlign = "center";
      c.font = "bold 15px Arial";
      c.fillStyle = "white";
      c.fillText(name + " " + deg(val), anchorX, anchorY + 5);
    }
    return;
  }
  function label(name, p, x, y, value, color) {
    const direction = x > p.x ? 1 : -1;
    line(c, [p, at(p.x + direction * 36, y), at(x, y)], "#d4e2ee8a");
    dot(c, at(x, y), 3, color);
    c.fillStyle = "#c1cbd6";
    c.font = "bold 13px monospace";
    c.textAlign = direction > 0 ? "left" : "right";
    c.fillText(name, x + direction * 12, y - 4);
    c.fillStyle = "white";
    c.font = "bold 30px Arial";
    c.fillText(deg(value), x + direction * 12, y + 29);
  }
  label("ELBOW", e, 503, Math.max(100, e.y - 24), elbow, accent);
  label("KNEE", k, 158, k.y - 30, knee, "#6ee4de");
}

export function chart(canvas, series, start, end, current, events, compare) {
  const { width: w, height: h } = canvas.getBoundingClientRect(),
    d = window.devicePixelRatio;
  canvas.width = w * d;
  canvas.height = h * d;
  const c = canvas.getContext("2d");
  c.scale(d, d);
  c.font = "11px monospace";
  const scale = (w - 62) / (series[end][1] - series[start][1]);
  const x = (i) => 38 + scale * (series[i][1] - series[start][1]);
  const y = (v) => 23 + ((180 - v) * (h - 52)) / 180;
  for (const v of [0, 60, 120, 180]) {
    line(c, [at(38, y(v)), at(w - 24, y(v))], "#e5e8ea");
    c.fillStyle = "#696d74";
    c.fillText(v + "°", 2, y(v) + 4);
  }
  c.textAlign = "center";
  const count = w > 500 ? 6 : 3;
  for (let i = 0; i <= count; i++) {
    const j = Math.round(start + ((end - start) * i) / count);
    c.fillText(series[j][1].toFixed(2) + "s", x(j), h - 5);
  }
  c.setLineDash([4, 4]);
  for (const [i, label] of [
    [events.SetPoint, "Set"],
    [events.Release, "Release"],
  ]) {
    if (i == null || i < start || i > end) continue;
    line(c, [at(x(i), 20), at(x(i), h - 28)], "#9199a2");
    if (label === "Set" && events.Release != null && x(events.Release) - x(i) < 55) continue;
    c.fillStyle = "#58616a";
    c.fillText(label, x(i), 12);
  }
  c.setLineDash([]);
  line(c, [at(x(current), 20), at(x(current), h - 28)], "#18222d", 1.5);
  for (const [col, color] of [
    [2, "#ed531a"],
    [3, "#167d84"],
  ]) {
    if (compare) {
      const offset = x(events.Release) - x(compare.Release);
      c.save();
      c.beginPath();
      c.rect(38, 19, w - 62, h - 44);
      c.clip();
      c.setLineDash([5, 4]);
      c.globalAlpha = 0.65;
      for (
        let j = (compare.Load ?? compare.SetPoint) + 1;
        j <= (compare.FollowThrough ?? compare.Release);
        j++
      ) {
        if (
          series[j][1] - series[j - 1][1] > 0.1 ||
          series[j][col] == null ||
          series[j - 1][col] == null
        )
          continue;
        line(
          c,
          [at(x(j - 1) + offset, y(series[j - 1][col])), at(x(j) + offset, y(series[j][col]))],
          color,
          2,
        );
      }
      c.restore();
    }
    c.beginPath();
    for (let i = start; i <= end; i++) {
      if (series[i][col] == null) continue;
      if (i === start || series[i][1] - series[i - 1][1] > 0.1 || series[i - 1][col] == null)
        c.moveTo(x(i), y(series[i][col]));
      else c.lineTo(x(i), y(series[i][col]));
    }
    c.strokeStyle = color;
    c.lineWidth = 2.5;
    c.stroke();
    if (series[current][col] != null) {
      const p = at(x(current), y(series[current][col]));
      dot(c, p, 6, "white");
      dot(c, p, 4, color);
    }
  }
}
