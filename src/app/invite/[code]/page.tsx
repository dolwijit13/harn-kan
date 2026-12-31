import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { InviteJoinClient } from "@/components/invite-join-client";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const session = await auth();

  if (!session?.user) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/invite/${code}`)}`);
  }

  return <InviteJoinClient code={code} />;
}
