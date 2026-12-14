"use server"

import { createHash, randomBytes } from "node:crypto"
import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import type { PoolClient } from "pg"
import { z } from "zod"

import { pool } from "@/lib/db"
import { requirePermission } from "@/lib/dal"
import { writeAudit } from "@/lib/audit"
import { hasPermission } from "@/lib/permissions"

type Actor = Awaited<ReturnType<typeof requirePermission>>
type Result<T = object> = ({ error: string } & Partial<Record<keyof T, never>>) | ({ error?: undefined } & T)

const idSchema = z.coerce.number().int().positive()
const optionalId = z.union([idSchema, z.literal(""), z.null()]).optional().transform((v) => (v ? Number(v) : null))
const nameSchema = z.string().trim().min(1, "Enter a name.").max(100, "Names can be at most 100 characters.")

type TargetRow = {
  id: number
  name: string
  is_active: boolean
  role_id: number
  department_id: number | null
  role_name: string
  role_permissions: string[]
}

class Refusal extends Error {}
const refuse = (message: string): never => {
  throw new Refusal(message)
}

async function actorGuard() {
  return requirePermission("users.manage")
}

function canGrant(actor: Actor, rolePermissions: readonly string[]) {
  if (actor.permissions.includes("*")) return true
  return rolePermissions.every((key) => key !== "*" && hasPermission(actor.permissions, key))
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<Result<{ value: T }>> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const value = await work(client)
    await client.query("COMMIT")
    return { value }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {})
    if (error instanceof Refusal) return { error: error.message }
    throw error
  } finally {
    client.release()
  }
}

async function lockTargets(client: PoolClient, actor: Actor, ids: number[]) {
  const result = await client.query<TargetRow>(
    `SELECT u.id, u.name, u.is_active, u.role_id, u.department_id, r.name AS role_name, r.permissions AS role_permissions
     FROM "user" u JOIN roles r ON r.id = u.role_id AND r.company_id = u.company_id
     WHERE u.id = ANY($1::int[]) AND u.company_id = $2
     ORDER BY u.id FOR UPDATE OF u`,
    [ids, actor.companyId]
  )
  if (result.rowCount !== ids.length) refuse("One or more users were not found.")
  return result.rows
}

// Rule 6: the last active Owner can never be demoted or deactivated.
async function assertOwnerRemains(client: PoolClient, actor: Actor, leaving: TargetRow[]) {
  const leavingOwners = leaving.filter((t) => t.is_active && t.role_permissions.includes("*")).map((t) => t.id)
  if (!leavingOwners.length) return
  const remaining = await client.query(
    `SELECT 1 FROM "user" u JOIN roles r ON r.id = u.role_id AND r.company_id = u.company_id
     WHERE u.company_id = $1 AND u.is_active AND '*' = ANY(r.permissions) AND u.id <> ALL($2::int[]) LIMIT 1`,
    [actor.companyId, leavingOwners]
  )
  if (!remaining.rowCount) refuse("The last active Owner cannot be demoted or deactivated.")
}

function assertNotProtected(actor: Actor, target: TargetRow) {
  if (target.role_permissions.includes("*") && actor.roleName !== "Owner") {
    refuse(`Only an Owner can change ${target.name}, who is an Owner.`)
  }
}

async function checkDepartment(client: PoolClient, actor: Actor, departmentId: number | null) {
  if (!departmentId) return
  const found = await client.query("SELECT 1 FROM departments WHERE id = $1 AND company_id = $2", [departmentId, actor.companyId])
  if (!found.rowCount) refuse("Choose a department from your company.")
}

function done() {
  revalidatePath("/admin/users")
  revalidatePath("/dashboard")
}

export async function updateUser(input: unknown): Promise<Result> {
  const actor = await actorGuard()
  const parsed = z.object({ id: idSchema, name: nameSchema, roleId: idSchema, departmentId: optionalId }).safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." }
  const { id, name, roleId, departmentId } = parsed.data

  const outcome = await inTransaction(async (client) => {
    const [target] = await lockTargets(client, actor, [id])
    assertNotProtected(actor, target)
    const roleResult = await client.query<{ id: number; name: string; permissions: string[] }>(
      "SELECT id, name, permissions FROM roles WHERE id = $1 AND company_id = $2",
      [roleId, actor.companyId]
    )
    const role = roleResult.rows[0] ?? refuse("Choose a role from your company.")
    const roleChanged = role.id !== target.role_id
    if (roleChanged) {
      if (String(id) === actor.userId) refuse("You cannot change your own role.")
      if (role.permissions.includes("*") && actor.roleName !== "Owner") refuse("Only an Owner can assign the Owner role.")
      if (!canGrant(actor, role.permissions)) refuse("You cannot assign a role with permissions you do not have.")
      await assertOwnerRemains(client, actor, [target])
    }
    await checkDepartment(client, actor, departmentId)
    await client.query('UPDATE "user" SET name = $1, role_id = $2, department_id = $3, "updatedAt" = now() WHERE id = $4 AND company_id = $5', [
      name, roleId, departmentId, id, actor.companyId,
    ])
    await writeAudit(client, {
      companyId: actor.companyId, userId: actor.userId, action: "user.update", entityType: "user", entityId: id,
      oldValues: { name: target.name, role_id: target.role_id, role: target.role_name, department_id: target.department_id },
      newValues: { name, role_id: roleId, role: role.name, department_id: departmentId },
    })
  })
  if (outcome.error) return { error: outcome.error }
  done()
  revalidatePath(`/admin/users/${id}`)
  return {}
}

export async function setUserActive(input: unknown): Promise<Result> {
  const actor = await actorGuard()
  const parsed = z.object({ id: idSchema, active: z.boolean() }).safeParse(input)
  if (!parsed.success) return { error: "Invalid request." }
  const { id, active } = parsed.data
  const outcome = await inTransaction(async (client) => {
    const [target] = await lockTargets(client, actor, [id])
    assertNotProtected(actor, target)
    if (!active) {
      if (String(id) === actor.userId) refuse("You cannot deactivate yourself.")
      await assertOwnerRemains(client, actor, [target])
    }
    if (target.is_active === active) refuse(active ? "This user is already active." : "This user is already deactivated.")
    await client.query('UPDATE "user" SET is_active = $1, "updatedAt" = now() WHERE id = $2 AND company_id = $3', [active, id, actor.companyId])
    let removed = 0
    if (!active) removed = (await client.query('DELETE FROM session WHERE "userId" = $1', [id])).rowCount ?? 0
    await writeAudit(client, {
      companyId: actor.companyId, userId: actor.userId, action: active ? "user.reactivate" : "user.deactivate",
      entityType: "user", entityId: id, oldValues: { is_active: target.is_active }, newValues: { is_active: active, sessions_removed: removed },
    })
  })
  if (outcome.error) return { error: outcome.error }
  done()
  revalidatePath(`/admin/users/${id}`)
  return {}
}

export async function signOutEverywhere(input: unknown): Promise<Result<{ removed: number }>> {
  const actor = await actorGuard()
  const parsed = z.object({ id: idSchema }).safeParse(input)
  if (!parsed.success) return { error: "Invalid request." }
  const { id } = parsed.data
  const outcome = await inTransaction(async (client) => {
    const [target] = await lockTargets(client, actor, [id])
    assertNotProtected(actor, target)
    const removed = (await client.query('DELETE FROM session WHERE "userId" = $1', [id])).rowCount ?? 0
    await writeAudit(client, {
      companyId: actor.companyId, userId: actor.userId, action: "session.remove_all", entityType: "user", entityId: id, newValues: { sessions_removed: removed },
    })
    return removed
  })
  if (outcome.error) return { error: outcome.error }
  revalidatePath(`/admin/users/${id}`)
  return { removed: outcome.value as number }
}

export async function createPasswordResetLink(input: unknown): Promise<Result<{ link: string }>> {
  const actor = await actorGuard()
  const parsed = z.object({ id: idSchema }).safeParse(input)
  if (!parsed.success) return { error: "Invalid request." }
  const { id } = parsed.data
  const requestHeaders = await headers()
  const origin = process.env.BETTER_AUTH_URL || requestHeaders.get("origin")
  if (!origin) return { error: "Could not create the link." }

  const token = randomBytes(32).toString("hex")
  const tokenHash = createHash("sha256").update(token).digest("hex")
  const outcome = await inTransaction(async (client) => {
    const [target] = await lockTargets(client, actor, [id])
    assertNotProtected(actor, target)
    if (!target.is_active) refuse("Reactivate this user before creating a reset link.")
    // Only one live link per user: older unused links stop working.
    await client.query("UPDATE password_reset_links SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [id])
    await client.query(
      `INSERT INTO password_reset_links (company_id, user_id, token_hash, expires_at, created_by)
       VALUES ($1, $2, $3, now() + interval '24 hours', $4)`,
      [actor.companyId, id, tokenHash, Number(actor.userId)]
    )
    await writeAudit(client, {
      companyId: actor.companyId, userId: actor.userId, action: "user.password_reset_link_created", entityType: "user", entityId: id,
    })
  })
  if (outcome.error) return { error: outcome.error }
  return { link: new URL(`/reset-password/${token}`, origin).toString() }
}

const bulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("deactivate"), ids: z.array(idSchema).min(1).max(200) }),
  z.object({ action: z.literal("change_department"), ids: z.array(idSchema).min(1).max(200), departmentId: optionalId }),
])

type BulkPlan = { affected: { id: number; name: string }[]; blocked: { id: number; name: string; reason: string }[] }

async function planBulk(client: PoolClient, actor: Actor, input: z.infer<typeof bulkSchema>): Promise<{ plan: BulkPlan; targets: TargetRow[] }> {
  const ids = [...new Set(input.ids)]
  const targets = await lockTargets(client, actor, ids)
  if (input.action === "change_department") await checkDepartment(client, actor, input.departmentId)
  const plan: BulkPlan = { affected: [], blocked: [] }
  const toDeactivate: TargetRow[] = []
  for (const target of targets) {
    let reason: string | null = null
    if (target.role_permissions.includes("*") && actor.roleName !== "Owner") reason = "Only an Owner can change an Owner."
    else if (input.action === "deactivate") {
      if (String(target.id) === actor.userId) reason = "You cannot deactivate yourself."
      else if (!target.is_active) reason = "Already deactivated."
      else toDeactivate.push(target)
    } else if (target.department_id === input.departmentId) reason = "Already in this department."
    if (reason) plan.blocked.push({ id: target.id, name: target.name, reason })
    else plan.affected.push({ id: target.id, name: target.name })
  }
  if (toDeactivate.length) {
    try {
      await assertOwnerRemains(client, actor, toDeactivate)
    } catch (error) {
      if (!(error instanceof Refusal)) throw error
      for (const target of toDeactivate.filter((t) => t.role_permissions.includes("*"))) {
        plan.affected = plan.affected.filter((a) => a.id !== target.id)
        plan.blocked.push({ id: target.id, name: target.name, reason: error.message })
      }
    }
  }
  return { plan, targets }
}

// Step 1 of rule 9: read-only preview with the affected count. Nothing is changed.
export async function previewBulkAction(input: unknown): Promise<Result<{ plan: BulkPlan }>> {
  const actor = await actorGuard()
  const parsed = bulkSchema.safeParse(input)
  if (!parsed.success) return { error: "Select at least one user and a valid action." }
  const client = await pool.connect()
  try {
    await client.query("BEGIN READ ONLY")
    const { plan } = await planBulk(client, actor, parsed.data)
    await client.query("ROLLBACK")
    return { plan }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {})
    if (error instanceof Refusal) return { error: error.message }
    throw error
  } finally {
    client.release()
  }
}

// Step 2: after confirmation, everything runs in one transaction and is refused as a whole if anything is blocked.
export async function runBulkAction(input: unknown): Promise<Result<{ count: number }>> {
  const actor = await actorGuard()
  const parsed = bulkSchema.and(z.object({ confirmed: z.literal(true) })).safeParse(input)
  if (!parsed.success) return { error: "Confirm the action to continue." }
  const data = parsed.data
  const outcome = await inTransaction(async (client) => {
    const { plan, targets } = await planBulk(client, actor, data)
    if (plan.blocked.length) refuse(`${plan.blocked.length} selected user(s) cannot be changed. Review the preview and try again.`)
    const ids = plan.affected.map((a) => a.id)
    if (data.action === "deactivate") {
      await client.query('UPDATE "user" SET is_active = false, "updatedAt" = now() WHERE id = ANY($1::int[]) AND company_id = $2', [ids, actor.companyId])
      await client.query('DELETE FROM session WHERE "userId" = ANY($1::int[])', [ids])
    } else {
      await client.query('UPDATE "user" SET department_id = $1, "updatedAt" = now() WHERE id = ANY($2::int[]) AND company_id = $3', [data.departmentId, ids, actor.companyId])
    }
    for (const target of targets.filter((t) => ids.includes(t.id))) {
      await writeAudit(client, {
        companyId: actor.companyId, userId: actor.userId,
        action: data.action === "deactivate" ? "user.deactivate" : "user.update",
        entityType: "user", entityId: target.id,
        oldValues: data.action === "deactivate" ? { is_active: true } : { department_id: target.department_id },
        newValues: data.action === "deactivate" ? { is_active: false, bulk: true } : { department_id: data.departmentId, bulk: true },
      })
    }
    return ids.length
  })
  if (outcome.error) return { error: outcome.error }
  done()
  return { count: outcome.value as number }
}
