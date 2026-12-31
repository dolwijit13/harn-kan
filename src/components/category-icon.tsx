"use client";

import {
  UtensilsCrossed,
  ShoppingBasket,
  Coffee,
  Car,
  Plane,
  Home,
  Zap,
  ShoppingBag,
  Film,
  HeartPulse,
  Receipt,
  type LucideProps,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<LucideProps>> = {
  UtensilsCrossed,
  ShoppingBasket,
  Coffee,
  Car,
  Plane,
  Home,
  Zap,
  ShoppingBag,
  Film,
  HeartPulse,
  Receipt,
};

export function CategoryIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? Receipt;
  return <Icon className={className} />;
}
