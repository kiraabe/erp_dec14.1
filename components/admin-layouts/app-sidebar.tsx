"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import {
  calendarPage,
  dashboardPage,
  departments,
} from "@/components/config/navigation"
import { hasPermission } from "@/lib/permissions"
import type { CompanyModule } from "@/lib/modules"

import { NavMain } from "@/components/admin-layouts/nav-main"
import { NavUser } from "@/components/admin-layouts/nav-user"
import { TeamSwitcher } from "@/components/admin-layouts/team-switcher"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"

import { ScrollArea } from "@/components/ui/scroll-area"

export function AppSidebar({
  user,
  companyName,
  permissions,
  enabledModules,
  departmentModuleKey,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: { name: string; email: string; avatar: string }
  companyName: string
  permissions: string[]
  enabledModules: CompanyModule[]
  departmentModuleKey: CompanyModule | null
}) {
  const pathname = usePathname()

  const accessibleDepartments = departments
    .filter((department) => {
      if (department.moduleKey) {
        return enabledModules.includes(department.moduleKey) &&
          (!departmentModuleKey || department.moduleKey === departmentModuleKey)
      }
      return !departmentModuleKey
    })
    .map((department) => ({
      ...department,
      pages: department.pages.filter((page) =>
        (page.anyOf ?? [page.permission]).some((key) => hasPermission(permissions, key))
      ),
    }))
    .filter((department) => department.pages.length > 0)

  const activeDepartment =
    accessibleDepartments.find((department) =>
      department.pages.some(
        (page) => pathname === page.url || pathname.startsWith(`${page.url}/`)
      )
    ) ?? accessibleDepartments[0]

  const switcherDepartments = accessibleDepartments.map((department) => ({
    name: department.name,
    icon: department.icon,
    href: department.pages[0].url,
  }))

  const groups = [
    ...(!departmentModuleKey ? [{ label: "Overview", items: [dashboardPage] }] : []),
    ...(activeDepartment
      ? [{ label: activeDepartment.name, items: activeDepartment.pages }]
      : []),
    { label: "Workspace", items: [calendarPage] },
  ]

  return (
    <Sidebar variant="inset" {...props} collapsible="icon">
      <SidebarHeader>
        <TeamSwitcher
          departments={switcherDepartments}
          activeName={activeDepartment?.name}
          companyName={companyName}
        />
      </SidebarHeader>

      <SidebarContent>
        <ScrollArea className="h-full">
          <NavMain groups={groups} />
        </ScrollArea>
      </SidebarContent>

      <SidebarFooter>
        <NavUser user={user} showSettings={hasPermission(permissions, "settings.manage")} />
      </SidebarFooter>

      <SidebarRail className="hover:bg-transparent hover:after:bg-transparent" />
    </Sidebar>
  )
}
