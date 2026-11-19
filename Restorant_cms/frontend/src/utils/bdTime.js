/**
 * Bangladesh Time (Asia/Dhaka, UTC+6) — single source of truth for every date/time
 * shown or defaulted anywhere in the app.
 */
export const BD_TZ = "Asia/Dhaka";

// Calendar date (YYYY-MM-DD) in Bangladesh for a given instant (default: now)
export const bdDate = (input = new Date()) => {
  const d = input instanceof Date ? input : new Date(input);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BD_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
};

export const todayBD = () => bdDate(new Date());

export const bdTime = (input) => {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BD_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(d);
};

// "08 Nov 2026"
export const bdDateLabel = (input) => {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BD_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
};

// "08 Nov 2026, 03:45:10 pm"
export const bdDateTime = (input) => {
  if (!input) return "-";
  return `${bdDateLabel(input)}, ${bdTime(input)}`;
};

/**
 * Make every legacy `toLocaleDateString/TimeString/String()` call in the app render in
 * Bangladesh time, regardless of the viewer's device time zone.
 */
export const installBangladeshTimeZone = () => {
  if (Date.prototype.__bdPatched) return;
  const wrap = (name) => {
    const orig = Date.prototype[name];
    Date.prototype[name] = function (locales, options) {
      return orig.call(this, locales, { timeZone: BD_TZ, ...(options || {}) });
    };
  };
  ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"].forEach(wrap);
  Object.defineProperty(Date.prototype, "__bdPatched", { value: true });
};
