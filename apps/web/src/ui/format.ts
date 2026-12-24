import { HOURS_PER_DAY } from "@portfolio/core/domain";

const NAMES: Readonly<Record<string, string>> = { it: "IT", onsite: "On-site" };

export const titled = (value: string) =>
  NAMES[value] ?? `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

export const count = (value: number) => value.toLocaleString("en-US");

export const counted = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

export const companyCount = (value: number) =>
  counted(value, "company", "companies");

export const ago = (posted: number | null, hour: number | null) => {
  if (posted === null || hour === null) {
    return "Unknown";
  }
  const hours = hour - posted;
  if (hours < HOURS_PER_DAY) {
    return hours < 1 ? "Just now" : `${counted(hours, "hour")} ago`;
  }
  const days = Math.floor(hours / HOURS_PER_DAY);
  if (days < 2) {
    return "Yesterday";
  }
  if (days < 14) {
    return `${days} days ago`;
  }
  if (days < 60) {
    return `${Math.floor(days / 7)} weeks ago`;
  }
  return days < 365
    ? `${Math.floor(days / 30)} months ago`
    : `${counted(Math.floor(days / 365), "year")} ago`;
};
