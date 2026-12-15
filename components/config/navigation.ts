import {
  Boxes,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  Calculator,
  ChartColumn,
  ClipboardList,
  Factory,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  Ship,
  ShoppingCart,
  Store,
  Truck,
  UserRound,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react"

import type { CompanyModule } from "@/lib/modules"

// Single source of truth for departments and their pages.
// Add a department = add an entry to `departments` + create its page files under app/(dashboard)/.
// A page's `permission` is the key checked on the server with requirePermission().

export type DepartmentPage = {
  title: string
  url: string
  icon: LucideIcon
  permission: string
  // Visible when the user holds any one of these (used by the department dashboard page).
  anyOf?: readonly string[]
}

export type Department = {
  name: string
  moduleKey?: CompanyModule
  icon: LucideIcon
  pages: readonly DepartmentPage[]
}

export const dashboardPage = {
  title: "Dashboard",
  url: "/dashboard",
  icon: LayoutDashboard,
}

export const calendarPage = {
  title: "Calendar",
  url: "/calendar",
  icon: CalendarDays,
}

const departmentDefinitions: readonly Department[] = [
  {
    name: "Inventory",
    moduleKey: "inventory",
    icon: Package,
    pages: [
      { title: "Products", url: "/inventory/products", icon: Package, permission: "products.view" },
      { title: "Stock", url: "/inventory/stock", icon: Warehouse, permission: "stock.view" },
    ],
  },
  {
    name: "Sales",
    moduleKey: "sales",
    icon: ShoppingCart,
    pages: [
      { title: "Customers", url: "/sales/customers", icon: UserRound, permission: "customers.view" },
      { title: "Invoices", url: "/sales/invoices", icon: FileText, permission: "invoices.view" },
    ],
  },
  {
    name: "Purchasing",
    moduleKey: "purchasing",
    icon: Store,
    pages: [
      { title: "Suppliers", url: "/purchasing/suppliers", icon: Store, permission: "suppliers.view" },
      { title: "Purchase Orders", url: "/purchasing/purchase-orders", icon: ClipboardList, permission: "purchase_orders.view" },
    ],
  },
  {
    name: "Accounting",
    moduleKey: "accounting",
    icon: Calculator,
    pages: [
      { title: "Payments", url: "/accounting/payments", icon: Wallet, permission: "payments.view" },
      { title: "Expenses", url: "/accounting/expenses", icon: Receipt, permission: "expenses.view" },
      { title: "Reports", url: "/accounting/reports", icon: ChartColumn, permission: "reports.view" },
    ],
  },
  {
    name: "HR",
    moduleKey: "hr",
    icon: Briefcase,
    pages: [
      { title: "Employees", url: "/hr/employees", icon: Users, permission: "employees.view" },
      { title: "Attendance", url: "/hr/attendance", icon: CalendarCheck, permission: "attendance.view" },
      { title: "Leave", url: "/hr/leave", icon: CalendarOff, permission: "leave.view" },
    ],
  },
  {
    name: "Logistics",
    moduleKey: "logistics",
    icon: Truck,
    pages: [
      { title: "Deliveries", url: "/logistics/deliveries", icon: Truck, permission: "deliveries.view" },
      { title: "Shipments", url: "/logistics/shipments", icon: Ship, permission: "shipments.view" },
    ],
  },
  {
    name: "Production",
    moduleKey: "production",
    icon: Factory,
    pages: [
      { title: "Work Orders", url: "/production/work-orders", icon: Factory, permission: "work_orders.view" },
      { title: "Materials", url: "/production/materials", icon: Boxes, permission: "materials.view" },
    ],
  },
  {
    name: "Admin",
    icon: Settings,
    pages: [
      { title: "Users", url: "/admin/users", icon: Users, permission: "users.manage" },
      { title: "Settings", url: "/settings", icon: Settings, permission: "settings.manage" },
    ],
  },
]

// Every department opens on its own dashboard, visible to anyone who can see one of its pages.
const extraDashboardPermissions: Record<string, readonly string[]> = { Admin: ["audit.view"] }

export const departments: readonly Department[] = departmentDefinitions.map((department) => {
  const segment = department.pages[0].url.split("/")[1]
  const anyOf = [
    ...department.pages.map((page) => page.permission),
    ...(extraDashboardPermissions[department.name] ?? []),
  ]
  return {
    ...department,
    pages: [
      {
        title: "Dashboard",
        url: `/${segment}/dashboard`,
        icon: LayoutDashboard,
        permission: anyOf[0],
        anyOf,
      },
      ...department.pages,
    ],
  }
})
