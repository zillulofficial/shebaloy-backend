/** The hospital works on Bangladesh time (UTC+6, no daylight saving) wherever the server runs. */
export const TIMEZONE = "+06:00";
const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];

const local = (at = new Date()) => new Date(at.getTime() + OFFSET_MS).toISOString();
/** YYYY-MM-DD */
export const localDate = (at?: Date) => local(at).slice(0, 10);
/** HH:mm */
export const localTime = (at?: Date) => local(at).slice(11, 16);
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const dayOf = (date: string): Day => DAYS[new Date(date).getUTCDay()]!;
/** The moment a local day starts, and the moment the next one does. */
export const startOfDay = (date: string) => new Date(`${date}T00:00:00${TIMEZONE}`);
export const endOfDay = (date: string) => new Date(startOfDay(date).getTime() + DAY_MS);
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
