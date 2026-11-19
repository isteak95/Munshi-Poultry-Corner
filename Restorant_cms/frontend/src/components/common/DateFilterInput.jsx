import React, { useRef, useState } from "react";
import { X } from "lucide-react";

/**
 * Drop-in replacement for <input type="date" /> on filter bars.
 * One-click reset: a small "clear" (x) button shows whenever the box holds ANYTHING - a full date or
 * a half-typed one (e.g. only the day entered, which the browser reports as value "" + badInput).
 * Clearing empties the box itself and calls the same onChange handler with an empty value
 * (e.target.value === "", e.target.name preserved), so no date ever has to be picked first.
 */
export default function DateFilterInput({ value, onChange, className = "", name, style, disabled, onKeyUp, onBlur, ...rest }) {
  const inputRef = useRef(null);
  const [partial, setPartial] = useState(false);
  const hasValue = Boolean(value);
  const showClear = (hasValue || partial) && !disabled;
  const isFullWidth = /(^|\s)w-full(\s|$)/.test(className);

  // A half-typed date has no value yet: the browser flags it as badInput
  const checkPartial = (el) => setPartial(Boolean(el?.validity?.badInput));

  const handleChange = (e) => {
    checkPartial(e.target);
    if (typeof onChange === "function") onChange(e);
  };

  const handleClear = () => {
    if (inputRef.current) inputRef.current.value = ""; // also wipes half-typed segments
    setPartial(false);
    if (typeof onChange === "function") {
      onChange({ target: { value: "", name }, currentTarget: { value: "", name } });
    }
  };

  return (
    <span className={`relative min-w-0 ${isFullWidth ? "block w-full" : "inline-block align-middle"}`}>
      <input
        ref={inputRef}
        type="date"
        name={name}
        value={value || ""}
        onChange={handleChange}
        onKeyUp={(e) => {
          checkPartial(e.currentTarget);
          onKeyUp?.(e);
        }}
        onBlur={(e) => {
          checkPartial(e.currentTarget);
          onBlur?.(e);
        }}
        disabled={disabled}
        className={className}
        style={showClear ? { ...style, paddingRight: "1.4rem" } : style}
        {...rest}
      />
      {showClear && (
        <button
          type="button"
          onClick={handleClear}
          title="Clear date"
          aria-label="Clear date"
          className="absolute right-0.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer print:hidden"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </span>
  );
}
