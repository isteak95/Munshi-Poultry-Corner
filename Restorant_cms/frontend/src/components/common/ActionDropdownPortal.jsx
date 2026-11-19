import React, { useState, useRef, useLayoutEffect, useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext.jsx";

/**
 * ActionDropdownPortal
 * Renders table row action dropdowns directly into document.body via React Portal.
 * Solves table container overflow-x-auto and card overflow-hidden clipping permanently.
 * Calculates exact coordinates synchronously so it opens instantly in-place without jumping.
 */
export default function ActionDropdownPortal({
  isOpen,
  onToggle,
  onClose,
  triggerLabel,
  icon = <ChevronDown className="w-3.5 h-3.5" />,
  buttonClassName = "inline-flex items-center space-x-1.5 px-3 py-1 bg-[#3c8dbc] hover:bg-[#367fa9] text-white rounded text-xs sm:text-sm font-medium shadow-xs transition select-none cursor-pointer",
  menuClassName = "w-52",
  children,
}) {
  const { t } = useLanguage();
  const displayLabel = triggerLabel ? t(triggerLabel) : t("Action");
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [coords, setCoords] = useState(null);

  const calculatePosition = () => {
    if (!triggerRef.current) return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Use actual measured height if available, otherwise sensible default of 160px
    const menuHeight = menuRef.current?.offsetHeight || 160;

    // Flip up only if space below is truly insufficient and there is more room above
    const openUp = spaceBelow < menuHeight && spaceAbove > spaceBelow;

    // Align right edge of menu with right edge of trigger button
    const right = Math.max(8, window.innerWidth - rect.right);
    const maxHeight = Math.max(140, Math.min(openUp ? spaceAbove - 12 : spaceBelow - 12, 380));

    return {
      top: Math.round(rect.bottom + 2),
      bottom: Math.round(window.innerHeight - rect.top + 2),
      right: Math.round(right),
      openUp,
      maxHeight: Math.round(maxHeight),
    };
  };

  const handleClick = (e) => {
    e.stopPropagation();
    if (!isOpen) {
      const initialPos = calculatePosition();
      if (initialPos) setCoords(initialPos);
    }
    if (onToggle) onToggle();
  };

  // Keep coordinates updated synchronously before paint
  useLayoutEffect(() => {
    if (isOpen) {
      const pos = calculatePosition();
      if (pos) setCoords(pos);
    } else {
      setCoords(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScroll = (e) => {
      // Allow scrolling inside the dropdown itself without closing
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (onClose) onClose();
    };

    const handleResize = () => {
      if (onClose) onClose();
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape" && onClose) {
        onClose();
      }
    };

    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <div className="inline-block text-left relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleClick}
        className={buttonClassName}
      >
        <span>{displayLabel}</span>
        {icon}
      </button>

      {isOpen && coords &&
        createPortal(
          <>
            {/* Transparent backdrop to catch outside clicks */}
            <div
              className="fixed inset-0 z-[9998] bg-transparent cursor-default"
              onClick={onClose}
            />

            {/* Instant, smart in-place dropdown menu mounted into document.body */}
            <div
              ref={menuRef}
              style={{
                position: "fixed",
                top: coords.openUp ? undefined : `${coords.top}px`,
                bottom: coords.openUp ? `${coords.bottom}px` : undefined,
                right: `${coords.right}px`,
                maxHeight: `${coords.maxHeight}px`,
                zIndex: 99999,
              }}
              className={`bg-white rounded-md shadow-2xl border border-[#d2d6de] border-t-[3px] border-t-[#3c8dbc] py-1 text-left text-sm divide-y divide-gray-100 overflow-y-auto select-none ${menuClassName}`}
            >
              {typeof children === "function" ? children(onClose) : children}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
