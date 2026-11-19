import React, { useState } from "react";
import { User, Pill, Package, Bird, ShieldAlert, Sparkles } from "lucide-react";

export default function ItemThumbnail({
  src = "",
  alt = "Thumbnail",
  type = "poultry",
  size = "md",
  rounded = "rounded-lg",
  className = "",
}) {
  const [hasError, setHasError] = useState(false);

  const sizeClasses = {
    xs: "w-6 h-6 text-xs",
    sm: "w-8 h-8 text-xs",
    md: "w-10 h-10 text-sm",
    lg: "w-12 h-12 text-base",
    xl: "w-16 h-16 text-xl",
  };

  const selectedSize = sizeClasses[size] || sizeClasses.md;

  const renderFallbackIcon = () => {
    switch (type?.toLowerCase()) {
      case "poultry":
        return (
          <div
            className={`w-full h-full ${rounded} bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center font-bold shadow-xs select-none`}
            title={alt}
          >
            <span className="text-sm">🐔</span>
          </div>
        );
      case "medicine":
        return (
          <div
            className={`w-full h-full ${rounded} bg-cyan-50 border border-cyan-200 text-cyan-600 flex items-center justify-center font-bold shadow-xs select-none`}
            title={alt}
          >
            <span className="text-sm">💊</span>
          </div>
        );
      case "user":
      case "profile":
        return (
          <div
            className={`w-full h-full ${rounded} bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shadow-xs select-none`}
            title={alt}
          >
            <User className="w-1/2 h-1/2" />
          </div>
        );
      default:
        return (
          <div
            className={`w-full h-full ${rounded} bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shadow-xs select-none`}
            title={alt}
          >
            <Package className="w-1/2 h-1/2 text-slate-400" />
          </div>
        );
    }
  };

  if (!src || !src.trim() || hasError) {
    return (
      <div className={`shrink-0 ${selectedSize} ${className}`}>
        {renderFallbackIcon()}
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-white border border-gray-200 shadow-xs ${selectedSize} ${rounded} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        onError={() => setHasError(true)}
        className="w-full h-full object-cover"
        loading="lazy"
      />
    </div>
  );
}

