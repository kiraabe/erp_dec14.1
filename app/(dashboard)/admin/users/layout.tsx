import { requirePermission } from "@/lib/dal"

export default async function AdminUsersLayout({ children }: { children: React.ReactNode }) {
  await requirePermission("users.manage")
  return children
}
