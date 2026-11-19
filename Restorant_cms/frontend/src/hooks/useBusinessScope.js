import { useMemo } from "react";
import { useSelector } from "react-redux";
import { isSuperAdminUser } from "../utils/roles.js";

const lower = (v) => String(v || "").toLowerCase().trim();
const ALL_TYPES = ["poultry", "medicine", "both"];


/**
 * The business the signed-in user may work in (mirrors backend resolveEffectiveBusiness):
 *   "all"  - Super Admin (every option)
 *   "both" - Admin assigned Both (and their Managers)
 *   "poultry" / "medicine" - single-business Admin; Managers inherit their Admin's business
 * `effectiveBusiness` comes from /auth/me and login; the user's own assignment is the fallback.
 */
export const getUserBusinessScope = (user) => {
  if (!user) return "both";
  if (isSuperAdminUser(user)) return "all";
  const effective = lower(user.effectiveBusiness);
  if (ALL_TYPES.includes(effective)) return effective;
  const own = lower(user.assignedBusiness || user.businessType);
  return own === "poultry" || own === "medicine" ? own : "both";
};

/** Business types the user may pick in any "Business" dropdown (filters and forms). */
export const allowedBusinessTypes = (scope) =>
  scope === "poultry" || scope === "medicine" ? [scope] : ALL_TYPES;

/**
 * One hook for every business-type dropdown:
 *   options(list)    keeps only the allowed entries of an option list ({ value } objects or strings)
 *   isAllowed(v)     whether a value may be shown / saved
 *   clamp(v)         v when allowed, else the user's own business (for defaults and old records)
 *   filterOptions    the option list for table filters (ERPDataTable `filters`)
 */
export default function useBusinessScope() {
  const user = useSelector((state) => state.auth?.user);

  return useMemo(() => {
    const scope = getUserBusinessScope(user);
    const allowed = allowedBusinessTypes(scope);
    const isAllowed = (v) => allowed.includes(lower(v));
    const clamp = (v) => (isAllowed(v) ? lower(v) : allowed.length === 1 ? allowed[0] : "both");
    const options = (list = []) =>
      list.filter((o) => isAllowed(typeof o === "string" ? o : o?.value));
    return {
      scope,
      allowed,
      isLocked: allowed.length === 1,
      isSuperAdmin: scope === "all",
      isAllowed,
      clamp,
      options,
    };
  }, [user]);
}
