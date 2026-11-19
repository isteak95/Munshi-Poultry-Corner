/**
 * Bangladesh Time (UTC+6, no DST) helpers.
 * Dates are stored as UTC instants in MongoDB; when a client sends a bare calendar
 * date ("YYYY-MM-DD") we attach the CURRENT Bangladesh clock time so every
 * transaction keeps a correct date AND time.
 */
const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

const bdParts = (d = new Date()) => {
  const shifted = new Date(d.getTime() + BD_OFFSET_MS);
  const iso = shifted.toISOString(); // YYYY-MM-DDTHH:mm:ss.sssZ (already BD wall-clock)
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
};

export const nowBD = () => new Date();

export const toBDDate = (input) => {
  if (!input) return new Date();
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return new Date(`${input.trim()}T${bdParts().time}+06:00`);
  }
  const d = new Date(input);
  return isNaN(d.getTime()) ? new Date() : d;
};

// Calendar day (YYYY-MM-DD) of an input as seen on the Bangladesh clock.
export const bdDayString = (input) => {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}/.test(input.trim()) && input.trim().length === 10) {
    return input.trim();
  }
  const d = new Date(input);
  return isNaN(d.getTime()) ? bdParts().date : bdParts(d).date;
};

/** 00:00:00.000 Bangladesh time of the given day (independent of server timezone). */
export const bdStartOfDay = (input) => new Date(`${bdDayString(input)}T00:00:00.000+06:00`);

/** 23:59:59.999 Bangladesh time of the given day (independent of server timezone). */
export const bdEndOfDay = (input) => new Date(`${bdDayString(input)}T23:59:59.999+06:00`);

/**
 * For updates: if the client re-sends the SAME calendar day as the stored record,
 * keep the original timestamp (preserves the time); otherwise stamp the new day with BD time-of-day.
 */
export const toBDDateKeepTime = (input, existing) => {
  if (!input) return existing || new Date();
  if (existing && bdDayString(input) === bdParts(new Date(existing)).date) return existing;
  return toBDDate(input);
};

export const formatBD = (input) => {
  const d = input ? new Date(input) : new Date();
  const { date, time } = bdParts(d);
  return `${date} ${time} (BST)`;
};
