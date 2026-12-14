import { createHash } from "node:crypto"
import { notFound } from "next/navigation"

import { pool } from "@/lib/db"
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy"
import { ResetForm } from "./reset-form"

type PageProps = { params: Promise<{ token: string }> }

export default async function ResetPasswordPage({ params }: PageProps) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) notFound()
  const tokenHash = createHash("sha256").update(token).digest("hex")
  const link = await pool.query(
    `SELECT 1 FROM password_reset_links l JOIN "user" u ON u.id = l.user_id AND u.is_active
     WHERE l.token_hash = $1 AND l.used_at IS NULL AND l.expires_at > now()`,
    [tokenHash]
  )
  if (!link.rowCount) notFound()

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 px-4 py-10">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Set a new password</h1>
        <ResetForm token={token} minLength={MIN_PASSWORD_LENGTH} />
      </div>
    </main>
  )
}
