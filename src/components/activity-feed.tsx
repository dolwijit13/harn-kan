"use client";

import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import type { ActivityLogDTO } from "@/lib/types";

export function ActivityFeed() {
  const { activeGroupId } = useWorkspace();

  const activityQuery = useQuery({
    queryKey: ["activity", activeGroupId],
    queryFn: async () => {
      const res = await fetch(`/api/activity?groupId=${activeGroupId}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load activity log");
      return res.json() as Promise<{ logs: ActivityLogDTO[] }>;
    },
    enabled: Boolean(activeGroupId),
  });

  if (activityQuery.isLoading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-surface-muted" />;
  }

  const logs = activityQuery.data?.logs ?? [];
  if (logs.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-8 text-center">
        <History className="mx-auto h-5 w-5 text-ink-muted" />
        <p className="mt-2 text-sm font-medium text-ink">No activity yet</p>
        <p className="mt-1 text-xs text-ink-muted">
          Additions, edits, deletions, comments, and settlements will appear here.
        </p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
      {logs.map((log) => (
        <li key={log.id} className="px-4 py-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <p className="text-ink leading-relaxed">
              <span className="font-semibold">{log.actorName ?? "Member"}</span>{" "}
              <span className="text-ink-muted">· {log.summary}</span>
            </p>
            <span className="shrink-0 text-[10px] text-ink-muted">
              {new Date(log.createdAt).toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
