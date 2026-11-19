import React from "react";
import { useSelector } from "react-redux";
import { User, Building2, ShieldCheck } from "lucide-react";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function CreatedByCell({ row }) {
  const { user: currentUser } = useSelector((state) => state.auth);

  if (!row) return <span className="text-gray-400 text-xs italic">—</span>;

  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only

  // Resolve Creator
  const creator = row.createdBy;
  let creatorName = "";
  let creatorRole = "";

  if (creator && typeof creator === "object") {
    creatorName = creator.name || creator.username || (creator.email ? creator.email.split("@")[0] : "");
    creatorRole = creator.roleName || (creator.role && typeof creator.role === "object" ? creator.role.roleName : "") || "";
  } else if (typeof creator === "string" && creator.trim()) {
    creatorName = creator.trim();
    if (creatorName.toLowerCase().includes("admin")) {
      creatorRole = "Admin";
    }
  }

  // Fallback if createdBy is empty (e.g. created by company admin or legacy system)
  if (!creatorName) {
    if (row.adminId && typeof row.adminId === "object") {
      creatorName = row.adminId.name || row.adminId.username || "Admin";
      creatorRole = "Admin";
    } else {
      creatorName = "Admin";
      creatorRole = "Admin";
    }
  }

  if (!creatorRole) {
    creatorRole = "Staff";
  }

  // Resolve Company / Admin (for Super Admin mode)
  let companyName = "";
  if (row.adminId && typeof row.adminId === "object") {
    companyName = row.adminId.name || row.adminId.username || row.adminId.email || "";
  }

  const isSelf =
    currentUser &&
    creator &&
    typeof creator === "object" &&
    String(creator._id) === String(currentUser._id);

  const isCreatorAdmin = creatorRole.toLowerCase().trim() === "admin";

  // SUPER ADMIN VIEW: Company + Creator Info
  if (isSuperAdmin) {
    return (
      <div className="flex flex-col text-xs leading-snug">
        {companyName && (
          <span className="font-semibold text-gray-800 flex items-center gap-1 truncate max-w-[170px]" title={companyName}>
            <Building2 className="w-3 h-3 text-blue-600 shrink-0" />
            <span className="truncate">{companyName}</span>
          </span>
        )}
        <span className="text-[11px] text-gray-500 flex items-center gap-1 mt-0.5">
          <User className="w-2.5 h-2.5 text-gray-400 shrink-0" />
          <span className="truncate max-w-[110px]" title={creatorName}>{creatorName}</span>
          <span className="text-[9px] bg-gray-100 text-gray-600 px-1 py-0.2 rounded font-medium border border-gray-200 shrink-0">
            {creatorRole}
          </span>
        </span>
      </div>
    );
  }

  // CREATED BY ADMIN (Self or Company Owner)
  if (isCreatorAdmin) {
    return (
      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
        <ShieldCheck className="w-3 h-3 text-blue-600 shrink-0" />
        <span className="truncate max-w-[120px]" title={creatorName}>
          {isSelf ? `${creatorName} (Self)` : creatorName}
        </span>
        <span className="text-[9px] uppercase tracking-wider bg-blue-600 text-white px-1 py-0.2 rounded font-bold">
          Admin
        </span>
      </div>
    );
  }

  // CREATED BY STAFF USER (e.g. Store Manager, Cashier, Operator)
  return (
    <div className="flex flex-col text-xs leading-snug">
      <span className="font-semibold text-gray-800 flex items-center gap-1">
        <User className="w-3 h-3 text-emerald-600 shrink-0" />
        <span className="truncate max-w-[130px]" title={creatorName}>{creatorName}</span>
      </span>
      <span className="text-[10px] mt-0.5">
        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.2 rounded font-semibold inline-block">
          {creatorRole}
        </span>
      </span>
    </div>
  );
}
