import "server-only"
import { z } from "zod"

import { pool } from "@/lib/db"

export const PAGE_SIZE = 20
export const sortColumns = {
  name: "u.name",
  email: "u.email",
  role: "r.name",
  department: "d.name",
  status: "u.is_active",
  created: 'u."createdAt"',
} as const

export const listParamsSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  role: z.coerce.number().int().positive().optional().catch(undefined),
  department: z.coerce.number().int().positive().optional().catch(undefined),
  status: z.enum(["active", "inactive"]).optional().catch(undefined),
  sort: z.enum(Object.keys(sortColumns) as [keyof typeof sortColumns]).catch("name"),
  dir: z.enum(["asc", "desc"]).catch("asc"),
  page: z.coerce.number().int().min(1).catch(1),
})
export type ListParams = z.infer<typeof listParamsSchema>

export async function listUsers(companyId: number, params: ListParams) {
  const where = ["u.company_id = $1"]
  const values: unknown[] = [companyId]
  if (params.q) {
    values.push(`%${params.q.replace(/[\\%_]/g, "\\$&")}%`)
    where.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`)
  }
  if (params.role) {
    values.push(params.role)
    where.push(`u.role_id = $${values.length}`)
  }
  if (params.department) {
    values.push(params.department)
    where.push(`u.department_id = $${values.length}`)
  }
  if (params.status) where.push(params.status === "active" ? "u.is_active" : "NOT u.is_active")
  const clause = where.join(" AND ")
  const from = `FROM "user" u
    JOIN roles r ON r.id = u.role_id AND r.company_id = u.company_id
    LEFT JOIN departments d ON d.id = u.department_id AND d.company_id = u.company_id`
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total ${from} WHERE ${clause}`, values)
  const rows = await pool.query(
    `SELECT u.id, u.name, u.email, u.is_active, u."createdAt" AS created_at,
            u.role_id, u.department_id, r.name AS role_name, d.name AS department_name
     ${from} WHERE ${clause}
     ORDER BY ${sortColumns[params.sort]} ${params.dir === "desc" ? "DESC" : "ASC"}, u.id
     LIMIT ${PAGE_SIZE} OFFSET ${(params.page - 1) * PAGE_SIZE}`,
    values
  )
  return { rows: rows.rows, total: count.rows[0].total }
}

export async function getUserDetail(companyId: number, id: number) {
  const user = await pool.query(
    `SELECT u.id, u.name, u.email, u.is_active, u."createdAt" AS created_at,
            u.role_id, u.department_id, r.name AS role_name, d.name AS department_name,
            (SELECT MAX(s."createdAt") FROM session s WHERE s."userId" = u.id) AS last_sign_in
     FROM "user" u
     JOIN roles r ON r.id = u.role_id AND r.company_id = u.company_id
     LEFT JOIN departments d ON d.id = u.department_id AND d.company_id = u.company_id
     WHERE u.id = $1 AND u.company_id = $2`,
    [id, companyId]
  )
  if (!user.rowCount) return null
  const sessions = await pool.query(
    `SELECT s.id, s."createdAt" AS created_at, s."expiresAt" AS expires_at, s."ipAddress" AS ip, s."userAgent" AS user_agent
     FROM session s JOIN "user" u ON u.id = s."userId"
     WHERE s."userId" = $1 AND u.company_id = $2 AND s."expiresAt" > now()
     ORDER BY s."createdAt" DESC`,
    [id, companyId]
  )
  return { user: user.rows[0], sessions: sessions.rows }
}

export async function getUserFormOptions(companyId: number) {
  const [roles, departments] = await Promise.all([
    pool.query<{ id: number; name: string; permissions: string[] }>(
      "SELECT id, name, permissions FROM roles WHERE company_id = $1 ORDER BY name",
      [companyId]
    ),
    pool.query<{ id: number; name: string }>("SELECT id, name FROM departments WHERE company_id = $1 ORDER BY name", [companyId]),
  ])
  return { roles: roles.rows, departments: departments.rows }
}
