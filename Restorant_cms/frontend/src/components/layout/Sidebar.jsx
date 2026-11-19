import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  LayoutDashboard,
  Users,
  ShoppingCart,
  DollarSign,
  FileSpreadsheet,
  PackagePlus,
  Package,
  Layers,
  Tag,
  Boxes,
  Warehouse,
  ArrowLeftRight,
  SlidersHorizontal,
  Receipt,
  MapPin,
  MessageSquare,
  Settings,
  ChevronDown,
  Sparkles,
  HelpCircle,
  Truck,
  UserCheck,
  Wrench,
  BarChart3,
  Landmark,
  Contact,
  X,
  PlusCircle,
  List,
  Upload,
  RotateCcw,
  CreditCard,
  ArrowDownToLine,
  ArrowUpFromLine,
  History,
  ShieldCheck,
  Award,
  Briefcase,
  Printer,
  Sliders,
  Send,
  FileCode,
  Percent,
  Scale,
  Coins,
  KeyRound,
  Bird,
  Trash2,
  BadgePercent,
  ListChecks,
} from "lucide-react";
import usePermissions from "../../hooks/usePermissions.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { isSuperAdminUser } from "../../utils/roles.js";
import { useAppBranding } from "../../utils/branding.js";

const navigationModules = [
  {
    title: "Dashboard",
    icon: LayoutDashboard,
    path: "/dashboard",
  },
  {
    title: "Users",
    icon: Users,
    permission: "view_users",
    children: [
      { title: "Create User", path: "/users/create", icon: PlusCircle, permission: "users_add" },
      { title: "Users List", path: "/users", icon: List, permission: "users_view" },
      { title: "Roles List", path: "/users/roles", icon: ShieldCheck, permission: "roles_view" },
    ],
  },
  {
    title: "Sales",
    icon: ShoppingCart,
    permission: "view_sales",
    children: [
      { title: "Add Sale", path: "/sales/create", icon: PlusCircle, permission: "sales_add" },
      { title: "Sales List", path: "/sales", icon: List, permission: "sales_view" },
      { title: "New Sales Return", path: "/sales/returns/create", icon: PlusCircle, permission: "sales_return_add" },
      { title: "Sales Returns List", path: "/sales/returns", icon: RotateCcw, permission: "sales_return_view" },
    ],
  },
  {
    title: "Customers & Suppliers",
    icon: UserCheck,
    children: [
      { title: "Add Customer", path: "/customers/create", icon: PlusCircle, permission: "customers_add" },
      { title: "Customers List", path: "/customers", icon: List, permission: "customers_view" },
      // Money entries have their own keys (customer_money_*): any of Add / Withdraw / Transfer opens the page
      { title: "Customer Transfer & Balance", path: "/customers/adjust-transfer", icon: ArrowLeftRight, permission: ["customer_money_add", "customer_money_withdraw", "customer_money_transfer"] },
      { title: "All Customer History", path: "/customers/history", icon: History, permission: "customers_view" },
      { title: "Overall Discounts", path: "/customers/discounts", icon: BadgePercent, permission: "customers_view" },
      { title: "Add Supplier", path: "/suppliers/create", icon: PlusCircle, permission: "suppliers_add" },
      { title: "Suppliers List", path: "/suppliers", icon: List, permission: "suppliers_view" },
      { title: "Supplier Balance, Withdraw & Transfer", path: "/suppliers/adjust-withdraw", icon: ArrowLeftRight, permission: ["supplier_money_add", "supplier_money_withdraw", "supplier_money_transfer"] },
      { title: "All Supplier History", path: "/suppliers/history", icon: History, permission: "suppliers_view" },
      { title: "Import Customers", path: "/customers/import", icon: Upload, permission: "customers_add" },
      { title: "Import Suppliers", path: "/suppliers/import", icon: Upload, permission: "suppliers_add" },
    ],
  },
  {
    title: "Big Chick",
    icon: Bird,
    permission: "big_chick_view",
    children: [
      { title: "Big Chick Entry", path: "/big-chick", icon: PlusCircle, permission: "big_chick_view" },
      { title: "All Big Chick Entries", path: "/big-chick/entries", icon: ListChecks, permission: "big_chick_view" },
      { title: "All Big Chick Sell List", path: "/big-chick/sales", icon: History, permission: "big_chick_view" },
      { title: "Big Chick Buyer List", path: "/big-chick/buyers", icon: List, permission: "big_chick_view" },
    ],
  },
  {
    title: "Advance (অগ্রিম)",
    icon: DollarSign,
    permission: "advances_view",
    children: [
      { title: "Add Advance", path: "/advance/create", icon: PlusCircle, permission: "advances_add" },
      { title: "Advance List", path: "/advance", icon: List, permission: "advances_view" },
    ],
  },
  // "Price Estimate (Quote)" menu hidden (feature switched off; data kept)
  {
    title: "Purchase",
    icon: PackagePlus,
    permission: "purchase_view",
    children: [
      { title: "New Purchase", path: "/purchases/create", icon: PlusCircle, permission: "purchase_add" },
      { title: "Purchase List", path: "/purchases", icon: List, permission: "purchase_view" },
      { title: "New Purchase Return", path: "/purchases/return/create", icon: PlusCircle, permission: "purchase_return_add" },
      { title: "Purchase Return List", path: "/purchases/return", icon: RotateCcw, permission: "purchase_return_view" },
    ],
  },
  {
    title: "Accounts",
    icon: Landmark,
    children: [
      // Cash Box menu: Cash Box permission (accounts_*) - NOT Payment Types (payment_types_*)
      { title: "Add Account", path: "/accounts/add", icon: PlusCircle, permission: "accounts_add" },
      { title: "Accounts List", path: "/accounts", icon: List, permission: "accounts_view" },
      { title: "Money Transfer List", path: "/accounts/money-transfer", icon: ArrowLeftRight, permission: "money_transfers_view" },
      { title: "Deposit List", path: "/accounts/deposits", icon: ArrowDownToLine, permission: "deposits_view" },
      { title: "Withdrawal List", path: "/accounts/withdrawals", icon: ArrowUpFromLine, permission: "accounts_view" },
      { title: "Cash Transactions", path: "/accounts/cash-transactions", icon: History, permission: "accounts_view" },
    ],
  },
  {
    title: "Items",
    icon: Package,
    permission: "items_view",
    children: [
      { title: "New Item", path: "/items/create", icon: PlusCircle, permission: "items_add" },
      { title: "Items List", path: "/items", icon: List, permission: "items_view" },
      { title: "Categories List", path: "/categories", icon: Tag, permission: "categories_view" },
      { title: "Brands List", path: "/brands", icon: Award, permission: "brands_view" },
      { title: "Units List", path: "/settings/units", icon: Scale, permission: "units_view" },
      { title: "Print Labels", path: "/items/labels", icon: Printer, permission: "items_view" },
      { title: "Import Items", path: "/items/import", icon: Upload, permission: "items_add" },
    ],
  },
  // "Services & Visits" menu hidden (feature switched off; data kept)
  {
    title: "Stock",
    icon: Boxes,
    children: [
      { title: "New Stock Adjustment", path: "/stock/adjustment/create", icon: PlusCircle, permission: "stock_adjustment_add" },
      { title: "Stock Adjustment List", path: "/stock/adjustment", icon: Sliders, permission: "stock_adjustment_view" },
      { title: "New Stock Transfer", path: "/stock/transfer/create", icon: PlusCircle, permission: "stock_transfer_add" },
      { title: "Stock Transfer List", path: "/stock/transfer", icon: ArrowLeftRight, permission: "stock_transfer_view" },
    ],
  },
  {
    title: "Expenses",
    icon: Receipt,
    permission: "expenses_view",
    children: [
      { title: "New Expense", path: "/expenses/create", icon: PlusCircle, permission: "expenses_add" },
      { title: "Expense List", path: "/expenses", icon: List, permission: "expenses_view" },
      { title: "New Expense Category", path: "/expenses/categories/create", icon: PlusCircle, permission: "expenses_add" },
      { title: "Expense Category List", path: "/expenses/categories", icon: Tag, permission: "expenses_view" },
    ],
  },
  {
    title: "Messaging / SMS",
    icon: MessageSquare,
    permission: "sms_view",
    children: [
      { title: "Send SMS", path: "/sms/send", icon: Send, permission: "sms_send" },
      { title: "SMS Templates", path: "/sms/templates", icon: FileSpreadsheet, permission: "sms_templates" },
      { title: "SMS API", path: "/sms/api", icon: FileCode, permission: "sms_api" },
    ],
  },
  {
    title: "Reports",
    icon: BarChart3,
    permission: "reports_view",
    children: [
      { title: "Profit & Loss & All Reports", path: "/reports", icon: BarChart3, permission: "reports_view" },
    ],
  },
  {
    // History (ইতিহাস): groups Deleted History / Trash Box + Edit History (same routes & permissions as before)
    title: "History",
    icon: History,
    children: [
      { title: "Deleted History", path: "/trash", icon: Trash2, permission: "trash_view" },
      { title: "Edit History", path: "/edit-history", icon: History, permission: "edit_history_view" },
    ],
  },
  {
    title: "Warehouse",
    icon: Warehouse,
    permission: "warehouse_view",
    children: [
      { title: "Add Warehouse", path: "/warehouses/create", icon: PlusCircle, permission: "warehouse_add" },
      { title: "Warehouse List", path: "/warehouses", icon: List, permission: "warehouse_view" },
    ],
  },
  {
    title: "Settings",
    icon: Settings,
    permission: "settings_view",
    children: [
      // Memo header / logo per company + app branding: Super Admin ONLY (role check, not a permission)
      { title: "Memo & Branding", path: "/settings/branding", icon: SlidersHorizontal, superAdminOnly: true },
      { title: "Tax List", path: "/settings/tax", icon: Percent, permission: "tax_view" },
      { title: "Payment Types List", path: "/settings/payment-types", icon: Coins, permission: "payment_types_view" },
      { title: "Change Password", path: "/settings/password", icon: KeyRound },
    ],
  },
];

export default function Sidebar({ isOpen, setIsOpen }) {
  const location = useLocation();
  const [openMenus, setOpenMenus] = useState({});
  const { hasPermission, isSuperAdmin: isSuperAdminRole } = usePermissions();
  const { t, isBn } = useLanguage();
  const { user: currentUser } = useSelector((state) => state.auth);
  const brand = useAppBranding();

  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only

  const visibleModules = navigationModules
    .map((item) => {
      // Dashboard is always visible to everyone
      if (item.title === "Dashboard") return item;

      // Super Admin-only entries (Deleted History / Trash Box): same role check as the backend route
      if (item.superAdminOnly) return isSuperAdminRole ? item : null;

      if (item.children && item.children.length > 0) {
        // If parent has a module-level permission, check it first
        if (item.permission && !hasPermission(item.permission)) {
          return null;
        }

        // Filter child submenus by their individual permission
        const visibleChildren = item.children
          .filter((child) => {
            // Super Admin does NOT create company warehouses (managed by client admins)
            if (isSuperAdmin && child.path === "/warehouses/create") {
              return false;
            }
            if (child.superAdminOnly) return isSuperAdminRole;
            if (child.permission) {
              // An array = any one of these permissions
              return Array.isArray(child.permission)
                ? child.permission.some((p) => hasPermission(p))
                : hasPermission(child.permission);
            }
            return true;
          })
          .map((child) => {
            // Customize user creation label for Super Admin
            if (isSuperAdmin && child.path === "/users/create") {
              return { ...child, title: isBn ? "নতুন এডমিন তৈরি" : "Create Admin" };
            }
            return child;
          });

        // Group is visible ONLY if it has at least one authorized child submenu
        if (visibleChildren.length > 0) {
          return {
            ...item,
            children: visibleChildren,
          };
        }
        return null;
      }

      return !item.permission || hasPermission(item.permission) ? item : null;
    })
    .filter(Boolean);

  const toggleMenu = (title) => {
    setOpenMenus((prev) => ({
      ...prev,
      [title]: !prev[title],
    }));
  };

  const isModuleActive = (module) => {
    if (module.path && location.pathname === module.path) return true;
    if (module.children) {
      return module.children.some((child) => {
        if (location.pathname === child.path) return true;
        if (child.path !== "/" && location.pathname.startsWith(child.path + "/")) {
          return true;
        }
        return false;
      });
    }
    return false;
  };

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-[#222d32] text-[#b8c7ce] transition-all duration-300 ease-in-out shadow-xl select-none ${isOpen
          ? "w-64 translate-x-0"
          : "-translate-x-full lg:translate-x-0 lg:w-20"
        }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between h-16 px-4 bg-[#1a2226] border-b border-black/30">
        <div
          onClick={() => {
            window.location.href = "/dashboard";
          }}
          className="flex items-center space-x-3 overflow-hidden cursor-pointer"
        >
          <div className="flex items-center justify-center w-10 h-10 rounded bg-[#3c8dbc] text-white font-bold text-lg shadow-sm shrink-0 overflow-hidden">
            {brand.logo ? <img src={brand.logo} alt="" className="w-full h-full object-contain bg-white" /> : "BB"}
          </div>
          {isOpen && (
            <div className="flex flex-col whitespace-nowrap min-w-0">
              <span className="font-bold text-base tracking-wide text-white truncate">
                {brand.appName || "Billing Book"}
              </span>
              <span className="text-xs text-sky-400 font-semibold uppercase tracking-wider truncate">
                {brand.appTagline || (isBn ? "পোল্ট্রি ও মেডিসিন ইআরপি" : "Poultry & Medicine ERP")}
              </span>
            </div>
          )}
        </div>

        {/* Mobile Close Button (< 1024px) */}
        {isOpen && (
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="lg:hidden p-1.5 text-gray-400 hover:text-white rounded hover:bg-white/10 transition"
            title="Close Sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation Links with custom scroll */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2 space-y-1">
        {visibleModules.map((item) => {
          const Icon = item.icon;
          const active = isModuleActive(item);
          const hasChildren = item.children && item.children.length > 0;
          const isExpanded =
            openMenus[item.title] || (active && openMenus[item.title] !== false);

          if (!hasChildren) {
            return (
              <NavLink
                key={item.title}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center px-3 py-2.5 rounded text-sm font-medium transition-colors ${isActive
                    ? "bg-[#1e282c] text-white border-l-4 border-[#3c8dbc] font-semibold"
                    : "text-[#b8c7ce] hover:bg-[#1e282c] hover:text-white"
                  }`
                }
                title={!isOpen ? t(item.title) : undefined}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${isOpen ? "mr-3" : "mx-auto"}`}
                />
                {isOpen && <span>{t(item.title)}</span>}
              </NavLink>
            );
          }

          return (
            <div key={item.title} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleMenu(item.title)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded text-sm font-medium transition-colors ${active
                    ? "bg-[#1e282c] text-white border-l-4 border-[#3c8dbc]"
                    : "text-[#b8c7ce] hover:bg-[#1e282c] hover:text-white"
                  }`}
                title={!isOpen ? t(item.title) : undefined}
              >
                <div className="flex items-center min-w-0">
                  <Icon
                    className={`w-5 h-5 shrink-0 ${isOpen ? "mr-3" : "mx-auto"
                      } ${item.title?.includes("Advance") ? "text-cyan-400" : ""}`}
                  />
                  {isOpen && <span className="truncate">{t(item.title)}</span>}
                </div>
                {isOpen && (
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isExpanded
                        ? "rotate-180 text-white"
                        : "text-[#8aa4af]"
                      }`}
                  />
                )}
              </button>

              {/* Collapsible Submenu */}
              {isOpen && isExpanded && (
                <div className="pl-3.5 pr-2 py-1 space-y-0.5 bg-[#2c3b41]/70 rounded">
                  {item.children.map((sub) => {
                    const SubIcon = sub.icon || List;
                    const isExactMatch = location.pathname === sub.path;
                    const isNestedSubPage =
                      sub.path !== "/" &&
                      location.pathname.startsWith(sub.path + "/") &&
                      !item.children.some((c) => location.pathname === c.path);
                    const shouldHighlight = isExactMatch || isNestedSubPage;

                    return (
                      <NavLink
                        key={sub.path + sub.title}
                        to={sub.path}
                        end
                        className={({ isActive }) => {
                          const activeState = isActive || shouldHighlight;
                          return `flex items-center px-3 py-2 rounded text-sm font-medium transition-colors ${activeState
                              ? "bg-[#1e282c] text-white border-l-[3px] border-[#3c8dbc] font-semibold"
                              : "text-[#8aa4af] hover:text-white hover:bg-black/20"
                            }`;
                        }}
                      >
                        <SubIcon className="w-3.5 h-3.5 mr-2.5 shrink-0 opacity-80" />
                        <span className="truncate">{t(sub.title)}</span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Support Info */}
      {isOpen && (
        <div className="p-3 bg-[#1a2226] border-t border-black/30 flex items-center justify-between text-xs text-gray-400">
          <div className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
            <span>{isBn ? "অনলাইন হিসাব খাতা" : "ERP Online"}</span>
          </div>
          <span className="text-gray-500 font-medium truncate max-w-[120px]">{brand.appName || "Billing Book"}</span>
        </div>
      )}
    </aside>
  );
}
