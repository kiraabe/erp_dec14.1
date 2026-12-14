import "server-only"
import { headers } from "next/headers"
import type { PoolClient } from "pg"

const redactedKeys = /password|token|hash|secret|setup_?key|authorization|cookie/i

export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        redactedKeys.test(key) ? "[redacted]" : redact(item),
      ])
    )
  }
  return value
}

export type AuditEntry = {
  companyId: number
  userId: string | number | null
  action: string
  entityType: string
  entityId?: string | number | null
  oldValues?: unknown
  newValues?: unknown
}

// Pass the same client that runs the change so the entry commits or rolls back with it.
export async function writeAudit(client: Pick<PoolClient, "query">, entry: AuditEntry) {
  const requestHeaders = await headers()
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? requestHeaders.get("x-real-ip")
  await client.query(
    `INSERT INTO audit_logs (company_id, user_id, action, entity_type, entity_id, old_values, new_values, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      entry.companyId,
      entry.userId == null ? null : Number(entry.userId),
      entry.action,
      entry.entityType,
      entry.entityId == null ? null : String(entry.entityId),
      entry.oldValues === undefined ? null : JSON.stringify(redact(entry.oldValues)),
      entry.newValues === undefined ? null : JSON.stringify(redact(entry.newValues)),
      ip,
      requestHeaders.get("user-agent"),
    ]
  )
}
