import { useEffect, useState } from "react";

/** Returns `value` after it has stopped changing for `delay` ms (live search without request spam). */
export default function useDebouncedValue(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
