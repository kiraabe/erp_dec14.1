import Link from "next/link"
import { notFound } from "next/navigation"

import { requirePermission } from "@/lib/dal"
import { getUserDetail, getUserFormOptions } from "@/lib/admin-users"
import { UserDetail } from "@/components/admin/user-detail"

type PageProps = { params: Promise<{ id: string }> }

export default async function UserDetailPage({ params }: PageProps) {
  const actor = await requirePermission("users.manage")
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const [detail, options] = await Promise.all([getUserDetail(actor.companyId, id), getUserFormOptions(actor.companyId)])
  if (!detail) notFound()
  const { user, sessions } = detail
  const targetIsOwner = options.roles.find((r) => r.id === user.role_id)?.permissions.includes("*") ?? false
  const iso = (v: Date | string | null) => (v ? new Date(v).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "Never")

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Link href="/admin/users" className="text-sm text-muted-foreground hover:underline">Back to users</Link>
      <UserDetail
        user={{ id: user.id, name: user.name, email: user.email, active: user.is_active, roleId: user.role_id, departmentId: user.department_id, roleName: user.role_name, departmentName: user.department_name, created: iso(user.created_at), lastSignIn: iso(user.last_sign_in) }}
        roles={options.roles.map((r) => ({ id: r.id, name: r.name }))}
        departments={options.departments}
        isSelf={String(user.id) === actor.userId}
        locked={targetIsOwner && actor.roleName !== "Owner"}
        sessions={sessions.map((s) => ({ id: s.id, created: iso(s.created_at), expires: iso(s.expires_at), ip: s.ip, userAgent: s.user_agent }))}
      />
    </div>
  )
}
