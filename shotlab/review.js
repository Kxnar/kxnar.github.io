// Use source sample indices throughout review. Filtering can drop any number
// of records. Keep those timestamps accessible, with blank angle readouts.
import { extensions, pairedExtensions, gatherBeforeFlight } from "./extension.js";
import { ballRelease, flightFit, motionRelease } from "./ball.js";
import { joints } from "./vision.js";

export function review(detect, poses, side, video = null, source = "synthetic") {
  if (poses.length < 2) throw Error("Could not read enough frames.");
  const result = detect(poses, side);
  const series = poses.map(({ t }, i) => [i, t, null, null, null, null]);
  for (const row of result.series) series[row[0]] = row;
  const wrist = joints(side)[2];
  const flights = motionRelease(poses, wrist);
  const time = (i) => poses[i].t;
  const duplicate = (shots, { SetPoint, Release }) =>
    shots.some(
      ({ events: e }) =>
        Math.abs(time(e.Release) - time(Release)) < 0.7 ||
        (SetPoint <= e.Release && e.SetPoint <= Release),
    );
  const candidates = result.shots.map((s) => ({
    method: "pose",
    events: Object.fromEntries(Object.entries(s.events).map(([k, i]) => [k, result.series[i][0]])),
  }));

  const rises = extensions(poses, side);
  const paired = pairedExtensions(poses, side);
  for (const { events, reliable, method, gathered } of [
    ...rises.filter((a) => a.reliable).map((a) => ({ ...a, method: "arm rise" })),
    ...paired.map((a) => ({ ...a, method: "paired arms" })),
    ...rises.filter((a) => !a.reliable).map((a) => ({ ...a, method: "arm rise" })),
  ]) {
    const { SetPoint, Release } = events;
    if (method !== "paired arms" && (series[SetPoint][2] == null || series[Release][2] == null))
      continue;
    if (duplicate(candidates, events)) continue;
    candidates.push({
      events,
      method,
      reliable: reliable && (method === "paired arms" || gathered),
    });
  }
  candidates.sort((a, b) => a.events.Release - b.events.Release);

  const shots = [];
  for (const [index, candidate] of candidates.entries()) {
    const { events, method, reliable = true } = candidate;
    // A brief glimpse of the knee far ahead of the set is not a
    // reliable load marker when the leg is cropped during the push.
    if (
      events.Load != null &&
      series.slice(events.Load, events.SetPoint + 1).filter((row) => row[3] != null).length <
        0.6 * (events.SetPoint - events.Load + 1)
    )
      delete events.Load;
    const poseRelease = events.Release;
    const motion = flights.find(
      (f) =>
        Math.abs(time(f.frame) - time(poseRelease)) < 0.32 ||
        (method === "arm rise" && f.frame > poseRelease && f.frame < events.FollowThrough),
    );
    const flight = ballRelease(poses, events, wrist) ?? motion;
    const nextSet = candidates[index + 1]?.events.SetPoint ?? Infinity;
    const useBall =
      flight &&
      flight.frame < nextSet &&
      series[flight.frame][2] != null &&
      time(flight.frame) - time(events.SetPoint) >= 0.03 &&
      (events.FollowThrough == null || flight.frame < events.FollowThrough);
    if (!useBall && !reliable) continue;
    if (useBall) events.Release = flight.frame;
    shots.push({
      events,
      original: { ...events },
      poseRelease,
      track: useBall ? flight.track : [],
      method: useBall ? (flight === motion ? "motion + pose" : "ball + pose") : method,
    });
  }
  // A ball track still needs a continuous gather. Try the selected
  // arm first, then the other wrist if the shooter obscures that arm.
  const other = side === "Right" ? "Left" : "Right";
  for (const [arm, paths] of [
    [side, flights],
    [other, motionRelease(poses, joints(other)[2])],
  ]) {
    for (const { frame, track } of paths) {
      let timingArm = arm;
      let events = gatherBeforeFlight(poses, timingArm, frame);
      // If only the opposite arm shows the gather, both hands must
      // converge at the observed release before borrowing its timing.
      if (!events) {
        const left = poses[frame].points?.[15],
          right = poses[frame].points?.[16];
        const ball = track.find((p) => p.frame === frame);
        if (!left || !right || Math.hypot(left.x - right.x, left.y - right.y) > 3 * ball.r)
          continue;
        timingArm = arm === side ? other : side;
        events = gatherBeforeFlight(poses, timingArm, frame);
      }
      if (!events || duplicate(shots, events)) continue;
      shots.push({
        events,
        original: { ...events },
        track,
        method: "flight + " + timingArm.toLowerCase() + " arm",
      });
    }
  }
  shots.sort((a, b) => a.events.Release - b.events.Release);
  return {
    poses,
    series,
    side,
    video,
    source,
    shots,
    hasSeed: poses.some((p) => p.ball),
    initialCount: shots.length,
    coverage: result.series.length,
    stats: result.stats,
  };
}

export function timing(session, shot) {
  const { Release, SetPoint } = shot.events;
  return session.series[Release][1] - session.series[SetPoint][1];
}
export function stats(session) {
  const { shots } = session;
  if (shots.length < 5) return null;
  if (
    session.stats &&
    shots.every((s) => s.method === "pose" && !s.edited) &&
    shots.length === session.initialCount
  )
    return session.stats;
  const values = shots.map((s) => timing(session, s));
  const mean = values.reduce((a, b) => a + b) / values.length;
  return {
    mean,
    sd: Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)),
  };
}

export function validate(session, events, except) {
  const { Load, SetPoint, Release, FollowThrough } = events;
  const duration = timing(session, { events });
  if (
    Load >= SetPoint ||
    SetPoint >= Release ||
    Release >= FollowThrough ||
    duration < 0.03 ||
    duration > 3
  )
    return "Keep markers in order with 30 ms to 3 seconds between set and release.";
  if (
    session.shots.some(
      (s) => s !== except && s.events.SetPoint <= Release && s.events.Release >= SetPoint,
    )
  )
    return "That overlaps another shot. Edit its markers or remove it first.";
  return "";
}
export function launch(session, shot) {
  if (!shot.track.length || shot.events.Release !== shot.original.Release) return null;
  return flightFit(shot.track, session.series[shot.events.Release][1]);
}
export const method = (shot) => (shot.edited ? "manual edit" : shot.method);
export function exportCSV(session) {
  const rows = session.shots.map((s, i) => {
    const e = s.events;
    return [
      i + 1,
      session.source,
      session.side,
      method(s),
      ...["Load", "SetPoint", "Release", "FollowThrough"].map((k) =>
        e[k] == null ? "" : session.series[e[k]][1].toFixed(4),
      ),
      Math.round(timing(session, s) * 1000),
      session.series[e.SetPoint][2]?.toFixed(1),
      session.series[e.Release][2]?.toFixed(1),
      session.series[e.Load]?.[3]?.toFixed(1),
      session.series[s.poseRelease]?.[1].toFixed(4),
      s.track.length,
      launch(session, s)?.degrees.toFixed(1),
    ];
  });
  return [
    "shot,source,side,markers,load_s,set_s,release_s,follow_end_s,set_to_release_ms,set_elbow_deg,release_elbow_deg,load_knee_deg,pose_release_s,ball_samples,projected_launch_deg",
    ...rows.map((r) => r.join(",")),
  ].join("\r\n");
}

// Preserve even untracked samples so that re-importing the data cannot
// silently shrink time. All image coordinates refer to the original frame.
export function frameCSV(session) {
  const path = new Map(session.shots.flatMap((s) => s.track.map((p) => [p.frame, p])));
  const names = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"];
  const header = [
    "sample",
    "time_s",
    "source",
    "side",
    "elbow_deg",
    "knee_deg",
    ...names.flatMap((j) => [j + "_x", j + "_y", j + "_visibility"]),
    "ball_x",
    "ball_y",
    "ball_radius",
    "ball_method",
  ];
  const indices = joints(session.side);
  const rows = session.series.map(([i, t, elbow, knee]) => {
    const { points, ball } = session.poses[i];
    const b = path.get(i) ?? ball;
    const positions = indices.flatMap((id) => {
      const p = points?.[id];
      return p && p.v >= 0.3
        ? [p.x.toFixed(2), p.y.toFixed(2), p.v.toFixed(3)]
        : ["", "", p?.v.toFixed(3)];
    });
    return [
      i,
      t.toFixed(5),
      session.source,
      session.side,
      elbow?.toFixed(2),
      knee?.toFixed(2),
      ...positions,
      b?.x.toFixed(2),
      b?.y.toFixed(2),
      b?.r.toFixed(2),
      path.has(i) ? "flight" : ball?.seed ? "seed" : ball ? "tracked" : "",
    ].join(",");
  });
  return [header.join(","), ...rows].join("\r\n");
}
