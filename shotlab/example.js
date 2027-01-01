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
export function practiceMedia() {
  const player = document.createElement("video");
  const vp9 = player.canPlayType('video/webm; codecs="vp9"');
  const h264 = player.canPlayType('video/mp4; codecs="avc1.640020"');
  return vp9 && !h264 ? "./example/practice.webm" : "./example/practice.mp4";
}

export async function example() {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  // Local blob seeks also work when a cache or static host ignores Range.
  const [rows, media] = await Promise.all([
    fetch("./example/observations.json").then((r) => r.json()),
    fetch(practiceMedia()).then((r) => r.blob()),
  ]);
  video.src = URL.createObjectURL(media);
  try {
    await seek(video, 0);
  } catch (error) {
    URL.revokeObjectURL(video.src);
    throw error;
  }
  return { video, poses: unpack(rows) };
}
