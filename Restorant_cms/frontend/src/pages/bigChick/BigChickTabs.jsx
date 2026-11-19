import { Link } from "react-router-dom";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { PlusCircle, ListChecks, ShoppingBag, Users } from "lucide-react";
import usePermissions from "../../hooks/usePermissions.js";

/**
 * Navigation between the Big Chick sections, so each list is reachable from the others:
 * Entry  ·  All Big Chick Entries  ·  All Big Chick Sell List  ·  Big Chick Buyer List
 */
const TABS = [
  { key: "entry", to: "/big-chick", label: "Big Chick Entry", icon: PlusCircle, perm: "add" },
  { key: "entries", to: "/big-chick/entries", label: "All Big Chick Entries", icon: ListChecks, perm: "view" },
  { key: "sales", to: "/big-chick/sales", label: "All Big Chick Sell List", icon: ShoppingBag, perm: "view" },
  { key: "buyers", to: "/big-chick/buyers", label: "Big Chick Buyer List", icon: Users, perm: "view" },
];

export default function BigChickTabs({ active }) {
  const { can } = usePermissions();
  return (
    <ScrollTabs className="gap-1.5 print:hidden">
      {TABS.filter((t) => can("big_chick", t.perm)).map((t) => {
        const Icon = t.icon;
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            to={t.to}
            aria-current={on ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded border transition ${
              on ? "bg-amber-700 text-white border-amber-700 shadow-sm" : "bg-white text-amber-800 border-amber-300 hover:bg-amber-50"
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {t.label}
          </Link>
        );
      })}
    </ScrollTabs>
  );
}
