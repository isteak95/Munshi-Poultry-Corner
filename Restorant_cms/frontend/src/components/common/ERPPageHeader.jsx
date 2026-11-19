import React from "react";
import { Link } from "react-router-dom";
import { Home, ChevronRight } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext.jsx";

export default function ERPPageHeader({ title, subtitle, breadcrumbs = [] }) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 mb-4 border-b border-gray-200">
      <div>
        <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-baseline gap-2">
          {t(title)}
          {subtitle && (
            <span className="text-xs font-normal text-gray-500">
              {t(subtitle)}
            </span>
          )}
        </h1>
      </div>

      <nav className="flex items-center space-x-1.5 text-xs text-gray-500">
        <Link
          to="/dashboard"
          className="flex items-center hover:text-emerald-600 transition"
        >
          <Home className="w-3.5 h-3.5 mr-1" />
          <span>{t("Home")}</span>
        </Link>
        {breadcrumbs.map((crumb, idx) => (
          <React.Fragment key={idx}>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            {crumb.path ? (
              <Link to={crumb.path} className="hover:text-emerald-600 transition">
                {t(crumb.label)}
              </Link>
            ) : (
              <span className="text-gray-700 font-medium">{t(crumb.label)}</span>
            )}
          </React.Fragment>
        ))}
      </nav>
    </div>
  );
}
