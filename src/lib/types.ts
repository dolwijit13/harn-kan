import type { SplitType } from "@/db/schema";

export interface CategoryDTO {
  id: string;
  slug: string;
  name: string;
  nameTh: string;
  icon: string;
  color: string;
}

export interface MemberDTO {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: "owner" | "member";
  netBalanceCents: number;
  netBalanceAmount: string;
  pairwiseBalanceCents: number; // positive = they owe me, negative = I owe them
  pairwiseBalanceAmount: string;
}

export interface GroupSummaryDTO {
  id: string;
  name: string;
  type: "couple" | "group";
  defaultCurrency: string;
  inviteCode: string;
  role: "owner" | "member";
  memberCount: number;
  myNetBalanceCents: number;
  myNetBalanceAmount: string;
}

export interface GroupDetailDTO {
  id: string;
  name: string;
  type: "couple" | "group";
  defaultCurrency: string;
  inviteCode: string;
  role: "owner" | "member";
  myNetBalanceCents: number;
  myNetBalanceAmount: string;
  members: MemberDTO[];
  categories: CategoryDTO[];
}

export interface ExpenseSplitDTO {
  userId: string;
  userName: string | null;
  owedAmountBase: string;
  shareValue: string | null;
}

export interface ExpenseDTO {
  id: string;
  groupId: string;
  description: string;
  originalAmount: string;
  originalCurrency: string;
  exchangeRate: string;
  baseAmount: string;
  baseCurrency: string;
  paidBy: string;
  paidByName: string | null;
  splitType: SplitType;
  categoryId: string;
  category: CategoryDTO;
  expenseDate: string;
  note: string | null;
  createdAt: string;
  splits: ExpenseSplitDTO[];
}

export interface SettlementDTO {
  id: string;
  groupId: string;
  fromUserId: string;
  fromUserName: string | null;
  toUserId: string;
  toUserName: string | null;
  amountBase: string;
  currency: string;
  settledAt: string;
  note: string | null;
}

export interface MeDTO {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  defaultCurrency: string;
}
