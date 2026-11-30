import { Briefcase, Home, PartyPopper, Plane, Sparkles, Users } from "lucide-react";
import { cn } from "@/lib/utils";

export const GROUP_ICON_OPTIONS = [
  { id: "users", label: "Friends", Icon: Users },
  { id: "plane", label: "Travel", Icon: Plane },
  { id: "home", label: "Home", Icon: Home },
  { id: "party", label: "Events", Icon: PartyPopper },
  { id: "briefcase", label: "Work", Icon: Briefcase },
  { id: "sparkles", label: "Custom", Icon: Sparkles },
] as const;

export function GroupIcon({
  icon,
  className,
}: {
  icon?: string | null;
  className?: string;
}) {
  const found = GROUP_ICON_OPTIONS.find((o) => o.id === icon) ?? GROUP_ICON_OPTIONS[0];
  const IconComp = found.Icon;
  return <IconComp className={cn("h-5 w-5", className)} />;
}
