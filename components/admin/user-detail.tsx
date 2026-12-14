"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createPasswordResetLink, setUserActive, signOutEverywhere, updateUser } from "@/app/(dashboard)/admin/users/actions"

type Props = {
  user: { id: number; name: string; email: string; active: boolean; roleId: number; departmentId: number | null; roleName: string; departmentName: string | null; created: string; lastSignIn: string }
  roles: { id: number; name: string }[]
  departments: { id: number; name: string }[]
  isSelf: boolean
  locked: boolean
  sessions: { id: number; created: string; expires: string; ip: string | null; userAgent: string | null }[]
}

const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm"

export function UserDetail({ user, roles, departments, isSelf, locked, sessions }: Props) {
  const router = useRouter()
  const [name, setName] = useState(user.name)
  const [roleId, setRoleId] = useState(String(user.roleId))
  const [departmentId, setDepartmentId] = useState(user.departmentId ? String(user.departmentId) : "")
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [link, setLink] = useState("")
  const [pending, startTransition] = useTransition()

  const run = (work: () => Promise<{ error?: string } | void>, success: string) =>
    startTransition(async () => {
      const result = await work()
      if (result && result.error) return setMessage({ text: result.error, error: true })
      setMessage({ text: success })
      router.refresh()
    })

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{user.name}</h1>
        <Badge variant={user.active ? "secondary" : "outline"}>{user.active ? "Active" : "Deactivated"}</Badge>
      </div>
      {locked ? <p className="text-sm text-muted-foreground">This user is an Owner. Only an Owner can change them.</p> : null}
      {message ? <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm"}>{message.text}</p> : null}

      <section className="grid gap-4 rounded-md border p-4 md:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="name">Name</Label><Input id="name" value={name} onChange={(e) => setName(e.target.value)} disabled={locked} /></div>
        <div className="space-y-2"><Label htmlFor="email">Email</Label><Input id="email" value={user.email} disabled readOnly /></div>
        <div className="space-y-2">
          <Label htmlFor="role">Role</Label>
          <select id="role" className={selectClass} value={roleId} onChange={(e) => setRoleId(e.target.value)} disabled={locked || isSelf}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          {isSelf ? <p className="text-xs text-muted-foreground">You cannot change your own role.</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="department">Department</Label>
          <select id="department" className={selectClass} value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} disabled={locked}>
            <option value="">No department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="text-sm text-muted-foreground">Created {user.created}</div>
        <div className="text-sm text-muted-foreground">Last sign-in {user.lastSignIn}</div>
        <div className="md:col-span-2">
          <Button disabled={pending || locked} onClick={() => run(() => updateUser({ id: user.id, name, roleId, departmentId }), "User saved.")}>Save changes</Button>
        </div>
      </section>

      <section className="space-y-3 rounded-md border p-4">
        <h2 className="font-medium">Account actions</h2>
        <div className="flex flex-wrap gap-2">
          {user.active ? (
            <Button variant="outline" disabled={pending || locked || isSelf} onClick={() => confirmThen(`Deactivate ${user.name}? They will be signed out immediately.`, () => run(() => setUserActive({ id: user.id, active: false }), "User deactivated."))}>Deactivate</Button>
          ) : (
            <Button variant="outline" disabled={pending || locked} onClick={() => run(() => setUserActive({ id: user.id, active: true }), "User reactivated.")}>Reactivate</Button>
          )}
          <Button variant="outline" disabled={pending || locked} onClick={() => run(async () => { const r = await signOutEverywhere({ id: user.id }); return r.error ? { error: r.error } : undefined }, "Signed out everywhere.")}>Sign out everywhere</Button>
          <Button variant="outline" disabled={pending || locked || !user.active} onClick={() => startTransition(async () => {
            const result = await createPasswordResetLink({ id: user.id })
            if (result.error !== undefined) return setMessage({ text: result.error, error: true })
            setLink(result.link)
            setMessage({ text: "Reset link created." })
          })}>Create password reset link</Button>
        </div>
        {link ? (
          <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
            <p className="font-medium">Copy this link now. It is valid for 24 hours, works once, and will not be shown again.</p>
            <code className="block break-all">{link}</code>
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(link)}>Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setLink("")}>Hide</Button>
          </div>
        ) : null}
      </section>

      <section className="space-y-2 rounded-md border p-4">
        <h2 className="font-medium">Active sessions ({sessions.length})</h2>
        {sessions.length ? (
          <ul className="divide-y text-sm">
            {sessions.map((s) => (
              <li key={s.id} className="py-2">
                <div>Started {s.created}, expires {s.expires}</div>
                <div className="text-muted-foreground">{s.ip ?? "Unknown IP"} - {s.userAgent ?? "Unknown device"}</div>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No active sessions.</p>}
      </section>
    </div>
  )
}

function confirmThen(message: string, action: () => void) {
  if (window.confirm(message)) action()
}
