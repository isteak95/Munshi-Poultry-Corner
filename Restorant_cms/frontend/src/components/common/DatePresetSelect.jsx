import React from "react";
import { bdDate } from "../../utils/bdTime.js";

const shiftDays = (n) => bdDate(new Date(Date.now() - n * 86400000));

/** Quick date-range presets, always computed on the Bangladesh calendar (Asia/Dhaka). */
export const getPresetRange = (preset) => {
  const today = bdDate(new Date());
  switch (preset) {
    case "today":
      return { start: today, end: today };
    case "yesterday": {
      const y = shiftDays(1);
      return { start: y, end: y };
    }
    case "last7":
      return { start: shiftDays(6), end: today };
    case "month":
      return { start: `${today.slice(0, 8)}01`, end: today };
    default:
      return { start: "", end: "" };
  }
};

const detectPreset = (start, end) => {
  if (!start && !end) return "all";
  for (const p of ["today", "yesterday", "last7", "month"]) {
    const r = getPresetRange(p);
    if (r.start === start && r.end === end) return p;
  }
  return "custom";
};

export default function DatePresetSelect({ startDate, endDate, onChange, className = "", label = "Date Range" }) {
  const current = detectPreset(startDate, endDate);
  return (
    <div className={className}>
      {label && <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">{label}</label>}
      <select
        value={current}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "custom") return; // keep the manually chosen dates
          const r = getPresetRange(v);
          onChange(r.start, r.end);
        }}
        className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-[#00a2d3] outline-none"
      >
        <option value="all">All Dates</option>
        <option value="today">Today</option>
        <option value="yesterday">Yesterday</option>
        <option value="last7">Last 7 Days</option>
        <option value="month">This Month</option>
        <option value="custom">Custom</option>
      </select>
    </div>
  );
}
