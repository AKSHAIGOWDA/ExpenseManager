import {
  Apple,
  Car,
  Home,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Utensils,
  Wine,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ExpenseCategory } from "@/types/domain";

const CATEGORY_ICON_MAP: Record<ExpenseCategory, typeof Receipt> = {
  "Food and dining": Utensils,
  Groceries: ShoppingCart,
  "Fruits & Vegetables": Apple,
  Transportation: Car,
  Shopping: ShoppingBag,
  Accommodation: Home,
  Entertainment: Wine,
  Utilities: Zap,
  Travel: Plane,
  Other: Receipt,
};

export function CategoryIconBadge({
  category,
  className,
}: {
  category: ExpenseCategory;
  className?: string;
}) {
  const Icon = CATEGORY_ICON_MAP[category] ?? Receipt;
  return (
    <div
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#e2ece7] text-[#2b3530] dark:bg-[#e5efe9] dark:text-[#232b27]",
        className,
      )}
    >
      <Icon className="h-5 w-5 stroke-[1.6]" />
    </div>
  );
}
