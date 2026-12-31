import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getGroupDetailForUser, getUserGroupsSummary } from "@/lib/workspace-queries";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppShell } from "@/components/app-shell";
import type { GroupDetailDTO, GroupSummaryDTO, MeDTO } from "@/lib/types";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    redirect("/login");
  }

  let initialUser: MeDTO = {
    id: session.user.id,
    name: session.user.name ?? null,
    email: session.user.email,
    image: session.user.image ?? null,
    defaultCurrency: session.user.defaultCurrency ?? "THB",
  };

  let initialGroups: GroupSummaryDTO[] = [];
  let initialGroupDetail: GroupDetailDTO | null = null;
  const initialHydratedAt = Date.now();

  if (process.env.DATABASE_URL) {
    try {
      const db = getDb();
      const [userRows, groups] = await Promise.all([
        db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            image: users.image,
            defaultCurrency: users.defaultCurrency,
          })
          .from(users)
          .where(eq(users.id, session.user.id))
          .limit(1),
        getUserGroupsSummary(session.user.id, initialUser.defaultCurrency),
      ]);

      if (userRows[0]) {
        initialUser = userRows[0];
      }
      initialGroups = groups;

      if (groups.length > 0) {
        initialGroupDetail = await getGroupDetailForUser(session.user.id, groups[0].id);
      }
    } catch (err) {
      // Allow client queries to retry cleanly if SSR prefetch fails transiently.
      console.error(
        "[layout] SSR prefetch failed:",
        err instanceof Error ? err.message : "unknown"
      );
    }
  }

  return (
    <WorkspaceProvider
      initialUser={initialUser}
      initialGroups={initialGroups}
      initialGroupDetail={initialGroupDetail}
      initialHydratedAt={initialHydratedAt}
    >
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
