const UNITS: [seconds: number, suffix: string][] = [
  [86_400, "d"],
  [3_600, "h"],
  [60, "m"],
];

/** "5m ago", or the date once it is a week old. */
export function timeAgo(date: Date, now: number): string {
  const seconds = (now - date.getTime()) / 1000;
  if (seconds >= 7 * 86_400) return day(date);
  for (const [length, suffix] of UNITS) {
    if (seconds >= length) return `${Math.floor(seconds / length)}${suffix} ago`;
  }
  return "just now";
}

/** "2026-12-28 01:23", in the time zone of the device. */
export function dateAndTime(date: Date): string {
  return `${day(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function day(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function pad(number: number): string {
  return String(number).padStart(2, "0");
}
