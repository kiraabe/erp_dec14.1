import {
  Briefcase,
  Calculator,
  Factory,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react"

import { departments as navigation } from "@/components/config/navigation"
import { hasPermission } from "@/lib/permissions"
import { companyModules, type CompanyModule } from "@/lib/modules"

// Registry of dashboard departments and widgets. Adding a department or widget means adding entries here
// (plus a loader in lib/dashboard.ts once its source tables exist). `available` stays false until then:
// no query runs and the dashboard shows "Coming soon" instead of numbers.

export type WidgetType = "kpi" | "trend" | "bar" | "funnel" | "list" | "table"
export type ValueFormat = "number" | "currency" | "percent" | "days"

export type Widget = {
  id: string
  title: string
  type: WidgetType
  formula: string
  sources: readonly string[]
  permission: string
  href: string | null
  available: boolean
  format?: ValueFormat
  lowerIsBetter?: boolean
}

export type AttentionItem = {
  id: string
  label: string
  formula: string
  sources: readonly string[]
  permission: string
  href: string | null
  available: boolean
}

export type DashboardDepartment = {
  key: string
  name: string
  icon: LucideIcon
  moduleKey: CompanyModule | null
  href: string
  widgets: readonly Widget[]
  attention: readonly AttentionItem[]
}

export type KpiData = {
  value: number
  previous: number | null
  series: { date: string; value: number }[]
}

export type TrendData = {
  total: number
  previousTotal: number | null
  series: { date: string; value: number; previous?: number }[]
}

export type BreakdownData = {
  groups: {
    title: string
    items: { label: string; value: number; previous?: number | null; href: string | null }[]
  }[]
}

export type TableData = {
  columns: { key: string; label: string }[]
  rows: { id: string; cells: Record<string, string>; href: string | null }[]
}

export type WidgetData = KpiData | TrendData | BreakdownData | TableData

export type ChecklistStep = { label: string; done: boolean; href: string }

function widget(
  department: string,
  id: string,
  title: string,
  type: WidgetType,
  permission: string,
  sources: readonly string[],
  formula: string,
  href: string | null,
  options: { available?: boolean; format?: ValueFormat; lowerIsBetter?: boolean } = {}
): Widget {
  return {
    id: `${department}.${id}`,
    title,
    type,
    formula,
    sources,
    permission,
    href,
    available: options.available ?? false,
    format: options.format,
    lowerIsBetter: options.lowerIsBetter,
  }
}

function attention(
  department: string,
  id: string,
  label: string,
  permission: string,
  sources: readonly string[],
  formula: string,
  href: string | null,
  available = false
): AttentionItem {
  return { id: `${department}.${id}`, label, permission, sources, formula, href, available }
}

function nav(name: string) {
  const entry = navigation.find((department) => department.name === name)
  if (!entry) throw new Error(`Unknown department: ${name}`)
  return entry
}

function department(
  key: string,
  name: string,
  icon: LucideIcon,
  widgets: readonly Widget[],
  attentionItems: readonly AttentionItem[]
): DashboardDepartment {
  return {
    key,
    name,
    icon,
    moduleKey: companyModules.find((module) => module.name === name)?.key ?? null,
    href: nav(name).pages[0].url,
    widgets,
    attention: attentionItems,
  }
}

const sales = "sales"
const inventory = "inventory"
const purchasing = "purchasing"
const accounting = "accounting"
const hr = "hr"
const logistics = "logistics"
const production = "production"
const admin = "admin"

export const dashboardDepartments: readonly DashboardDepartment[] = [
  department(sales, "Sales", ShoppingCart, [
    widget(sales, "trend", "Sales trend", "trend", "invoices.view", ["invoices"], "Sum of invoice totals per day, issued in the date range.", "/sales/invoices", { format: "currency" }),
    widget(sales, "open_invoices", "Open invoices", "kpi", "invoices.view", ["invoices"], "Count of invoices that are issued and not fully paid.", "/sales/invoices?status=open"),
    widget(sales, "overdue_invoices", "Overdue invoices", "kpi", "invoices.view", ["invoices"], "Count of open invoices whose due date is before today.", "/sales/invoices?status=overdue", { lowerIsBetter: true }),
    widget(sales, "collected", "Collected", "kpi", "invoices.view", ["invoices", "payments"], "Sum of payments received in the date range.", "/accounting/payments", { format: "currency" }),
    widget(sales, "average_invoice", "Average invoice", "kpi", "invoices.view", ["invoices"], "Sum of invoice totals divided by the number of invoices issued in the range.", "/sales/invoices", { format: "currency" }),
    widget(sales, "top_customers", "Top customers", "bar", "customers.view", ["invoices", "customers"], "Customers ranked by invoice totals in the range.", "/sales/customers", { format: "currency" }),
    widget(sales, "top_products", "Top products", "bar", "products.view", ["invoice_items", "products"], "Products ranked by invoiced amount in the range.", "/inventory/products", { format: "currency" }),
    widget(sales, "invoice_flow", "Invoice flow", "funnel", "invoices.view", ["invoices"], "Invoices in the range by status: draft, sent, paid.", "/sales/invoices"),
  ], [
    attention(sales, "overdue_invoices", "Overdue invoices", "invoices.view", ["invoices"], "Open invoices past their due date.", "/sales/invoices?status=overdue"),
  ]),
  department(inventory, "Inventory", Package, [
    widget(inventory, "stock_value", "Stock value", "kpi", "stock.view", ["stock_levels", "products"], "Sum of quantity on hand times unit cost.", "/inventory/stock", { format: "currency" }),
    widget(inventory, "low_stock_count", "Low-stock items", "kpi", "stock.view", ["stock_levels", "products"], "Count of products with quantity on hand at or below the reorder level.", "/inventory/stock?filter=low", { lowerIsBetter: true }),
    widget(inventory, "movements_total", "Stock movements", "kpi", "stock.view", ["stock_movements"], "Count of stock movements recorded in the range.", "/inventory/stock"),
    widget(inventory, "movements", "Stock movements per day", "trend", "stock.view", ["stock_movements"], "Units moved in and out per day.", "/inventory/stock"),
    widget(inventory, "low_stock", "Low stock", "table", "stock.view", ["stock_levels", "products"], "Products at or below the reorder level.", "/inventory/stock?filter=low"),
    widget(inventory, "fastest_movers", "Fastest movers", "bar", "products.view", ["stock_movements", "products"], "Products ranked by units moved out in the range.", "/inventory/products"),
  ], [
    attention(inventory, "low_stock", "Low-stock items", "stock.view", ["stock_levels", "products"], "Products at or below the reorder level.", "/inventory/stock?filter=low"),
  ]),
  department(purchasing, "Purchasing", Store, [
    widget(purchasing, "open_orders", "Open purchase orders", "kpi", "purchase_orders.view", ["purchase_orders"], "Count of purchase orders that are approved and not fully received.", "/purchasing/purchase-orders?status=open"),
    widget(purchasing, "spend", "Spend", "kpi", "purchase_orders.view", ["purchase_orders"], "Sum of purchase order totals raised in the range.", "/purchasing/purchase-orders", { format: "currency" }),
    widget(purchasing, "late_orders", "Late orders", "kpi", "purchase_orders.view", ["purchase_orders"], "Count of open purchase orders past their expected date.", "/purchasing/purchase-orders?status=late", { lowerIsBetter: true }),
    widget(purchasing, "pending_approvals", "Pending approvals", "kpi", "purchase_orders.view", ["purchase_orders"], "Count of purchase orders waiting for approval.", "/purchasing/purchase-orders?status=pending", { lowerIsBetter: true }),
    widget(purchasing, "spend_trend", "Spend trend", "trend", "purchase_orders.view", ["purchase_orders"], "Sum of purchase order totals per day.", "/purchasing/purchase-orders", { format: "currency" }),
    widget(purchasing, "top_suppliers", "Top suppliers", "bar", "suppliers.view", ["purchase_orders", "suppliers"], "Suppliers ranked by purchase order totals in the range.", "/purchasing/suppliers", { format: "currency" }),
  ], [
    attention(purchasing, "pending_approvals", "Purchase orders awaiting approval", "purchase_orders.view", ["purchase_orders"], "Purchase orders waiting for approval.", "/purchasing/purchase-orders?status=pending"),
    attention(purchasing, "late_orders", "Late purchase orders", "purchase_orders.view", ["purchase_orders"], "Open purchase orders past their expected date.", "/purchasing/purchase-orders?status=late"),
  ]),
  department(accounting, "Accounting", Calculator, [
    widget(accounting, "receivables", "Receivables", "kpi", "payments.view", ["invoices", "payments"], "Sum of invoice totals minus payments received, for open invoices.", "/sales/invoices?status=open", { format: "currency" }),
    widget(accounting, "payables", "Payables", "kpi", "payments.view", ["purchase_orders", "payments"], "Sum of supplier bills minus payments made.", "/accounting/payments", { format: "currency" }),
    widget(accounting, "cash_in", "Cash in", "kpi", "payments.view", ["payments"], "Sum of payments received in the range.", "/accounting/payments?direction=in", { format: "currency" }),
    widget(accounting, "cash_out", "Cash out", "kpi", "payments.view", ["payments", "expenses"], "Sum of payments made and expenses paid in the range.", "/accounting/payments?direction=out", { format: "currency" }),
    widget(accounting, "cash_flow", "Cash in and out", "trend", "payments.view", ["payments"], "Cash in minus cash out per day.", "/accounting/payments", { format: "currency" }),
    widget(accounting, "aging", "Receivables aging", "bar", "payments.view", ["invoices"], "Open invoice balances grouped by days overdue: current, 1-30, 31-60, 61+.", "/sales/invoices?status=overdue", { format: "currency" }),
    widget(accounting, "expenses_by_category", "Expenses by category", "bar", "expenses.view", ["expenses"], "Sum of expenses in the range grouped by category.", "/accounting/expenses", { format: "currency" }),
  ], []),
  department(hr, "HR", Briefcase, [
    widget(hr, "headcount", "Headcount", "kpi", "employees.view", ["employees"], "Count of active employees.", "/hr/employees"),
    widget(hr, "present_today", "Present today", "kpi", "attendance.view", ["attendance"], "Count of employees with a check-in today.", "/hr/attendance"),
    widget(hr, "on_leave", "On leave", "kpi", "leave.view", ["leave_requests"], "Count of employees with approved leave covering today.", "/hr/leave?status=approved"),
    widget(hr, "pending_leave", "Pending leave", "kpi", "leave.view", ["leave_requests"], "Count of leave requests waiting for a decision.", "/hr/leave?status=pending", { lowerIsBetter: true }),
    widget(hr, "attendance_trend", "Attendance per day", "trend", "attendance.view", ["attendance"], "Count of employees checked in per day.", "/hr/attendance"),
    widget(hr, "headcount_by_department", "Headcount by department", "bar", "employees.view", ["employees", "departments"], "Active employees grouped by department.", "/hr/employees"),
  ], [
    attention(hr, "pending_leave", "Leave requests waiting for a decision", "leave.view", ["leave_requests"], "Leave requests waiting for a decision.", "/hr/leave?status=pending"),
  ]),
  department(logistics, "Logistics", Truck, [
    widget(logistics, "in_transit", "In transit", "kpi", "shipments.view", ["shipments"], "Count of shipments that have left and not yet arrived.", "/logistics/shipments?status=in_transit"),
    widget(logistics, "delayed", "Delayed", "kpi", "shipments.view", ["shipments"], "Count of in-transit shipments past their expected arrival.", "/logistics/shipments?status=delayed", { lowerIsBetter: true }),
    widget(logistics, "on_time_rate", "On-time rate", "kpi", "deliveries.view", ["deliveries"], "Deliveries completed on or before the promised date divided by deliveries completed, in the range.", "/logistics/deliveries", { format: "percent" }),
    widget(logistics, "average_delivery_time", "Average delivery time", "kpi", "deliveries.view", ["deliveries"], "Average days from dispatch to delivery for deliveries completed in the range.", "/logistics/deliveries", { format: "days", lowerIsBetter: true }),
    widget(logistics, "deliveries_trend", "Deliveries per day", "trend", "deliveries.view", ["deliveries"], "Count of deliveries completed per day.", "/logistics/deliveries"),
  ], [
    attention(logistics, "delayed", "Delayed shipments", "shipments.view", ["shipments"], "In-transit shipments past their expected arrival.", "/logistics/shipments?status=delayed"),
  ]),
  department(production, "Production", Factory, [
    widget(production, "open_work_orders", "Open work orders", "kpi", "work_orders.view", ["work_orders"], "Count of work orders that are released and not completed.", `${nav("Production").pages[1].url}?status=open`),
    widget(production, "late_orders", "Late orders", "kpi", "work_orders.view", ["work_orders"], "Count of open work orders past their due date.", `${nav("Production").pages[1].url}?status=late`, { lowerIsBetter: true }),
    widget(production, "output", "Output per day", "trend", "work_orders.view", ["work_orders"], "Units completed per day in the range.", nav("Production").pages[1].url),
    widget(production, "shortages", "Material shortages", "table", "materials.view", ["materials", "work_order_materials"], "Materials where quantity on hand is below the quantity open work orders need.", nav("Production").pages[2].url),
  ], [
    attention(production, "late_orders", "Late work orders", "work_orders.view", ["work_orders"], "Open work orders past their due date.", `${nav("Production").pages[1].url}?status=late`),
    attention(production, "shortages", "Material shortages", "materials.view", ["materials", "work_order_materials"], "Materials short for open work orders.", nav("Production").pages[2].url),
  ]),
  department(admin, "Admin", Settings, [
    widget(admin, "new_users", "New users", "kpi", "users.manage", ["user"], "Count of users created in the date range.", "/admin/users?sort=created&dir=desc", { available: true }),
    widget(admin, "invitations_sent", "Invitations sent", "kpi", "users.manage", ["invitations"], "Count of invitations created in the date range.", null, { available: true }),
    widget(admin, "sign_ins", "Sign-ins", "kpi", "users.manage", ["session", "user"], "Count of sessions started in the date range that still exist (expired sessions are removed).", null, { available: true }),
    widget(admin, "audit_events", "Audit events", "kpi", "audit.view", ["audit_logs"], "Count of audit log entries written in the date range.", null, { available: true }),
    widget(admin, "activity", "Audit activity per day", "trend", "audit.view", ["audit_logs"], "Count of audit log entries per day.", null, { available: true }),
    widget(admin, "users_by_role_department", "Users by role and department", "bar", "users.manage", ["user", "roles", "departments"], "Active users grouped by role and by department. A snapshot of today, not filtered by the date range.", "/admin/users?status=active", { available: true }),
    widget(admin, "invitations_by_status", "Invitations by status", "bar", "users.manage", ["invitations"], "Invitations created in the range: accepted, expired (not accepted and past expiry) or pending.", null, { available: true }),
    widget(admin, "latest_sign_ins", "Latest sign-ins", "table", "users.manage", ["session", "user"], "The 10 most recently started sessions. Not filtered by the date range.", null, { available: true }),
    widget(admin, "latest_audit", "Latest audit entries", "table", "audit.view", ["audit_logs", "user"], "The 10 most recent audit log entries. Not filtered by the date range.", null, { available: true }),
  ], [
    attention(admin, "expired_invitations", "Expired invitations", "users.manage", ["invitations"], "Invitations that were not accepted before they expired.", "/admin/users", true),
  ]),
]

export function getDashboardDepartment(key: string) {
  const found = dashboardDepartments.find((entry) => entry.key === key)
  if (!found) throw new Error(`Unknown dashboard department: ${key}`)
  return found
}

export function departmentByModule(moduleKey: CompanyModule) {
  return dashboardDepartments.find((entry) => entry.moduleKey === moduleKey)
}

export function visibleWidgets(entry: DashboardDepartment, permissions: readonly string[]) {
  return entry.widgets.filter((item) => hasPermission(permissions, item.permission))
}

export function accessibleDepartments(user: {
  permissions: readonly string[]
  enabledModules: readonly CompanyModule[]
}) {
  return dashboardDepartments.filter(
    (entry) =>
      (!entry.moduleKey || user.enabledModules.includes(entry.moduleKey)) &&
      visibleWidgets(entry, user.permissions).length > 0
  )
}

export function formatValue(value: number, format: ValueFormat = "number") {
  switch (format) {
    case "currency":
      return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value)
    case "percent":
      return `${value.toFixed(1)}%`
    case "days":
      return `${value.toFixed(1)} d`
    default:
      return new Intl.NumberFormat("en-US").format(value)
  }
}
