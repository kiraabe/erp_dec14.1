import "server-only"
import { format } from "date-fns"

import { requirePermission } from "@/lib/dal"
import { pool } from "@/lib/db"
import type { DashboardRange } from "@/lib/dashboard-range"
import type {
  BreakdownData,
  ChecklistStep,
  KpiData,
  TableData,
  TrendData,
  WidgetData,
} from "@/lib/kpis"

// One loader per widget. Each checks its permission on the server and filters every query by company_id ($1).

type Daily = { date: string; value: number }

const dailySources = {
  users: { from: `FROM "user" t WHERE t.company_id = $1`, ts: `t."createdAt"` },
  invitations: { from: `FROM invitations t WHERE t.company_id = $1`, ts: "t.created_at" },
  sessions: {
    from: `FROM session t JOIN "user" u ON u.id = t."userId" WHERE u.company_id = $1`,
    ts: `t."createdAt"`,
  },
  audit: { from: "FROM audit_logs t WHERE t.company_id = $1", ts: "t.created_at" },
} as const

async function dailyCounts(
  companyId: number,
  source: keyof typeof dailySources,
  range: DashboardRange
) {
  const { from, ts } = dailySources[source]
  const start = range.compare ? range.prevFrom : range.from
  const result = await pool.query<{ day: string; n: number }>(
    `WITH days AS (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day)
     SELECT days.day::text AS day, COALESCE(c.n, 0)::int AS n
     FROM days
     LEFT JOIN (
       SELECT (${ts} AT TIME ZONE 'UTC')::date AS day, COUNT(*) AS n
       ${from}
         AND (${ts} AT TIME ZONE 'UTC') >= $2::date
         AND (${ts} AT TIME ZONE 'UTC') < $3::date + 1
       GROUP BY 1
     ) c ON c.day = days.day
     ORDER BY days.day`,
    [companyId, start, range.to]
  )
  const current: Daily[] = result.rows
    .filter((row) => row.day >= range.from)
    .map((row) => ({ date: row.day, value: row.n }))
  const previous: Daily[] = range.compare
    ? result.rows.filter((row) => row.day <= range.prevTo).map((row) => ({ date: row.day, value: row.n }))
    : []
  return { current, previous }
}

const sum = (rows: Daily[]) => rows.reduce((total, row) => total + row.value, 0)

function kpi(counts: { current: Daily[]; previous: Daily[] }, range: DashboardRange): KpiData {
  return {
    value: sum(counts.current),
    previous: range.compare ? sum(counts.previous) : null,
    series: counts.current,
  }
}

async function adminNewUsers(range: DashboardRange) {
  const user = await requirePermission("users.manage")
  return kpi(await dailyCounts(user.companyId, "users", range), range)
}

async function adminInvitationsSent(range: DashboardRange) {
  const user = await requirePermission("users.manage")
  return kpi(await dailyCounts(user.companyId, "invitations", range), range)
}

async function adminSignIns(range: DashboardRange) {
  const user = await requirePermission("users.manage")
  return kpi(await dailyCounts(user.companyId, "sessions", range), range)
}

async function adminAuditEvents(range: DashboardRange) {
  const user = await requirePermission("audit.view")
  return kpi(await dailyCounts(user.companyId, "audit", range), range)
}

async function adminActivity(range: DashboardRange): Promise<TrendData> {
  const user = await requirePermission("audit.view")
  const { current, previous } = await dailyCounts(user.companyId, "audit", range)
  return {
    total: sum(current),
    previousTotal: range.compare ? sum(previous) : null,
    series: current.map((row, index) => ({
      date: row.date,
      value: row.value,
      previous: range.compare ? previous[index]?.value : undefined,
    })),
  }
}

async function adminUsersByRoleDepartment(): Promise<BreakdownData> {
  const user = await requirePermission("users.manage")
  const roles = await pool.query<{ id: number; name: string; n: number }>(
    `SELECT r.id, r.name, COUNT(u.id)::int AS n
     FROM roles r
     LEFT JOIN "user" u ON u.role_id = r.id AND u.company_id = r.company_id AND u.is_active
     WHERE r.company_id = $1
     GROUP BY r.id, r.name
     ORDER BY n DESC, r.name`,
    [user.companyId]
  )
  const departments = await pool.query<{ id: number | null; name: string; n: number }>(
    `SELECT d.id, COALESCE(d.name, 'No department') AS name, COUNT(u.id)::int AS n
     FROM "user" u
     LEFT JOIN departments d ON d.id = u.department_id AND d.company_id = u.company_id
     WHERE u.company_id = $1 AND u.is_active
     GROUP BY d.id, d.name
     ORDER BY n DESC, name`,
    [user.companyId]
  )
  return {
    groups: [
      {
        title: "By role",
        items: roles.rows.map((row) => ({
          label: row.name,
          value: row.n,
          href: `/admin/users?status=active&role=${row.id}`,
        })),
      },
      {
        title: "By department",
        items: departments.rows.map((row) => ({
          label: row.name,
          value: row.n,
          href: row.id ? `/admin/users?status=active&department=${row.id}` : "/admin/users?status=active",
        })),
      },
    ],
  }
}

async function adminInvitationsByStatus(range: DashboardRange): Promise<BreakdownData> {
  const user = await requirePermission("users.manage")
  const result = await pool.query<{ status: string; current: number; previous: number }>(
    `SELECT CASE WHEN accepted_at IS NOT NULL THEN 'accepted'
                 WHEN expires_at <= now() THEN 'expired'
                 ELSE 'pending' END AS status,
            COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $2::date AND $3::date)::int AS current,
            COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $4::date AND $5::date)::int AS previous
     FROM invitations
     WHERE company_id = $1
     GROUP BY 1`,
    [user.companyId, range.from, range.to, range.prevFrom, range.prevTo]
  )
  const byStatus = new Map(result.rows.map((row) => [row.status, row]))
  return {
    groups: [
      {
        title: "In date range",
        items: (["pending", "accepted", "expired"] as const).map((status) => ({
          label: status[0].toUpperCase() + status.slice(1),
          value: byStatus.get(status)?.current ?? 0,
          previous: range.compare ? (byStatus.get(status)?.previous ?? 0) : null,
          href: null,
        })),
      },
    ],
  }
}

async function adminLatestSignIns(): Promise<TableData> {
  const user = await requirePermission("users.manage")
  const result = await pool.query<{
    id: string
    user_id: number
    name: string
    email: string
    created_at: Date
    ip: string | null
  }>(
    `SELECT s.id::text AS id, u.id AS user_id, u.name, u.email, s."createdAt" AS created_at, s."ipAddress" AS ip
     FROM session s
     JOIN "user" u ON u.id = s."userId"
     WHERE u.company_id = $1
     ORDER BY s."createdAt" DESC
     LIMIT 10`,
    [user.companyId]
  )
  return {
    columns: [
      { key: "user", label: "User" },
      { key: "when", label: "Signed in" },
      { key: "ip", label: "IP" },
    ],
    rows: result.rows.map((row) => ({
      id: row.id,
      href: `/admin/users/${row.user_id}`,
      cells: {
        user: `${row.name} (${row.email})`,
        when: format(row.created_at, "MMM d, HH:mm"),
        ip: row.ip ?? "-",
      },
    })),
  }
}

async function adminLatestAudit(): Promise<TableData> {
  const user = await requirePermission("audit.view")
  const result = await pool.query<{
    id: string
    action: string
    entity_type: string
    entity_id: string | null
    created_at: Date
    user_name: string | null
  }>(
    `SELECT a.id::text AS id, a.action, a.entity_type, a.entity_id, a.created_at, u.name AS user_name
     FROM audit_logs a
     LEFT JOIN "user" u ON u.id = a.user_id AND u.company_id = a.company_id
     WHERE a.company_id = $1
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 10`,
    [user.companyId]
  )
  return {
    columns: [
      { key: "action", label: "Action" },
      { key: "entity", label: "Entity" },
      { key: "by", label: "By" },
      { key: "when", label: "When" },
    ],
    rows: result.rows.map((row) => ({
      id: row.id,
      href: null,
      cells: {
        action: row.action,
        entity: row.entity_id ? `${row.entity_type} #${row.entity_id}` : row.entity_type,
        by: row.user_name ?? "System",
        when: format(row.created_at, "MMM d, HH:mm"),
      },
    })),
  }
}

export const widgetLoaders: Record<string, (range: DashboardRange) => Promise<WidgetData>> = {
  "admin.new_users": adminNewUsers,
  "admin.invitations_sent": adminInvitationsSent,
  "admin.sign_ins": adminSignIns,
  "admin.audit_events": adminAuditEvents,
  "admin.activity": adminActivity,
  "admin.users_by_role_department": adminUsersByRoleDepartment,
  "admin.invitations_by_status": adminInvitationsByStatus,
  "admin.latest_sign_ins": adminLatestSignIns,
  "admin.latest_audit": adminLatestAudit,
}

async function adminExpiredInvitations() {
  const user = await requirePermission("users.manage")
  const result = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM invitations
     WHERE company_id = $1 AND accepted_at IS NULL AND expires_at <= now()`,
    [user.companyId]
  )
  return result.rows[0].n
}

export const attentionLoaders: Record<string, () => Promise<number>> = {
  "admin.expired_invitations": adminExpiredInvitations,
}

export async function getGettingStarted(): Promise<ChecklistStep[]> {
  const user = await requirePermission("users.manage")
  const result = await pool.query<{ users: number; invitations: number; departments: number }>(
    `SELECT (SELECT COUNT(*) FROM "user" WHERE company_id = $1)::int AS users,
            (SELECT COUNT(*) FROM invitations WHERE company_id = $1)::int AS invitations,
            (SELECT COUNT(*) FROM departments WHERE company_id = $1)::int AS departments`,
    [user.companyId]
  )
  const counts = result.rows[0]
  return [
    { label: "Set up your departments", done: counts.departments > 0, href: "/admin/users" },
    { label: "Invite your first teammate", done: counts.invitations > 0, href: "/admin/users" },
    { label: "Have a teammate join", done: counts.users > 1, href: "/admin/users" },
  ]
}
