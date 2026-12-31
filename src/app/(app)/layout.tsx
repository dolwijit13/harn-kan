import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppShell } from "@/components/app-shell";
import type { MeDTO } from "@/lib/types";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Fast JWE verification only (0 Neon DB roundtrips on SSR shell).
  // Client SWR cache renders instantaneously while API calls revalidate in the background.
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    redirect("/login");
  }

  const initialUser: MeDTO = {
    id: session.user.id,
    name: session.user.name ?? null,
    email: session.user.email,
    image: session.user.image ?? null,
    defaultCurrency: session.user.defaultCurrency ?? "THB",
  };

  return (
    <WorkspaceProvider initialUser={initialUser}>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
