import { practiceMedia } from "./example.js";
import { track, seek } from "./vision.js";
const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function importer(install, pause) {
  let file, video, focus, seed, job;
  const box = $("preview");
  const ctx = box.getContext("2d");
  const modal = $("open");
  function busy(active) {
    $("file").disabled = active;
    if (!video) $("choose").querySelector("span").textContent = "Choose video";
    $("setup").hidden = active || !video;
    $("progress").hidden = !active;
    $("choose").hidden = active;
  }
  function progress(text, n = 0) {
    $("message").textContent = text + (n ? " · " + Math.round(n * 100) + "%" : "…");
    modal.querySelector("progress").value = n;
  }
  function release() {
    if (video) {
      URL.revokeObjectURL(video.src);
      video = null;
    }
    file = focus = seed = null;
  }
  function redraw() {
    if (!video || video.readyState < 2) return;
    const w = box.width,
      h = box.height;
    ctx.drawImage(video, 0, 0, w, h);
    ctx.strokeStyle = "#ff7b32";
    ctx.lineWidth = Math.max(2, w / 320);
    if (focus) {
      const x = focus.x * w,
        width = focus.width * w;
      ctx.fillStyle = "#0c1119aa";
      ctx.fillRect(0, 0, x, h);
      ctx.fillRect(x + width, 0, w - x - width, h);
      ctx.strokeRect(x, 0, width, h);
    }
    if (seed && Math.abs(video.currentTime - seed.t) < 0.02) {
      ctx.beginPath();
      ctx.arc(seed.x, seed.y, seed.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    $("clock").textContent = video.currentTime.toFixed(2) + " s";
  }
  function mode() {
    const ball = $("mode").value === "ball";
    $("hint").textContent = ball
      ? "Optional. Pause on a clear ball, tap its centre and fit the circle with the slider. Tracking starts here."
      : "Optional. Tap the shooter to exclude other players. Keep the arm inside the highlighted strip throughout the shot.";
    $("span").hidden = !(ball ? seed : focus);
    $("span").min = ball ? 1 : 15;
    $("span").max = ball ? 15 : 95;
    $("span").step = ball ? 0.1 : 1;
    $("span").value = ball && seed ? (100 * seed.r) / box.width : focus ? focus.width * 100 : 40;
    if (ball && seed) {
      video.currentTime = seed.t;
      $("previewTime").value = seed.t;
    }
    redraw();
  }
  function setFocus(center, width) {
    focus = { x: clamp(Math.round((center - width / 2) * 100) / 100, 0, 1 - width), width };
  }
  box.onpointerdown = (e) => {
    if (!video || video.seeking) return;
    const rect = box.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width,
      y = (e.clientY - rect.top) / rect.height;
    if ($("mode").value === "ball") {
      seed = {
        x: x * box.width,
        y: y * box.height,
        t: video.currentTime,
        r: seed?.r ?? Math.min(box.width, box.height) * 0.05,
      };
    } else setFocus(x, focus?.width ?? 0.4);
    mode();
  };
  $("span").oninput = (e) => {
    const v = e.target.value / 100;
    if ($("mode").value === "ball") seed.r = box.width * v;
    else setFocus(focus.x + focus.width / 2, v);
    redraw();
  };
  $("previewTime").oninput = (e) => {
    video.currentTime = Number(e.target.value);
  };
  $("mode").onchange = mode;
  $("clear").onclick = () => {
    if ($("mode").value === "ball") seed = null;
    else focus = null;
    mode();
  };
  $("upload").onclick = () => {
    pause();
    $("message").textContent = "";
    busy(false);
    modal.showModal();
  };
  $("cancel").onclick = () => job?.abort();
  modal.onclose = () => {
    job?.abort();
    release();
  };
  async function load(f) {
    release();
    job = new AbortController();
    const { signal } = job;
    file = f;
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = URL.createObjectURL(f);
    progress("Reading video");
    busy(true);
    try {
      await seek(video, 0, signal);
      if (!Number.isFinite(video.duration) || video.duration < 0.3)
        throw Error("Choose a video longer than 0.3 seconds.");
      box.width = video.videoWidth;
      box.height = video.videoHeight;
      $("previewTime").max = video.duration - 0.001;
      $("previewTime").value = 0;
      $("from").value = 0;
      $("to").value = Math.min(video.duration, 600).toFixed(2);
      $("message").textContent = "";
      $("choose").querySelector("span").textContent = "Change video";
      $("mode").value = "focus";
      video.onseeked = redraw;
      mode();
    } catch (error) {
      release();
      $("message").textContent = signal.aborted ? "Cancelled." : error.message;
    } finally {
      job = null;
      busy(false);
    }
  }
  $("file").onchange = (e) => {
    const selected = e.target.files[0];
    e.target.value = "";
    if (selected && !job) load(selected);
  };
  $("rerun").onclick = async () => {
    $("guide").close();
    $("upload").click();
    try {
      const res = await fetch(practiceMedia());
      if (!res.ok) throw Error();
      const blob = await res.blob();
      if (modal.open && !job && !file) {
        $("side").value = "Right";
        await load(blob);
      }
    } catch {
      $("message").textContent = "Could not load the practice clip.";
    }
  };
  $("start").onclick = async () => {
    if (job || !file) return;
    const from = $("from").valueAsNumber,
      to = $("to").valueAsNumber;
    if (!(from >= 0 && to <= video.duration + 0.01 && to - from >= 0.3 && to - from <= 600)) {
      $("message").textContent = "Choose 0.3 to 600 seconds within the video.";
      return;
    }
    if (seed && seed.r * Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight)) < 4) {
      $("message").textContent =
        "The ball marker is too small. Increase the circle size or reset the ball marker.";
      return;
    }
    if (seed && (seed.t < from || seed.t >= to)) {
      $("message").textContent =
        "Choose the ball inside your selected time range or reset the ball marker.";
      return;
    }
    job = new AbortController();
    const { signal } = job;
    busy(true);
    video.onseeked = null;
    try {
      const poses = await track(video, signal, progress, file, focus, seed, { from, to });
      signal.throwIfAborted();
      install(poses, $("side").value, video, "video");
      video = null; // review now owns this object URL
      modal.close();
    } catch (err) {
      if (video) video.onseeked = redraw;
      $("message").textContent = signal.aborted
        ? "Analysis cancelled."
        : err.message?.startsWith("Could not read")
          ? err.message
          : "Analysis failed. Check your connection and try a WebGL browser with an H.264 MP4 or WebM clip.";
      if (!signal.aborted) console.error(err);
    } finally {
      busy(false);
      job = null;
    }
  };
}
