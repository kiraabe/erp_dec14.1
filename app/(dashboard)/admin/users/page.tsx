import Link from "next/link"

import { requirePermission } from "@/lib/dal"
import { PAGE_SIZE, getUserFormOptions, listParamsSchema, listUsers } from "@/lib/admin-users"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { UsersTable } from "@/components/admin/users-table"

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm"

export default async function UsersPage({ searchParams }: PageProps) {
  const actor = await requirePermission("users.manage")
  const raw = await searchParams
  const flat = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  const params = listParamsSchema.parse(flat)
  const [{ rows, total }, options] = await Promise.all([listUsers(actor.companyId, params), getUserFormOptions(actor.companyId)])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const link = (page: number) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...params, page })) if (value !== undefined && value !== "" && !(key === "page" && value === 1)) query.set(key, String(value))
    return `/admin/users?${query}`
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-sm text-muted-foreground">{total} user{total === 1 ? "" : "s"} in {actor.companyName}</p>
      </div>
      <form className="flex flex-wrap items-center gap-2" method="get">
        <Input name="q" defaultValue={params.q} placeholder="Search name or email" className="w-64" />
        <select name="role" defaultValue={params.role ?? ""} className={selectClass} aria-label="Role">
          <option value="">All roles</option>
          {options.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select name="department" defaultValue={params.department ?? ""} className={selectClass} aria-label="Department">
          <option value="">All departments</option>
          {options.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select name="status" defaultValue={params.status ?? ""} className={selectClass} aria-label="Status">
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </select>
        <select name="sort" defaultValue={params.sort} className={selectClass} aria-label="Sort by">
          <option value="name">Sort: name</option>
          <option value="email">Sort: email</option>
          <option value="role">Sort: role</option>
          <option value="department">Sort: department</option>
          <option value="status">Sort: status</option>
          <option value="created">Sort: created</option>
        </select>
        <select name="dir" defaultValue={params.dir} className={selectClass} aria-label="Direction">
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
        <Button type="submit">Apply</Button>
        <Button variant="ghost" nativeButton={false} render={<Link href="/admin/users" />}>Reset</Button>
      </form>
      <UsersTable
        rows={rows.map((r) => ({ id: r.id, name: r.name, email: r.email, role: r.role_name, department: r.department_name, active: r.is_active, created: new Date(r.created_at).toISOString().slice(0, 10) }))}
        departments={options.departments}
        currentUserId={actor.userId}
      />
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Page {params.page} of {pages}</span>
        <div className="flex gap-2">
          {params.page > 1 ? <Button variant="outline" nativeButton={false} render={<Link href={link(params.page - 1)} />}>Previous</Button> : null}
          {params.page < pages ? <Button variant="outline" nativeButton={false} render={<Link href={link(params.page + 1)} />}>Next</Button> : null}
        </div>
      </div>
    </div>
  )
}
