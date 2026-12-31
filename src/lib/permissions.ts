import type { AppRole } from "@/hooks/useUserRole";

/**
 * SINGLE SOURCE OF TRUTH for route/role access.
 *
 * Must stay in sync with backend RLS policies. When RLS on a table changes,
 * update the corresponding route entry here. Consumed by:
 *  - <RoleGuard> in App.tsx (route protection)
 *  - Sidebar (visibility filter)
 *  - validateAccessMatrix() at startup (guards drift)
 */

export const ALL_ROLES = ["admin", "manager", "user"] as const;
export const MGR: readonly AppRole[] = ["admin", "manager"];
export const ADMIN_ONLY: readonly AppRole[] = ["admin"];
export const EVERYONE: readonly AppRole[] = ALL_ROLES;

/** Path pattern → allowed roles. Patterns use `:param` segments like react-router. */
export const routePermissions: Record<string, readonly AppRole[]> = {
  "/": EVERYONE,
  "/assistant": EVERYONE,
  "/assistant/:threadId": EVERYONE,
  "/assets": EVERYONE,
  "/assets/:id": EVERYONE,
  "/purchase-requisitions": EVERYONE,
  "/requisitions": EVERYONE,
  "/pr-templates": MGR,
  "/tickets": EVERYONE,
  "/notifications": EVERYONE,
  "/help-articles": EVERYONE,

  "/vendors": MGR,
  "/vendors/:id": MGR,
  "/vendor-onboarding": EVERYONE,
  "/vendor-portal": EVERYONE,
  "/purchase-orders": MGR,
  "/purchase-orders/:id": MGR,
  "/invoices": MGR,
  "/invoices/:id": MGR,
  "/employee-assets": MGR,
  "/warehouses": MGR,
  "/stock-ops": MGR,
  "/inventory": MGR,
  "/inventory-history": MGR,

  "/grn": MGR,
  "/prn": MGR,
  "/licenses": MGR,
  "/amc": MGR,
  "/warranties": MGR,

  "/contracts": MGR,
  "/shipments": MGR,
  "/budgets": MGR,
  "/maintenance": MGR,
  "/payments": MGR,
  "/credit-debit-notes": MGR,
  "/write-off": MGR,
  "/rfq": MGR,
  "/reports": MGR,
  "/reports/warranty": MGR,
  "/procurement-dashboard": MGR,
  "/enterprise-procurement": MGR,

  "/user-management": ADMIN_ONLY,
  "/settings": ADMIN_ONLY,
  "/approval-policies": ADMIN_ONLY,
  "/approval-delegations": EVERYONE,
  "/deleted": ADMIN_ONLY,
  "/audit-logs": ADMIN_ONLY,
};

export function allowedRolesFor(path: string): readonly AppRole[] | undefined {
  return routePermissions[path];
}

export function isAllowed(role: AppRole | null, path: string): boolean {
  const allow = routePermissions[path];
  if (!allow || allow.length === 0) return true;
  if (!role) return false;
  return allow.includes(role);
}

/**
 * Startup validator. Compares:
 *   - App.tsx registered routes (passed in)
 *   - Sidebar menu paths (passed in)
 *   - routePermissions matrix
 * Logs a warning for any drift so RLS/UI stays coherent.
 */
export function validateAccessMatrix(input: {
  appRoutes: readonly string[];
  sidebarPaths: readonly { path: string; roles?: readonly AppRole[] }[];
}) {
  const issues: string[] = [];
  const matrixPaths = new Set(Object.keys(routePermissions));

  for (const p of input.appRoutes) {
    if (!matrixPaths.has(p)) {
      issues.push(`Route "${p}" registered in App has no entry in routePermissions.`);
    }
  }
  for (const item of input.sidebarPaths) {
    const matrix = routePermissions[item.path];
    if (!matrix) {
      issues.push(`Sidebar item "${item.path}" has no entry in routePermissions.`);
      continue;
    }
    const declared = (item.roles ?? EVERYONE).slice().sort().join(",");
    const expected = matrix.slice().sort().join(",");
    if (declared !== expected) {
      issues.push(
        `Sidebar "${item.path}" roles [${declared}] do not match matrix [${expected}].`,
      );
    }
  }

  if (issues.length) {
    // eslint-disable-next-line no-console
    console.warn(
      "[permissions] Access-matrix validation found drift:\n - " + issues.join("\n - "),
    );
  } else {
    // eslint-disable-next-line no-console
    console.info("[permissions] Access matrix validated (%d routes).", input.appRoutes.length);
  }
  return issues;
}
