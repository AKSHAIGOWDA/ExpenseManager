export const APP_TIMEZONE = (import.meta.env.VITE_APP_TIMEZONE as string) || "Asia/Kolkata";

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const dateOnlyFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const monthKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
});

const monthLabelFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  month: "short",
  year: "numeric",
});

const fullMonthLabelFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  month: "long",
  year: "numeric",
});

const shortMonthOnlyFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  month: "short",
});

const dayTwoDigitFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
});

export function formatDateTimeIST(iso: string | Date): string {
  return dateTimeFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function formatDateIST(iso: string | Date): string {
  return dateOnlyFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function getMonthKeyIST(iso: string | Date): string {
  return monthKeyFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function formatMonthLabelIST(iso: string | Date): string {
  return monthLabelFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function formatFullMonthLabelIST(iso: string | Date): string {
  return fullMonthLabelFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function formatShortMonthDayIST(iso: string | Date): { month: string; day: string } {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  return {
    month: shortMonthOnlyFormatter.format(date),
    day: dayTwoDigitFormatter.format(date),
  };
}

/**
 * Formats an ISO timestamp into `YYYY-MM-DDTHH:mm` in Asia/Kolkata for <input type="datetime-local">
 */
export function toISTDateTimeLocalInput(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` string interpreted as Asia/Kolkata (+05:30) to UTC ISO string.
 */
export function fromISTDateTimeLocalInput(localValue: string): string {
  if (!localValue) return new Date().toISOString();
  return new Date(`${localValue}:00+05:30`).toISOString();
}
