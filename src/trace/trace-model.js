// What the trace page shows, worked out from run records. Pure.

// The kept reviews plus the one on screen in the popup, newest first. Each is
// numbered among the reviews of the same job.
export function listReviews(history, current) {
  const known = history.some((run) => run.id === current?.id);
  const live = current?.steps.length || current?.status === "running";
  const runs = [...history, ...(!known && live ? [current] : [])].sort((a, b) =>
    a.startedAt.localeCompare(b.startedAt),
  );
  const seen = new Map();
  return runs
    .map((run) => {
      const job = run.card.job?.url || titleOf(run);
      seen.set(job, (seen.get(job) ?? 0) + 1);
      return { run, number: seen.get(job) };
    })
    .reverse();
}

export function titleOf({ card }) {
  const { title, company } = card.posting ?? {};
  if (title) return company ? `${title}, ${company}` : title;
  return card.job?.title || "Job page";
}

// Each model call with the tool calls it asked for.
export function toTree(steps) {
  const calls = [];
  for (const step of steps) {
    if (step.kind === "model") calls.push({ model: step, tools: [] });
    else calls.at(-1)?.tools.push(step);
  }
  return calls;
}

export function formatMs(ms) {
  if (typeof ms !== "number") return "";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const sum = (steps) => steps.reduce((total, step) => total + (step.ms ?? 0), 0);

export function timings(steps) {
  const models = steps.filter((step) => step.kind === "model");
  const tools = steps.filter((step) => step.kind === "tool");
  return {
    total: sum(steps),
    longest: Math.max(0, ...steps.map((step) => step.ms ?? 0)),
    text: `${plural(models.length, "model call")} took ${formatMs(sum(models))}. ${plural(tools.length, "tool call")} took ${formatMs(sum(tools))}.`,
  };
}
