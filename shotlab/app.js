import { detector, seek } from "./vision.js";
import { sample } from "./sample.js";
import { example } from "./example.js";
import { importer } from "./import.js";
import { draw, chart } from "./draw.js";
import { review, timing, stats, launch, validate, exportCSV, frameCSV } from "./review.js";

const $ = (id) => document.getElementById(id);
const pad = (i) => String(i).padStart(2, "0");
const deg = (v) => (Number.isFinite(v) ? Math.round(v) + "°" : "—");
const ms = (v) => Math.round(v * 1000) + " ms";
const phases = {
  Load: "Load",
  SetPoint: "Set point",
  Release: "Release",
  FollowThrough: "Follow-through",
};
let detect,
  session,
  index,
  current,
  start,
  end,
  playing = false,
  overlay = true,
  trail = true,
  full = false,
  marking = null,
  rendering = false;
const time = (i) => session.series[i][1];
const selected = () => session.shots[index];
const label = (i) => "Shot " + pad(i + 1);
const duration = (s) => timing(session, s);
const sessions = new Map();
const armReviews = new Map();
function install(poses, side, video = null, source = "synthetic") {
  const result = review(detect, poses, side, video, source);
  const old = sessions.get(source);
  if (old?.video) URL.revokeObjectURL(old.video.src);
  if (source === "video") {
    armReviews.clear();
    armReviews.set(side, result);
  }
  sessions.set(source, result);
  switchTo(result);
}
$("reviewSide").onchange = (event) => {
  const side = event.target.value;
  if (!armReviews.has(side))
    armReviews.set(side, review(detect, session.poses, side, session.video, "video"));
  const next = armReviews.get(side);
  const reference = selected()?.events.Release ?? current;
  sessions.set("video", next);
  const delta = (s) => Math.abs(time(s.events.Release) - time(reference));
  const closest = next.shots.reduce(
    (best, shot, i) => (delta(shot) < delta(next.shots[best]) ? i : best),
    0,
  );
  switchTo(next, closest);
  if (!next.shots.length) show(reference);
};
function switchTo(next, shotIndex = 0) {
  pause();
  session = next;
  const { poses, source, side, coverage } = session;
  $("reviewSide").hidden = source !== "video";
  $("reviewSide").value = side;
  $("compare").value = "";
  $("source").textContent =
    source === "synthetic"
      ? "Synthetic session · 60 fps"
      : (source === "practice" ? "Sample video · 25 fps" : side + " arm") +
        " · " +
        coverage +
        " of " +
        poses.length +
        " tracked";
  $("demo").querySelector("[value=video]").hidden = !sessions.has("video");
  $("demo").value = source;
  $("analysis").hidden = false;
  $("list").scrollTop = 0;
  $("manage").hidden = source === "synthetic";
  $("credit").hidden = source !== "practice";
  choose(shotIndex);
  const active = $("list").querySelector(".active");
  if (active && shotIndex)
    $("list").scrollTop = active.offsetTop - $("list").firstElementChild.offsetTop;
}
function renderList() {
  const { shots, series } = session,
    shot = selected();
  $("total").textContent = shots.length + (shots.length === 1 ? " shot" : " shots");
  $("comparison").hidden = shots.length < 2;
  const compare = $("compare").value;
  $("compare").replaceChildren(
    new Option("Off", ""),
    ...shots.map((_, i) => new Option(label(i), i)),
  );
  if (compare !== "" && shots[compare] && compare !== String(index)) $("compare").value = compare;
  for (const opt of $("compare").options) opt.disabled = opt.value === String(index);
  $("export").disabled = !shot;
  $("adjust").hidden = !shot;
  $("whole").hidden = !shot;
  $("add").hidden = !!marking;
  $("list").hidden = shots.length <= 1;
  const high = Math.max(...shots.map(duration));
  const scroll = $("list").scrollTop;
  $("list").replaceChildren(
    ...shots.map((s, i) => {
      const b = document.createElement("button");
      b.classList.toggle("active", i === index);
      b.setAttribute("aria-pressed", i === index);
      b.innerHTML =
        "<span>" +
        label(i) +
        (s.edited || s.method === "manual" ? " *" : "") +
        '</span><span class="track"><i style="width:' +
        (100 * duration(s)) / high +
        '%"></i></span><small>' +
        ms(duration(s)) +
        "</small>";
      b.onclick = () => choose(i);
      return b;
    }),
  );
  $("list").scrollTop = scroll;
  $("subtitle").textContent = shot ? "Set point to release" : "No complete shot detected";
  $("list").classList.toggle("long", shots.length >= 5);
  $("details").hidden = !shot;
  $("evidence").hidden = !shot;
  if (!shot) {
    $("stats").textContent =
      (session.source === "video"
        ? "Try the other arm below the graph or mark the shot by hand. "
        : "Mark a set point and release to add a shot. ") + "Missing angles stay blank.";
    return;
  }
  const events = shot.events;
  const evidence = shot.edited
    ? "Adjusted by hand"
    : {
        manual: "Marked by hand",
        pose: "Pose estimate",
        "arm rise": "Arm rise",
        "paired arms": "Both arms",
        "ball + pose": "Ball + pose",
        "motion + pose": "Moving ball + pose",
        "flight + left arm": "Ball + left arm",
        "flight + right arm": "Ball + right arm",
      }[shot.method];
  $("evidence").innerHTML =
    (shots.length === 1 ? "<b>" + ms(duration(shot)) + "</b>" : "") +
    "<span>" +
    evidence +
    "</span>";
  const readings = [
    ["Knee at load", events.Load, 3],
    ["Elbow at set point", events.SetPoint, 2],
    ["Elbow at release", events.Release, 2],
  ];
  const fit = launch(session, shot);
  if (fit) readings.push(["2D launch angle", events.Release, "launch"]);
  if (shot.track.length && shot.poseRelease != null)
    readings.push(["Pose-only estimate", shot.poseRelease, null]);
  $("details").replaceChildren(
    ...readings.map(([name, i, col]) => {
      const row = document.createElement("button");
      row.disabled = i == null;
      row.innerHTML =
        name +
        "<b>" +
        (col === "launch"
          ? deg(fit.degrees)
          : col == null
            ? time(i).toFixed(2) + " s"
            : deg(series[i]?.[col])) +
        "</b>";
      row.onclick = () => {
        pause();
        show(i);
      };
      return row;
    }),
  );
  const summary = stats(session);
  $("stats").innerHTML = summary
    ? "<div>Average<b>" +
      ms(summary.mean) +
      "</b></div><div>Std. deviation<b>" +
      ms(summary.sd) +
      "</b></div>"
    : shot.track.length
      ? "Estimated from the rising ball moving away from the wrist. The trail shows " +
        shot.track.length +
        " observed positions."
      : session.hasSeed
        ? "Ball marked for tracking. The release time is based on arm movement."
        : shot.method === "manual"
          ? "Manual timing. Angles are available only where joints were tracked."
          : "No clear ball separation. Check the arm movement against the video.";
}
function bounds() {
  const e = selected()?.events;
  const watchAll = full || marking || !e;
  start = 0;
  end = session.series.length - 1;
  if (!watchAll) {
    const left = e.Load ?? e.SetPoint,
      right = e.FollowThrough ?? e.Release;
    start = left;
    end = Math.max(right, selected().track.at(-1)?.frame ?? 0);
    while (start > 0 && time(left) - time(start) < 0.35) start--;
    while (end + 1 < session.series.length && time(end) - time(right) < 0.22) end++;
  }
  $("scrub").min = start;
  $("scrub").max = end;
  $("whole").textContent = full ? "Shot only" : "Full clip";
  $("shot").textContent = watchAll ? "FULL CLIP" : label(index).toUpperCase();
  $("marking").hidden = !marking;
  $("events").hidden = !!marking || !e;
  $("trail").hidden = !session.hasSeed && !selected()?.track.length;
}
function choose(i) {
  pause();
  index = i;
  full = false;
  marking = null;
  $("editor").hidden = true;
  $("adjust").textContent = "Edit markers";
  $("notice").textContent = "";
  $("whole").disabled = false;
  $("remove").textContent = "Remove shot";
  $("remove").hidden = session.source === "synthetic";
  $("undo").disabled = !selected()?.edited;
  bounds();
  renderList();
  renderEvents();
  show(selected()?.events.Release ?? 0);
}
function renderEvents() {
  if (!selected()) return;
  const { events } = selected();
  $("events").replaceChildren(
    ...Object.entries(phases).map(([key, name]) => {
      const b = document.createElement("button");
      const i = events[key];
      b.dataset.event = key;
      b.disabled = i == null;
      b.innerHTML = name + "<small>" + (i == null ? "—" : time(i).toFixed(2) + " s") + "</small>";
      b.onclick = () => {
        pause();
        show(i);
      };
      return b;
    }),
  );
}
async function paint() {
  if (rendering) return;
  rendering = true;
  try {
    while (true) {
      const { series, video, poses, side } = session;
      const i = current;
      const row = series[i];
      if (video) {
        try {
          await seek(video, Math.min(video.duration - 0.001, row[1] + 0.001));
        } catch {
          if (video !== session.video) continue;
          $("notice").textContent = "Could not display this frame.";
          pause();
          break;
        }
        if (i !== current || video !== session.video) continue;
      }
      const release = video ? null : poses[i - Math.round(poses[i].flight * 60)];
      draw($("stage"), video, poses, row, release, side, overlay, trail, selected()?.track);
      break;
    }
  } finally {
    rendering = false;
  }
}
function show(i) {
  current = Math.max(start, Math.min(end, i));
  const row = session.series[current];
  $("scrub").value = current;
  $("scrub").setAttribute("aria-valuetext", row[1].toFixed(3) + " seconds");
  $("stamp").textContent = row[1].toFixed(3) + " s";
  $("quality").textContent =
    row[2] == null ? "Arm not tracked" : row[3] == null ? "Knee unavailable" : "";
  $("el").textContent = deg(row[2]);
  $("kn").textContent = deg(row[3]);
  for (const b of $("events").children)
    b.classList.toggle("active", selected()?.events[b.dataset.event] === current);
  chart(
    $("plot"),
    session.series,
    start,
    end,
    current,
    marking ?? selected()?.events ?? {},
    session.shots[$("compare").value]?.events,
  );
  paint();
}
$("compare").onchange = () => show(current);
function pause() {
  cancelAnimationFrame(playing);
  playing = false;
  $("play").innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 3v18l15-9Z"/></svg>';
  $("play").setAttribute("aria-label", "Play shot");
}
$("play").onclick = () => {
  if (playing) return pause();
  if (current === end || (!marking && current === selected()?.events.Release)) show(start);
  $("play").innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg>';
  $("play").setAttribute("aria-label", "Pause");
  let prev = performance.now(),
    t = time(current);
  function tick(now) {
    t += Math.min(0.25, (now - prev) / 1000) * Number($("speed").value);
    if (!rendering) {
      let next = current;
      while (next < end && time(next + 1) <= t) next++;
      if (next !== current) show(next);
    }
    prev = now;
    if (current === end) pause();
    else playing = requestAnimationFrame(tick);
  }
  playing = requestAnimationFrame(tick);
};
$("back").onclick = () => {
  pause();
  show(current - 1);
};
$("next").onclick = () => {
  pause();
  show(current + 1);
};
$("scrub").oninput = (e) => {
  pause();
  show(+e.target.value);
};
$("overlay").onclick = () => {
  overlay = !overlay;
  $("overlay").setAttribute("aria-pressed", overlay);
  paint();
};
function inspect(e) {
  pause();
  const box = $("plot").getBoundingClientRect();
  const t =
    time(start) + ((time(end) - time(start)) * (e.clientX - box.left - 38)) / (box.width - 62);
  let i = start;
  while (i < end && (time(i) + time(i + 1)) / 2 < t) i++;
  show(i);
}
$("plot").onpointerdown = inspect;
$("plot").onpointermove = (e) => {
  if (e.buttons === 1) inspect(e);
};
window.addEventListener("resize", () => {
  if (session) show(current);
});
document.onkeydown = (e) => {
  if (!session || document.querySelector("dialog[open]") || e.target.matches("input,select"))
    return;
  if (e.key === "ArrowRight") $("next").click();
  if (e.key === "ArrowLeft") $("back").click();
  if (e.code === "Space" && !e.target.closest("button")) {
    e.preventDefault();
    $("play").click();
  }
};
$("trail").onclick = () => {
  trail = !trail;
  $("trail").setAttribute("aria-pressed", trail);
  paint();
};
$("whole").onclick = () => {
  pause();
  full = !full;
  bounds();
  show(current);
};
$("add").onclick = () => {
  pause();
  marking = {};
  $("editor").hidden = true;
  $("adjust").hidden = true;
  $("add").hidden = true;
  $("whole").disabled = true;
  $("prompt").textContent = "Find the set point";
  $("capture").textContent = "Mark set";
  bounds();
  show(current);
};
$("stop").onclick = () => choose(index);
$("capture").onclick = () => {
  pause();
  if (marking.SetPoint == null) {
    marking.SetPoint = current;
    $("prompt").textContent = "Find the release";
    $("capture").textContent = "Mark release";
    show(current);
    return;
  }
  const events = { ...marking, Release: current };
  const error = validate(session, events);
  if (error) {
    $("prompt").textContent = error;
    return;
  }
  const shot = { events, original: { ...events }, track: [], method: "manual" };
  session.shots.push(shot);
  session.shots.sort((a, b) => a.events.Release - b.events.Release);
  $("compare").value = "";
  choose(session.shots.indexOf(shot));
};
$("adjust").onclick = () => {
  pause();
  $("editor").hidden = !$("editor").hidden;
  $("adjust").textContent = $("editor").hidden ? "Edit markers" : "Done";
  $("notice").textContent = "";
};
$("mark").onclick = () => {
  pause();
  const shot = selected(),
    e = { ...shot.events, [$("which").value]: current };
  const error = validate(session, e, shot);
  if (error) {
    $("notice").textContent = error;
    return;
  }
  shot.events = e;
  shot.edited = true;
  $("undo").disabled = false;
  $("notice").textContent = "* Manually adjusted. The CSV includes your changes.";
  renderEvents();
  renderList();
  show(current);
};
$("undo").onclick = () => {
  const shot = selected();
  if (validate(session, shot.original, shot)) {
    $("notice").textContent = "Original timing overlaps a new shot.";
    return;
  }
  shot.events = { ...shot.original };
  shot.edited = false;
  choose(index);
};
$("remove").onclick = () => {
  session.shots.splice(index, 1);
  $("compare").value = "";
  choose(Math.max(0, index - 1));
};
function downloadCSV(text, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("info").onclick = () => {
  pause();
  $("guide").showModal();
};
$("export").onclick = () => downloadCSV(exportCSV(session), "shotlab.csv");
$("framesCSV").onclick = () => downloadCSV(frameCSV(session), "shotlab-frames.csv");
importer(install, pause);
$("reprocess").onclick = () => $("rerun").click();
async function load(name) {
  if (sessions.has(name)) return switchTo(sessions.get(name));
  if (name === "synthetic") return install(sample(), "Right");
  $("demo").disabled = $("upload").disabled = true;
  try {
    const { video, poses } = await example();
    install(poses, "Right", video, "practice");
  } catch {
    install(sample(), "Right");
    $("notice").textContent = "The outdoor video could not load. Showing synthetic shots.";
  } finally {
    $("demo").disabled = $("upload").disabled = false;
  }
}
$("demo").onchange = (e) => load(e.target.value);
try {
  detect = await detector();
  await load("practice");
} catch (err) {
  console.error(err);
  $("source").textContent = "Could not load ShotLab. Reload with WebAssembly enabled.";
}
