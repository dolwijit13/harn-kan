import type {
  ItemizedBillData,
  RecurringFrequency,
  RecurringParticipant,
  SplitType,
} from "@/db/schema";
import type { LocalizedText } from "./i18n";

export interface CategoryDTO {
  id: string;
  slug: string;
  name: string;
  nameTh: string;
  icon: string;
  color: string;
}

export interface PastCategoryDTO {
  description: string;
  categoryId: string;
}

export interface MemberDTO {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: "owner" | "member";
  netBalanceCents: number;
  netBalanceAmount: string;
}

export interface SimplifiedDebtDTO {
  fromUserId: string;
  fromUserName: string | null;
  toUserId: string;
  toUserName: string | null;
  amountCents: number;
  amountBase: string;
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
  /** Categories that members gave to past expenses, newest first, one per description, without "Other". */
  pastCategories: PastCategoryDTO[];
  simplifiedDebts: SimplifiedDebtDTO[];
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
  hasReceipt: boolean;
  itemizedData: ItemizedBillData | null;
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
  createdBy: string;
}

export interface CommentDTO {
  id: string;
  expenseId: string;
  userId: string;
  userName: string | null;
  body: string;
  createdAt: string;
}

export interface ActivityLogDTO {
  id: string;
  groupId: string;
  actorId: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: LocalizedText;
  createdAt: string;
}

export interface RecurringExpenseDTO {
  id: string;
  groupId: string;
  description: string;
  originalAmount: string;
  originalCurrency: string;
  paidBy: string;
  paidByName: string | null;
  splitType: Exclude<SplitType, "itemized">;
  participants: RecurringParticipant[];
  categoryId: string;
  category: CategoryDTO;
  frequency: RecurringFrequency;
  nextRunDate: string;
  note: string | null;
  isActive: boolean;
}

export interface MeDTO {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  defaultCurrency: string;
}
