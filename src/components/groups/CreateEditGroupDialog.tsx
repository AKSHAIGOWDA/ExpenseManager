import React, { useEffect, useState } from "react";
import { useAppData } from "@/features/data/AppDataContext";
import { GROUP_CATEGORIES, type Group, type GroupCategory } from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { GROUP_ICON_OPTIONS } from "./GroupIcon";
import { cn } from "@/lib/utils";

interface CreateEditGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingGroup?: Group | null;
  onSuccess?: (group?: Group) => void;
}

export function CreateEditGroupDialog({
  open,
  onOpenChange,
  existingGroup,
  onSuccess,
}: CreateEditGroupDialogProps) {
  const { createGroup, updateGroup } = useAppData();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<GroupCategory>("Friends");
  const [icon, setIcon] = useState("users");
  const [simplifyDebts, setSimplifyDebts] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (existingGroup) {
      setName(existingGroup.name);
      setDescription(existingGroup.description ?? "");
      setCategory(existingGroup.category);
      setIcon(existingGroup.icon || "users");
      setSimplifyDebts(existingGroup.simplify_debts !== false);
    } else {
      setName("");
      setDescription("");
      setCategory("Friends");
      setIcon("users");
      setSimplifyDebts(true);
    }
  }, [existingGroup, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (existingGroup) {
        await updateGroup(existingGroup.id, {
          name,
          description,
          category,
          icon,
          simplify_debts: simplifyDebts,
        });
        toast({ title: "Group updated", variant: "success" });
        onOpenChange(false);
        onSuccess?.();
      } else {
        const created = await createGroup({ name, description, category, icon });
        toast({ title: `Created "${created.name}"`, variant: "success" });
        onOpenChange(false);
        onSuccess?.(created);
      }
    } catch (err) {
      toast({
        title: existingGroup ? "Failed to update group" : "Failed to create group",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{existingGroup ? "Edit Group" : "Create New Group"}</DialogTitle>
          <DialogDescription>
            {existingGroup
              ? "Update group name, description, category, or icon."
              : "Start a private expense group and invite friends via secure links."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Group Name</Label>
            <Input
              id="group-name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Goa Trip 2026 or Flat 4B"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="group-category">Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as GroupCategory)}>
              <SelectTrigger id="group-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Icon</Label>
            <div className="grid grid-cols-6 gap-2">
              {GROUP_ICON_OPTIONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  onClick={() => setIcon(id)}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-lg border transition",
                    icon === id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-input hover:bg-accent",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="group-desc">Description (optional)</Label>
            <Textarea
              id="group-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Shared groceries, rent, weekend trips..."
              rows={2}
            />
          </div>

          {existingGroup && (
            <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-2.5">
              <div>
                <p className="text-sm font-medium">Simplify group debts</p>
                <p className="text-xs text-muted-foreground">
                  Automatically combines debts to reduce total repayments.
                </p>
              </div>
              <Switch
                aria-label="Simplify group debts"
                checked={simplifyDebts}
                onCheckedChange={setSimplifyDebts}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : existingGroup ? "Save Changes" : "Create Group"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
