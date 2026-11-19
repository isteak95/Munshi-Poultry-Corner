import React from "react";
import { useLocation, Link } from "react-router-dom";
import { FolderGit2, ArrowLeft, Sparkles } from "lucide-react";

export default function ModulePlaceholder({ title, description, step = "Upcoming Step" }) {
  const location = useLocation();

  return (
    <div className="bg-white rounded-xl border border-gray-200/80 p-8 shadow-sm flex flex-col items-center justify-center text-center max-w-2xl mx-auto my-12">
      <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4 shadow-sm border border-emerald-100">
        <FolderGit2 className="w-8 h-8" />
      </div>

      <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-3 border border-indigo-100">
        <Sparkles className="w-3.5 h-3.5" />
        <span>Billing Book Module ({step})</span>
      </span>

      <h1 className="text-2xl font-bold text-gray-800 tracking-tight mb-2">
        {title || "Module View"}
      </h1>

      <p className="text-sm text-gray-500 max-w-md mb-4">
        {description ||
          "This module has been registered in the navigation system and is ready for full backend CRUD and UI form binding in the upcoming step."}
      </p>

      <div className="bg-gray-50 px-4 py-2 rounded-lg border border-gray-200 text-xs font-mono text-gray-600 mb-6">
        Route: {location.pathname}
      </div>

      <Link
        to="/dashboard"
        className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-[#4b49ac] hover:bg-[#3f3d99] text-white text-sm font-medium transition shadow-sm"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Executive Dashboard</span>
      </Link>
    </div>
  );
}
