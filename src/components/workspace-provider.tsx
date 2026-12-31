"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ExpenseDTO, GroupDetailDTO, GroupSummaryDTO, MeDTO } from "@/lib/types";

interface WorkspaceContextValue {
  me: MeDTO | null;
  groups: GroupSummaryDTO[];
  activeGroupId: string | null;
  activeGroup: GroupDetailDTO | null;
  loadingGroups: boolean;
  loadingGroupDetail: boolean;
  errorMessage: string | null;
  setActiveGroupId: (id: string) => void;
  openAddExpense: () => void;
  openEditExpense: (expense: ExpenseDTO) => void;
  openSettleUp: (prefill?: { fromUserId: string; toUserId: string; amount: string }) => void;
  expenseSheetOpen: boolean;
  editingExpense: ExpenseDTO | null;
  closeExpenseSheet: () => void;
  settleSheetOpen: boolean;
  settlePrefill: { fromUserId: string; toUserId: string; amount: string } | null;
  closeSettleSheet: () => void;
  invalidateWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const ACTIVE_GROUP_KEY = "harn-kan:active-group-id";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function WorkspaceProvider({
  initialUser,
  initialGroups = [],
  initialGroupDetail = null,
  initialHydratedAt,
  children,
}: {
  initialUser: MeDTO;
  initialGroups?: GroupSummaryDTO[];
  initialGroupDetail?: GroupDetailDTO | null;
  initialHydratedAt?: number;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    initialGroupDetail?.id ?? initialGroups[0]?.id ?? null
  );
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseDTO | null>(null);
  const [settleSheetOpen, setSettleSheetOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{
    fromUserId: string;
    toUserId: string;
    amount: string;
  } | null>(null);

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: () => fetchJson<MeDTO>("/api/me"),
    initialData: initialUser,
    initialDataUpdatedAt: initialHydratedAt,
  });

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: () => fetchJson<{ groups: GroupSummaryDTO[] }>("/api/groups"),
    initialData: initialGroups.length > 0 ? { groups: initialGroups } : undefined,
    initialDataUpdatedAt: initialGroups.length > 0 ? initialHydratedAt : undefined,
  });

  const groups = useMemo(() => groupsQuery.data?.groups ?? [], [groupsQuery.data]);

  useEffect(() => {
    if (groups.length === 0) return;
    const saved =
      typeof window !== "undefined" ? window.localStorage.getItem(ACTIVE_GROUP_KEY) : null;
    if (saved && groups.some((g) => g.id === saved)) {
      setSelectedGroupId(saved);
      return;
    }
    setSelectedGroupId((prev) => {
      if (prev && groups.some((g) => g.id === prev)) return prev;
      return groups[0].id;
    });
  }, [groups]);

  const activeGroupId =
    selectedGroupId && groups.some((g) => g.id === selectedGroupId)
      ? selectedGroupId
      : (groups[0]?.id ?? null);

  const setActiveGroupId = useCallback((id: string) => {
    setSelectedGroupId(id);
    if (typeof window !== "undefined") {
      // Non-sensitive UI preference only (never auth tokens).
      window.localStorage.setItem(ACTIVE_GROUP_KEY, id);
    }
  }, []);

  const hasMatchingInitialDetail = Boolean(
    initialGroupDetail && activeGroupId && initialGroupDetail.id === activeGroupId
  );

  const groupDetailQuery = useQuery({
    queryKey: ["group", activeGroupId],
    queryFn: () => fetchJson<GroupDetailDTO>(`/api/groups/${activeGroupId}`),
    enabled: Boolean(activeGroupId),
    initialData: hasMatchingInitialDetail ? initialGroupDetail! : undefined,
    initialDataUpdatedAt: hasMatchingInitialDetail ? initialHydratedAt : undefined,
  });

  const invalidateWorkspace = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["groups"] }),
      queryClient.invalidateQueries({ queryKey: ["group"] }),
      queryClient.invalidateQueries({ queryKey: ["expenses"] }),
      queryClient.invalidateQueries({ queryKey: ["settlements"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
    ]);
  }, [queryClient]);

  const openAddExpense = useCallback(() => {
    setEditingExpense(null);
    setExpenseSheetOpen(true);
  }, []);

  const openEditExpense = useCallback((expense: ExpenseDTO) => {
    setEditingExpense(expense);
    setExpenseSheetOpen(true);
  }, []);

  const closeExpenseSheet = useCallback(() => {
    setExpenseSheetOpen(false);
    setEditingExpense(null);
  }, []);

  const openSettleUp = useCallback(
    (prefill?: { fromUserId: string; toUserId: string; amount: string }) => {
      setSettlePrefill(prefill ?? null);
      setSettleSheetOpen(true);
    },
    []
  );

  const closeSettleSheet = useCallback(() => {
    setSettleSheetOpen(false);
    setSettlePrefill(null);
  }, []);

  const errorMessage =
    groupsQuery.error instanceof Error
      ? groupsQuery.error.message
      : groupDetailQuery.error instanceof Error
        ? groupDetailQuery.error.message
        : null;

  return (
    <WorkspaceContext.Provider
      value={{
        me: meQuery.data ?? initialUser,
        groups,
        activeGroupId,
        activeGroup: groupDetailQuery.data ?? null,
        loadingGroups: groupsQuery.isLoading,
        loadingGroupDetail: groupDetailQuery.isLoading,
        errorMessage,
        setActiveGroupId,
        openAddExpense,
        openEditExpense,
        openSettleUp,
        expenseSheetOpen,
        editingExpense,
        closeExpenseSheet,
        settleSheetOpen,
        settlePrefill,
        closeSettleSheet,
        invalidateWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
