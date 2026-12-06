// The shop runs on Indian time (no daylight saving), so "today" and "this month" are cut at midnight IST.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const startOfIstDay = (day: string): Date => new Date(`${day}T00:00:00+05:30`);

export const startOfNextIstDay = (day: string): Date => new Date(startOfIstDay(day).getTime() + DAY_MS);

// The calendar day, as YYYY-MM-DD, that an instant falls on in India.
export const istDayOf = (instant: Date): string => new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

export const addDays = (day: string, days: number): string => istDayOf(new Date(startOfIstDay(day).getTime() + days * DAY_MS));
