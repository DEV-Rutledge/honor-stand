/** Interpret a local date and time in a named zone as a UTC Date. */
export function zonedLocalToUtc(date: string, time: string, timeZone: string): Date {
  const stamp = `${date}T${time.length === 5 ? `${time}:00` : time}`;
  const utcGuess = new Date(`${stamp}Z`);
  const shown = new Date(utcGuess.toLocaleString("en-US", { timeZone: "UTC" }));
  const zoned = new Date(utcGuess.toLocaleString("en-US", { timeZone }));
  return new Date(utcGuess.getTime() + (shown.getTime() - zoned.getTime()));
}

export function formatWindow(
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
): { day: string; range: string } {
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(startsAt);
  const t = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  return { day, range: `${t.format(startsAt)}–${t.format(endsAt)}` };
}
