import { requirePageSession } from "@/lib/auth/session";
import { PlatformSelectModal } from "@/features/login-flow/platform-select-modal";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requirePageSession();
  const { platform, role } = session.user;

  if (platform === null) {
    return (
      <div className="min-h-screen bg-gray-50">
        <PlatformSelectModal initialPlatform={null} />
      </div>
    );
  }

  return <DashboardShell role={role}>{children}</DashboardShell>;
}
