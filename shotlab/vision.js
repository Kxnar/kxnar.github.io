import { seededSampler } from "./seeded.js";
import { ballSampler } from "./ball.js";
// Landmarks use pixel coordinates. Angles in normalised image coordinates
// change with aspect ratio even when the underlying pose is identical.
export const joints = (side) =>
  side === "Right" ? [12, 14, 16, 24, 26, 28] : [11, 13, 15, 23, 25, 27];
export function angle(a, b, c) {
  const u = Math.atan2(a.y - b.y, a.x - b.x),
    v = Math.atan2(c.y - b.y, c.x - b.x);
  return (Math.acos(Math.cos(u - v)) * 180) / Math.PI;
}
export function records(poses, side) {
  const ids = joints(side);
  return poses.flatMap(({ t, points }, frame) => {
    if (!points) return [];
    const [s, e, w, h, k, a] = ids.map((i) => points[i]);
    const elbow = angle(s, e, w);
    const elbow_c = elbow < 10 ? 0 : Math.min(s.v, e.v, w.v);
    // Truncated bodies often put a leg above the hip. Don't turn those
    // improbable points into knee measurements or a confident load marker.
    const kneeVisible = k.y > h.y && a.y > k.y && Math.min(h.v, k.v, a.v) >= 0.6;
    const reach = Math.hypot(s.x - e.x, s.y - e.y) + Math.hypot(w.x - e.x, w.y - e.y);
    const torso = Math.hypot(s.x - h.x, s.y - h.y);
    // Signed height removes camera translation. Use projected arm lengths
    // so the test works on pixels and arbitrary units, including mocap.
    const elevation = reach > 0 ? (s.y - w.y) / reach : 0;
    const plausible = h.v < 0.3 || torso === 0 || reach < torso * 2.5;
    return [
      {
        frame,
        t_s: t,
        elevation,
        plausible,
        elbow,
        elbow_c,
        knee: angle(h, k, a),
        knee_c: kneeVisible ? Math.min(h.v, k.v, a.v) : 0,
        wrist_y: w.y,
        wrist_c: w.v,
        hip_y: h.y,
        hip_c: h.v,
        forearm: (Math.atan2(Math.abs(e.y - w.y), Math.abs(e.x - w.x)) * 180) / Math.PI,
        forearm_c: Math.min(e.v, w.v),
      },
    ];
  });
}
export async function detector(moduleBytes) {
  const bytes = moduleBytes ?? (await (await fetch("./shotlab.wasm")).arrayBuffer());
  const {
    instance: { exports: wasm },
  } = await WebAssembly.instantiate(bytes);
  return (poses, side) => {
    const input = new TextEncoder().encode(JSON.stringify(records(poses, side)));
    const ptr = wasm.reserve(input.length);
    new Uint8Array(wasm.memory.buffer, ptr, input.length).set(input);
    const len = wasm.run();
    const res = JSON.parse(
      new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, wasm.output(), len)),
    );
    if (res.error) throw Error(res.error);
    return res;
  };
}

export function seek(video, t, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const event = video.readyState === 0 && t === 0 ? "loadeddata" : "seeked";
    const timer = setTimeout(fail, 15000);
    function clean() {
      clearTimeout(timer);
      video.removeEventListener(event, done);
      video.removeEventListener("error", fail);
      signal?.removeEventListener("abort", fail);
    }
    function done() {
      clean();
      resolve();
    }
    function fail() {
      clean();
      reject(Error("Could not read the video. Try a WebM or H.264 MP4 supported by this browser."));
    }
    signal?.addEventListener("abort", fail);
    video.addEventListener(event, done);
    video.addEventListener("error", fail);
    if (event === "seeked") video.currentTime = t;
  });
}
const sdk = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35";
// Restrict the detector to the shooter's lane. Extra top/bottom space
// keeps upper-body close-ups from filling the detection square. Always
// map predictions back to video pixels, including the vertical padding.
function projection(video, focus) {
  const crop = document.createElement("canvas");
  const ctx = crop.getContext("2d");
  const left = focus?.x ?? 0,
    width = focus?.width ?? 1;
  const height = focus ? 1.65 : 1;
  const top = (height - 1) * 0.35;
  return {
    image(source) {
      if (!focus) return source;
      if (!crop.dataset.ready) {
        crop.width = Math.round(source.width * width);
        crop.height = Math.round(source.height * height);
        crop.dataset.ready = "yes";
      }
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, crop.width, crop.height);
      ctx.drawImage(source, -left * source.width, top * source.height);
      return crop;
    },
    point(p) {
      const x = left + width * p.x,
        y = p.y * height - top;
      const visible = p.x >= 0 && p.x <= 1 && x >= 0 && x < 1 && y >= 0 && y < 1;
      return { x: x * video.videoWidth, y: y * video.videoHeight, v: visible ? p.visibility : 0 };
    },
  };
}
export async function track(
  video,
  signal,
  progress,
  file,
  focus,
  seed,
  range = { from: 0, to: video.duration },
) {
  progress("Loading pose model", 0);
  const { FilesetResolver, PoseLandmarker } = await import(sdk + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(sdk + "/wasm");
  signal.throwIfAborted();
  const estimator = await PoseLandmarker.createFromOptions(files, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
    },
    runningMode: "VIDEO",
    numPoses: 1,
  });
  try {
    const poses = [],
      sampleBall = ballSampler(),
      project = projection(video, focus),
      findSeed = seededSampler(seed, video);
    for await (const { canvas, t } of frames(video, file, signal, range)) {
      signal.throwIfAborted();
      const result = estimator.detectForVideo(project.image(canvas), Math.round(t * 1000));
      const points = result.landmarks[0]?.map(project.point);
      const sample = { t, points, ball: findSeed(canvas, t) };
      sample.balls = sampleBall(canvas, video.videoWidth, video.videoHeight, sample);
      poses.push(sample);
      progress("Tracking pose", Math.min(1, (t - range.from) / (range.to - range.from)));
      if (poses.length % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return poses;
  } finally {
    estimator.close();
  }
}

async function* frames(video, file, signal, range) {
  const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.round(video.videoWidth * scale),
    height = Math.round(video.videoHeight * scale);
  if (window.VideoDecoder && file) {
    let input,
      last = -Infinity;
    try {
      const { Input, ALL_FORMATS, BlobSource, CanvasSink } =
        await import("https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs");
      input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      const track = await input.getPrimaryVideoTrack();
      const sink = new CanvasSink(track, { width, height, fit: "fill", poolSize: 2 });
      for await (const { canvas, timestamp: t } of sink.canvases(range.from, range.to)) {
        signal.throwIfAborted();
        if (t < range.from || t >= range.to || t - last < 1 / 61) continue;
        last = t;
        yield { canvas, t };
      }
      if (Number.isFinite(last)) return;
    } catch (error) {
      if (Number.isFinite(last) || signal.aborted) throw error;
      console.warn("Using the browser video decoder", error);
    } finally {
      input?.dispose();
    }
  }
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  canvas.width = width;
  canvas.height = height;
  for (let i = Math.ceil(range.from * 30); i / 30 < range.to - 0.001; i++) {
    const t = i / 30;
    await seek(video, t, signal);
    ctx.drawImage(video, 0, 0, width, height);
    yield { canvas, t };
  }
}
