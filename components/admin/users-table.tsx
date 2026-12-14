"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { previewBulkAction, runBulkAction } from "@/app/(dashboard)/admin/users/actions"

type Row = { id: number; name: string; email: string; role: string; department: string | null; active: boolean; created: string }
type Plan = { affected: { id: number; name: string }[]; blocked: { id: number; name: string; reason: string }[] }
type Bulk = { action: "deactivate" } | { action: "change_department"; departmentId: number | null }

export function UsersTable({ rows, departments, currentUserId }: { rows: Row[]; departments: { id: number; name: string }[]; currentUserId: string }) {
  const router = useRouter()
  const [selected, setSelected] = useState<number[]>([])
  const [targetDepartment, setTargetDepartment] = useState("")
  const [review, setReview] = useState<{ bulk: Bulk; plan: Plan } | null>(null)
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const payload = (bulk: Bulk) => ({ ...bulk, ids: selected })

  const preview = (bulk: Bulk) =>
    startTransition(async () => {
      setMessage("")
      const result = await previewBulkAction(payload(bulk))
      if (result.error !== undefined) return setMessage(result.error)
      setReview({ bulk, plan: result.plan })
    })

  const confirm = () =>
    review &&
    startTransition(async () => {
      const result = await runBulkAction({ ...payload(review.bulk), confirmed: true })
      if (result.error !== undefined) return setMessage(result.error)
      setMessage(`${result.count} user(s) updated.`)
      setReview(null)
      setSelected([])
      router.refresh()
    })

  return (
    <div className="space-y-3">
      {selected.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2 text-sm">
          <span>{selected.length} selected</span>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => preview({ action: "deactivate" })}>Deactivate</Button>
          <select value={targetDepartment} onChange={(e) => setTargetDepartment(e.target.value)} className="h-8 rounded-md border bg-background px-2" aria-label="New department">
            <option value="">No department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => preview({ action: "change_department", departmentId: targetDepartment ? Number(targetDepartment) : null })}>Change department</Button>
        </div>
      ) : null}
      {message ? <p role="status" className="text-sm">{message}</p> : null}
      {review ? (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p className="font-medium">
            {review.bulk.action === "deactivate" ? "Deactivate" : "Change department for"} {review.plan.affected.length} user(s). Deactivating also signs them out.
          </p>
          {review.plan.affected.length ? <p className="text-muted-foreground">{review.plan.affected.map((a) => a.name).join(", ")}</p> : null}
          {review.plan.blocked.length ? (
            <div className="text-destructive">
              <p>These users block the action. Deselect them to continue:</p>
              <ul className="list-disc pl-5">{review.plan.blocked.map((b) => <li key={b.id}>{b.name}: {b.reason}</li>)}</ul>
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button size="sm" disabled={pending || !!review.plan.blocked.length || !review.plan.affected.length} onClick={confirm}>Confirm</Button>
            <Button size="sm" variant="ghost" onClick={() => setReview(null)}>Cancel</Button>
          </div>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="w-10 p-2"><span className="sr-only">Select</span></th>
              <th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Role</th>
              <th className="p-2">Department</th><th className="p-2">Status</th><th className="p-2">Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2"><input type="checkbox" aria-label={`Select ${r.name}`} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className="p-2 font-medium"><Link className="hover:underline" href={`/admin/users/${r.id}`}>{r.name}</Link>{String(r.id) === currentUserId ? " (you)" : ""}</td>
                <td className="p-2">{r.email}</td>
                <td className="p-2">{r.role}</td>
                <td className="p-2">{r.department ?? "-"}</td>
                <td className="p-2"><Badge variant={r.active ? "secondary" : "outline"}>{r.active ? "Active" : "Deactivated"}</Badge></td>
                <td className="p-2">{r.created}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No users match these filters.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}
