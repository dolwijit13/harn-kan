import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    redirect("/login");
  }

  return (
    <WorkspaceProvider
      initialUser={{
        id: session.user.id,
        name: session.user.name ?? null,
        email: session.user.email,
        image: session.user.image ?? null,
        defaultCurrency: session.user.defaultCurrency ?? "THB",
      }}
    >
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
