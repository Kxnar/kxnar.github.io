import { seek, joints } from "./vision.js";

export function unpack(rows) {
  return rows.map(([t, arm, components]) => {
    const points = [];
    joints("Right").forEach((id, i) => {
      const [x, y, v] = arm[i];
      points[id] = { x, y, v };
    });
    return { t, points, balls: components.map(([x, y, r]) => ({ x, y, r })) };
  });
}
export async function example() {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = "./example/practice.mp4";
  const [rows] = await Promise.all([
    fetch("./example/observations.json").then((r) => r.json()),
    seek(video, 0),
  ]);
  return { video, poses: unpack(rows) };
}
