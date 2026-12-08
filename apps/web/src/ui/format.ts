export const titled = (value: string) =>
  value === "onsite"
    ? "On-site"
    : `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;

export const count = (value: number) => value.toLocaleString("en-US");

export const counted = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

export const companyCount = (value: number) =>
  counted(value, "company", "companies");

export const ago = (days: number) => {
  if (days < 2) {
    return days === 0 ? "Today" : "Yesterday";
  }
  if (days < 14) {
    return `${days} days ago`;
  }
  return days < 60
    ? `${Math.floor(days / 7)} weeks ago`
    : `${Math.floor(days / 30)} months ago`;
};
