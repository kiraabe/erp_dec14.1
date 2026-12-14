import { hasPermission } from "@/lib/permissions"

export type RoleDefinition = {
  name: string
  permissions: string[]
}

// Used by /auth/setup/ for new companies. Existing companies get the new roles from db/migrations/0005_department_roles.sql.
export const roleDefinitions: readonly RoleDefinition[] = [
  { name: "Owner", permissions: ["*"] },
  { name: "Administrator", permissions: ["users.manage", "roles.manage", "settings.manage", "audit.view"] },
  {
    name: "Accountant",
    permissions: [
      "invoices.view", "invoices.manage",
      "payments.view", "payments.manage",
      "expenses.view", "expenses.manage",
      "reports.view",
    ],
  },
  {
    name: "Procurement",
    permissions: [
      "suppliers.view", "suppliers.manage",
      "purchase_orders.view", "purchase_orders.manage",
      "products.view",
    ],
  },
  {
    name: "HR",
    permissions: [
      "employees.view", "employees.manage",
      "attendance.view", "attendance.manage",
      "leave.view", "leave.manage",
    ],
  },
  {
    name: "Manager",
    permissions: ["reports.view", "purchase_orders.view", "purchase_orders.approve"],
  },
  { name: "Employee", permissions: [] },
  {
    name: "Inventory",
    permissions: ["products.view", "products.manage", "stock.view", "stock.manage"],
  },
  {
    name: "Sales",
    permissions: [
      "customers.view", "customers.manage",
      "invoices.view", "invoices.manage",
      "products.view",
    ],
  },
  {
    name: "Viewer",
    permissions: ["products.view", "stock.view", "customers.view", "invoices.view"],
  },
]

// Only a user with the wildcard may assign a role that carries the wildcard (Owner).
export function canAssignRole(
  actorPermissions: readonly string[],
  targetPermissions: readonly string[]
) {
  if (!hasPermission(actorPermissions, "users.manage")) {
    return false
  }
  if (targetPermissions.includes("*")) {
    return actorPermissions.includes("*")
  }
  return true
}
