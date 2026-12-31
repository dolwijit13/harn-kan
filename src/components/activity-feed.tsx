"use client";

import { useQuery } from "@tanstack/react-query";
import { useWorkspace } from "./workspace-provider";
import { formatDateTime } from "@/lib/utils";
import type { ActivityLogDTO } from "@/lib/types";

export function ActivityFeed() {
  const { me, activeGroupId } = useWorkspace();

  const activityQuery = useQuery({
    queryKey: ["activity", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/activity?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error("โหลดความเคลื่อนไหวไม่สำเร็จ");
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
        <p className="text-[15px] font-semibold text-ink">ยังไม่มีความเคลื่อนไหว</p>
        <p className="mt-1 text-sm text-ink-muted">
          การเพิ่ม แก้ ลบ คอมเมนต์ และการโอนจะขึ้นที่นี่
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
              {log.actorId === me?.id ? "คุณ" : `${log.actorName ?? "สมาชิก"} `}
              {log.summary}
            </p>
            <p className="mt-0.5 text-[13px] text-ink-muted">{formatDateTime(log.createdAt)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
