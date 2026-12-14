"use client"

import { useState, useTransition } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { resetPasswordWithLink } from "./actions"

export function ResetForm({ token, minLength }: { token: string; minLength: number }) {
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)
  const [pending, startTransition] = useTransition()

  if (success) {
    return (
      <div className="mt-4 space-y-4">
        <p className="text-sm">Your password was changed and all sessions were signed out.</p>
        <Button render={<Link href="/auth/login" />}>Go to sign in</Button>
      </div>
    )
  }

  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (password !== confirm) return setError("The passwords do not match.")
        startTransition(async () => {
          const result = await resetPasswordWithLink(token, password)
          if (result.error) setError(result.error)
          else setSuccess(true)
        })
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="password">New password</Label>
        <Input id="password" type="password" autoComplete="new-password" minLength={minLength} value={password} onChange={(e) => setPassword(e.target.value)} required />
        <p className="text-xs text-muted-foreground">At least {minLength} characters.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm">Confirm password</Label>
        <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Set new password"}</Button>
    </form>
  )
}
