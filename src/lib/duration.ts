/**
 * Pulls a study length out of a typed line: "45m", "45 min", "1h", "1.5 hours", "1h30m" or
 * "for 20 minutes". The length is removed from the title, so "20 minutes of vocab" becomes "vocab".
 * It is plain TypeScript so the planner page and the planner endpoints read lines the same way.
 */
export function readDuration(line: string): { title: string; minutes: number | null } {
  let minutes = 0;
  let found = false;

  let title = line.replace(/(?:\bfor\s+)?\b(\d(?:\.\d)?)\s*(?:hours?|hrs?|h)(?![a-z])/gi, (_m, h) => {
    minutes += Math.round(parseFloat(h) * 60);
    found = true;
    return " ";
  });
  title = title.replace(/(?:\bfor\s+)?\b(\d{1,3})\s*(?:minutes?|mins?|m)(?![a-z])/gi, (_m, m) => {
    minutes += parseInt(m, 10);
    found = true;
    return " ";
  });

  title = title
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^(?:for|of|on)\s+/i, "")
    .trim();

  return { title, minutes: found && minutes > 0 ? Math.min(minutes, 480) : null };
}
