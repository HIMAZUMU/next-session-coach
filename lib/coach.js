// Next-session proposal logic.
//
// Philosophy (the product's point of view):
// - One small target per session: same weight, one more rep somewhere.
// - Rest and light days are legitimate choices, never a debt to repay.
// - Every proposal shows its evidence: what the last sessions actually were.
// - Nothing is written back to Hevy without explicit approval.

function workingSets(exercise) {
  return (exercise.sets ?? []).filter((s) => s.type !== "warmup");
}

function totalReps(exercise) {
  return workingSets(exercise).reduce((n, s) => n + (s.reps ?? 0), 0);
}

function topWeight(exercise) {
  const ws = workingSets(exercise).map((s) => s.weight_kg).filter((w) => w != null);
  return ws.length ? Math.max(...ws) : null;
}

function daysBetween(a, b) {
  return Math.round((a - b) / 86400000);
}

function dayLabel(n) {
  return n === 0 ? "today" : n === 1 ? "1 day ago" : `${n} days ago`;
}

// Group workouts into recurring session patterns by title.
// Titles like "フルボディ1" / "Full Body A" repeat; one-off titles fall back
// to a single "recent session" pattern.
export function sessionPatterns(workouts) {
  const byTitle = new Map();
  for (const w of workouts) {
    const key = (w.title ?? "Workout").trim();
    if (!byTitle.has(key)) byTitle.set(key, []);
    byTitle.get(key).push(w);
  }
  return [...byTitle.entries()]
    .map(([title, sessions]) => ({
      title,
      sessions: sessions.sort((a, b) => new Date(b.start_time) - new Date(a.start_time)),
      lastDone: new Date(sessions[0].start_time),
      count: sessions.length,
    }))
    .sort((a, b) => b.lastDone - a.lastDone);
}

// Pick the main lift of a session: the weighted exercise with the most
// working volume in the latest instance.
function mainLift(session) {
  let best = null;
  for (const ex of session.exercises ?? []) {
    const w = topWeight(ex);
    if (w == null) continue;
    const volume = workingSets(ex).reduce(
      (n, s) => n + (s.weight_kg ?? 0) * (s.reps ?? 0),
      0
    );
    if (!best || volume > best.volume) best = { exercise: ex, weight: w, volume };
  }
  return best;
}

export function proposeNextSession(workouts, now = new Date()) {
  if (!workouts?.length) {
    return {
      kind: "no-data",
      headline: "No workouts yet",
      reasoning: ["Connect Hevy and log a session, and the coach can start from your real history."],
    };
  }

  const sorted = [...workouts].sort(
    (a, b) => new Date(b.start_time) - new Date(a.start_time)
  );
  const stats = {
    sessionsLast28Days: sorted.filter(
      (w) => daysBetween(now, new Date(w.start_time)) <= 28
    ).length,
    patterns: sessionPatterns(sorted)
      .filter((p) => p.count >= 2)
      .map((p) => ({
        title: p.title,
        count: p.count,
        lastDoneDaysAgo: daysBetween(now, p.lastDone),
      })),
  };
  const patterns = sessionPatterns(sorted);
  const recurring = patterns.filter((p) => p.count >= 2);
  const lastSession = sorted[0];
  const daysSinceLast = daysBetween(now, new Date(lastSession.start_time));

  const reasoning = [];
  reasoning.push(`Last session: "${lastSession.title}", ${dayLabel(daysSinceLast)}.`);

  // Trained today or yesterday: rest is the honest proposal, but still show
  // what comes next so the user can plan.
  if (daysSinceLast <= 1 && recurring.length) {
    const next = [...recurring].sort((a, b) => a.lastDone - b.lastDone)[0];
    reasoning.push(
      `You trained ${daysSinceLast === 0 ? "today" : "yesterday"}, so recovery is a legitimate choice — not a debt.`
    );
    reasoning.push(
      `When you are ready, "${next.title}" is next in your rotation (last done ${dayLabel(daysBetween(now, next.lastDone))}). Here is the preview:`
    );
    const preview = buildSessionProposal(next, now, []);
    return {
      kind: "rest",
      headline: "Rest, or go light",
      nextPattern: next.title,
      menu: preview.menu,
      smallTarget: preview.smallTarget,
      reasoning: [...reasoning, ...preview.reasoning],
      restOption: preview.restOption,
      stats,
    };
  }

  // Choose the recurring pattern done longest ago; fall back to repeating
  // the most recent session's structure.
  const chosen = recurring.length
    ? [...recurring].sort((a, b) => a.lastDone - b.lastDone)[0]
    : patterns[0];
  reasoning.push(
    recurring.length
      ? `"${chosen.title}" is the session you have gone longest without (${daysBetween(now, chosen.lastDone)} days, done ${chosen.count} times in your recent history).`
      : `No repeating pattern found yet, so this proposal mirrors your latest session.`
  );
  const proposal = buildSessionProposal(chosen, now, reasoning);
  proposal.stats = stats;
  return proposal;
}

function buildSessionProposal(chosen, now, reasoning) {
  const template = chosen.sessions[0];
  const previous = chosen.sessions[1] ?? null;

  const lift = mainLift(template);
  let smallTarget = null;
  if (lift) {
    const reps = totalReps(lift.exercise);
    const prevEx = previous?.exercises?.find(
      (e) => e.exercise_template_id === lift.exercise.exercise_template_id
    );
    const prevWeight = prevEx ? topWeight(prevEx) : null;
    const prevReps = prevEx && prevWeight === lift.weight ? totalReps(prevEx) : null;
    if (prevEx && prevWeight != null && prevWeight < lift.weight) {
      smallTarget = {
        exercise: lift.exercise.title,
        text: `${lift.weight}kg for ${reps + 1} total reps — one more than last time (${reps}), holding the heavier weight.`,
      };
      reasoning.push(
        `${lift.exercise.title} moved up from ${prevWeight}kg to ${lift.weight}kg last time for ${reps} total reps. Hold the weight, add one rep.`
      );
    } else if (prevReps != null && reps < prevReps) {
      smallTarget = {
        exercise: lift.exercise.title,
        text: `${lift.weight}kg for ${reps} total reps again — matching last time is enough after a dip from ${prevReps}.`,
      };
      reasoning.push(
        `${lift.exercise.title} dipped from ${prevReps} to ${reps} total reps at ${lift.weight}kg, so the target is to match, not beat.`
      );
    } else {
      smallTarget = {
        exercise: lift.exercise.title,
        text: `${lift.weight}kg for ${reps + 1} total reps — one more than last time (${reps}).`,
      };
      reasoning.push(
        `${lift.exercise.title} was ${lift.weight}kg × ${reps} total reps last time${prevReps != null ? ` (before that ${prevReps})` : ""}. Same weight, one more rep somewhere.`
      );
    }
  }

  // A single logged session can be partial (cut short, warmups only).
  // For exercises with very few working sets, borrow the fuller set list
  // from the previous instance of the same session pattern.
  const menu = (template.exercises ?? []).map((ex) => {
    let sets = workingSets(ex);
    if (sets.length < 2 && previous) {
      const prevEx = previous.exercises?.find(
        (e) => e.exercise_template_id === ex.exercise_template_id
      );
      const prevSets = prevEx ? workingSets(prevEx) : [];
      if (prevSets.length > sets.length) sets = prevSets;
    }
    return {
      title: ex.title,
      exerciseTemplateId: ex.exercise_template_id,
      sets: sets.map((s) => ({
        weightKg: s.weight_kg,
        reps: s.reps,
        distanceMeters: s.distance_meters,
        durationSeconds: s.duration_seconds,
      })),
    };
  });

  return {
    kind: "session",
    headline: chosen.title,
    basedOn: template.start_time,
    menu,
    smallTarget,
    reasoning,
    restOption: "Skipping or going light is fine. This proposal will still be here, unchanged, tomorrow.",
  };
}
