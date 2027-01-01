// Use source sample indices throughout review. Filtering can drop any number
// of records. Keep those timestamps accessible, with blank angle readouts.
import { ballRelease, flightFit } from "./ball.js";
import { joints } from "./vision.js";

export function review(detect, poses, side, video = null, source = "synthetic") {
  if (poses.length < 2) throw Error("Could not read enough frames.");
  const result = detect(poses, side);
  const series = poses.map(({ t }, i) => [i, t, null, null, null, null]);
  for (const row of result.series) series[row[0]] = row;
  const shots = result.shots.map((s) => {
    const events = Object.fromEntries(
      Object.entries(s.events).map(([k, i]) => [k, result.series[i][0]]),
    );
    // A brief glimpse of the knee far ahead of the set is not a
    // reliable load marker when the leg is cropped during the push.
    if (
      events.Load != null &&
      series.slice(events.Load, events.SetPoint + 1).filter((row) => row[3] != null).length <
        0.6 * (events.SetPoint - events.Load + 1)
    )
      delete events.Load;
    const poseRelease = events.Release;
    const flight = ballRelease(poses, events, joints(side)[2]);
    const useBall =
      flight &&
      series[flight.frame][2] != null &&
      series[flight.frame][1] - series[events.SetPoint][1] >= 0.03;
    if (useBall) events.Release = flight.frame;
    return {
      events,
      original: { ...events },
      poseRelease,
      track: useBall ? flight.track : [],
      method: useBall ? "ball + pose" : "pose",
    };
  });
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
