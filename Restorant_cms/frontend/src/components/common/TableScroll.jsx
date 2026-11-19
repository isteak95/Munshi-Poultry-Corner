import { useCallback, useEffect, useRef, useState } from "react";

/**
 * THE one wrapper for every wide table in the app (same behaviour everywhere):
 *  - the table gets its own horizontal scroll container (smooth touch scrolling, never the page),
 *  - soft edge shadows show on the side where more columns are hidden (scroll hint),
 *  - optional sticky first column on small screens (stickyFirst, headBg = header colour) so the row's name stays visible,
 *  - cell text is never clipped: the table keeps its natural width and the container scrolls.
 * Usage:  <TableScroll><table className="w-full">…</table></TableScroll>
 */
export default function TableScroll({ className = "", innerClassName = "", stickyFirst = false, headBg, children, ...rest }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    measure();
    const el = ref.current;
    let ro;
    if (typeof ResizeObserver !== "undefined" && el) {
      ro = new ResizeObserver(measure);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [measure]);

  return (
    <div className={`table-scroll-wrap ${className}`} style={headBg ? { "--ts-head-bg": headBg } : undefined} {...rest}>
      <div
        ref={ref}
        onScroll={measure}
        className={`table-scroll ${stickyFirst ? "table-scroll-sticky" : ""} ${innerClassName}`}
        tabIndex={-1}
      >
        {children}
      </div>
      <span className={`table-scroll-shadow table-scroll-shadow-l ${edge.left ? "on" : ""}`} aria-hidden="true" />
      <span className={`table-scroll-shadow table-scroll-shadow-r ${edge.right ? "on" : ""}`} aria-hidden="true" />
    </div>
  );
}
