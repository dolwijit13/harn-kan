import type { CategoryDTO } from "@/lib/types";
import { CategoryIcon } from "./category-icon";
import { useLanguage } from "./language-provider";

export function CategoryView({
  categories,
  selectedId,
  onSelect,
}: {
  categories: CategoryDTO[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          onClick={() => onSelect(category.id)}
          aria-pressed={category.id === selectedId}
          className={`flex flex-col items-center gap-2 rounded-xl px-1.5 py-3 text-xs font-medium ${
            category.id === selectedId
              ? "bg-brand-soft text-brand"
              : "text-ink-muted hover:bg-surface-muted hover:text-ink"
          }`}
        >
          <span
            className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: category.color }}
          >
            <CategoryIcon name={category.icon} className="h-5 w-5" />
          </span>
          {t(category.nameTh, category.name)}
        </button>
      ))}
    </div>
  );
}
