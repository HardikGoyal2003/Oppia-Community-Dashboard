import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import { UserRoleManagerTab } from "@/features/dashboard/views/tech-lead-view/tabs/user-role-manager.tab";

export default async function UserRoleManagerPage() {
  const { session } = await requirePagePlatform();

  if (!isAdminRole(session.user.role)) {
    redirect("/dashboard/overview");
  }

  return <UserRoleManagerTab />;
}
