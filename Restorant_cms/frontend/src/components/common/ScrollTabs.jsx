import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One tab bar for the whole app: a single row that scrolls sideways (snap scrolling, no wrapping,
 * no cut text), with soft edge fades that show there is more, and the ACTIVE tab scrolled into view.
 * Mark the active tab with data-active="true" (or aria-selected="true" / aria-current="page").
 */
const ACTIVE = '[data-active="true"], [aria-selected="true"], [aria-current="page"]';

export default function ScrollTabs({ className = "", children, as: Tag = "div", ...rest }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  // active tab -> centered inside the bar (only the bar scrolls, never the page)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const a = el.querySelector(ACTIVE);
    if (a) {
      const target = a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2;
      el.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    }
    measure();
  });

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const mask = `${edge.left ? "scroll-tabs-fade-l" : ""} ${edge.right ? "scroll-tabs-fade-r" : ""}`;
  return (
    <Tag ref={ref} role="tablist" onScroll={measure} className={`scroll-tabs ${mask} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
