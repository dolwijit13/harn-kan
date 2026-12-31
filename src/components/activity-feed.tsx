"use client";

import { useQuery } from "@tanstack/react-query";
import { useWorkspace } from "./workspace-provider";
import { useLanguage } from "./language-provider";
import { formatDateTime } from "@/lib/utils";
import type { ActivityLogDTO } from "@/lib/types";

export function ActivityFeed() {
  const { language, t } = useLanguage();
  const { me, activeGroupId } = useWorkspace();

  const activityQuery = useQuery({
    queryKey: ["activity", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/activity?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error(t("โหลดความเคลื่อนไหวไม่สำเร็จ", "Couldn't load the history"));
      return res.json() as Promise<{ logs: ActivityLogDTO[] }>;
    },
    enabled: Boolean(activeGroupId),
  });

  if (activityQuery.isLoading) {
    return <div className="h-48 animate-pulse rounded-xl bg-surface-muted" />;
  }

  const logs = activityQuery.data?.logs ?? [];
  if (logs.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6 text-center">
        <p className="text-[15px] font-semibold text-ink">
          {t("ยังไม่มีความเคลื่อนไหว", "Nothing here yet")}
        </p>
        <p className="mt-1 text-sm text-ink-muted">
          {t(
            "การเพิ่ม แก้ ลบ คอมเมนต์ และการโอนจะขึ้นที่นี่",
            "New, edited and deleted expenses, comments and transfers show up here"
          )}
        </p>
      </div>
    );
  }

  return (
    <ul className="hk-list">
      {logs.map((log) => (
        <li key={log.id}>
          <div className="min-w-0">
            <p className="break-words leading-snug">
              {log.actorId === me?.id
                ? t("คุณ", "You ")
                : `${log.actorName ?? t("สมาชิก", "Member")} `}
              {log.summary[language]}
            </p>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              {formatDateTime(log.createdAt, language)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
