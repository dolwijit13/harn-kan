"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  hydrateUserCache,
  subscribeCachePersistence,
} from "@/lib/query-cache";
import type { ExpenseDTO, GroupDetailDTO, GroupSummaryDTO, MeDTO } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { LocalizedError, errorText } from "@/lib/i18n";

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
    if (body.error) throw new Error(body.error);
    throw new LocalizedError(
      `ทำรายการไม่สำเร็จ (${res.status})`,
      `Something went wrong (${res.status})`
    );
  }
  return res.json() as Promise<T>;
}

export function WorkspaceProvider({
  initialUser,
  children,
}: {
  initialUser: MeDTO;
  children: React.ReactNode;
}) {
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  const [cacheHydrated, setCacheHydrated] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseDTO | null>(null);
  const [settleSheetOpen, setSettleSheetOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<{
    fromUserId: string;
    toUserId: string;
    amount: string;
  } | null>(null);

  // Hydrate client SWR cache synchronously before first paint after mount.
  useLayoutEffect(() => {
    hydrateUserCache(queryClient, initialUser.id);
    const saved = window.localStorage.getItem(ACTIVE_GROUP_KEY);
    if (saved) setSelectedGroupId(saved);
    setCacheHydrated(true);

    const unsubscribe = subscribeCachePersistence(queryClient, initialUser.id);
    return unsubscribe;
  }, [queryClient, initialUser.id]);

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: () => fetchJson<MeDTO>("/api/me"),
    initialData: initialUser,
    initialDataUpdatedAt: 1,
    staleTime: 0,
  });

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: () => fetchJson<{ groups: GroupSummaryDTO[] }>("/api/groups"),
    enabled: cacheHydrated,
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
      window.localStorage.setItem(ACTIVE_GROUP_KEY, id);
    }
  }, []);

  const groupDetailQuery = useQuery({
    queryKey: ["group", activeGroupId],
    queryFn: () => fetchJson<GroupDetailDTO>(`/api/groups/${activeGroupId}`),
    enabled: cacheHydrated && Boolean(activeGroupId),
  });

  const invalidateWorkspace = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["groups"] }),
      queryClient.invalidateQueries({ queryKey: ["group"] }),
      queryClient.invalidateQueries({ queryKey: ["expenses"] }),
      queryClient.invalidateQueries({ queryKey: ["settlements"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      queryClient.invalidateQueries({ queryKey: ["activity"] }),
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

  const error = groupsQuery.error ?? groupDetailQuery.error;
  const errorMessage = error && errorText(error, language);

  return (
    <WorkspaceContext.Provider
      value={{
        me: meQuery.data ?? initialUser,
        groups,
        activeGroupId,
        activeGroup: groupDetailQuery.data ?? null,
        loadingGroups: !cacheHydrated || (groupsQuery.isLoading && groups.length === 0),
        loadingGroupDetail:
          !cacheHydrated || (groupDetailQuery.isLoading && !groupDetailQuery.data),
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
