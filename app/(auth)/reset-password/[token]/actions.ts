"use server"

import { createHash } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import { z } from "zod"

import { pool } from "@/lib/db"
import { writeAudit } from "@/lib/audit"
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy"

export async function resetPasswordWithLink(token: string, password: string): Promise<{ error?: string }> {
  const parsed = z
    .object({
      token: z.string().regex(/^[a-f0-9]{64}$/),
      password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`).max(128, "Use at most 128 characters."),
    })
    .safeParse({ token, password })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "This link is not valid." }
  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex")
  const passwordHash = await hashPassword(parsed.data.password)

  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const link = await client.query<{ id: number; user_id: number; company_id: number }>(
      `SELECT l.id, l.user_id, l.company_id FROM password_reset_links l
       JOIN "user" u ON u.id = l.user_id AND u.company_id = l.company_id AND u.is_active
       WHERE l.token_hash = $1 AND l.used_at IS NULL AND l.expires_at > now() FOR UPDATE OF l`,
      [tokenHash]
    )
    const row = link.rows[0]
    if (!row) {
      await client.query("ROLLBACK")
      return { error: "This link is invalid, expired, or already used." }
    }
    const updated = await client.query(`UPDATE account SET password = $1, "updatedAt" = now() WHERE "userId" = $2 AND "providerId" = 'credential'`, [passwordHash, row.user_id])
    if (!updated.rowCount) {
      await client.query("ROLLBACK")
      return { error: "This account cannot sign in with a password." }
    }
    await client.query("UPDATE password_reset_links SET used_at = now() WHERE id = $1", [row.id])
    const removed = (await client.query('DELETE FROM session WHERE "userId" = $1', [row.user_id])).rowCount ?? 0
    await writeAudit(client, {
      companyId: row.company_id, userId: row.user_id, action: "user.password_reset", entityType: "user", entityId: row.user_id,
      newValues: { sessions_removed: removed },
    })
    await client.query("COMMIT")
    return {}
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
