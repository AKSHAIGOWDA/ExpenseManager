import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BellRing, CheckCheck, History } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { supabase } from "@/lib/supabase";
import { syncPushSubscription } from "@/lib/notifications/webPush";
import { formatDateTimeIST } from "@/lib/timezone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

function describeActivity(action: string, metadata: Record<string, unknown>): string {
  const title = typeof metadata.title === "string" ? `"${metadata.title}"` : "";
  switch (action) {
    case "expense_created":
      return `added expense ${title}`;
    case "expense_updated":
      return `edited an expense`;
    case "expense_deleted":
      return `deleted expense ${title}`;
    case "settlement_recorded":
      return `recorded a settlement`;
    case "settlement_cancelled":
      return `cancelled a settlement`;
    case "group_created":
      return `created the group`;
    case "group_updated":
      return `updated group details`;
    case "group_archived":
      return metadata.archived ? `archived the group` : `restored the group`;
    case "invite_created":
      return `created a group invitation`;
    case "member_joined":
      return `joined the group`;
    case "member_left":
      return `left the group`;
    case "member_removed":
      return `removed ${String(metadata.target_name ?? "a member")}`;
    default:
      return action.replace(/_/g, " ");
  }
}

export function ActivityPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    notifications,
    unreadCount,
    activityLogs,
    groups,
    profilesById,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAppData();

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );

  const supportsBrowserNotifications =
    typeof window !== "undefined" && "Notification" in window;
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    supportsBrowserNotifications ? Notification.permission : "denied",
  );
  const [testingPush, setTestingPush] = useState(false);

  const handleEnableBrowserAlerts = async () => {
    if (!supportsBrowserNotifications) return;
    const result = await Notification.requestPermission();
    setNotifPermission(result);
    if (result === "granted" && user) {
      try {
        const synced = await syncPushSubscription(user.id);
        toast({
          title: synced ? "Mobile & browser push alerts enabled" : "In-app & browser alerts enabled",
          variant: "success",
        });
      } catch (err) {
        toast({
          title: "Browser alerts enabled",
          description:
            err instanceof Error ? err.message : "Could not save background push subscription",
        });
      }
    }
  };

  const handleResyncPush = async () => {
    if (!user) return;
    try {
      const synced = await syncPushSubscription(user.id);
      toast({
        title: synced
          ? "Device push subscription synced"
          : "Missing VAPID key or push support on this device",
        variant: synced ? "success" : "error",
      });
    } catch (err) {
      toast({
        title: "Push sync failed",
        description: err instanceof Error ? err.message : "Could not sync push subscription",
        variant: "error",
      });
    }
  };

  const handleTestPush = async () => {
    if (!user) return;
    setTestingPush(true);
    try {
      const synced = await syncPushSubscription(user.id);
      if (!synced) {
        toast({
          title: "Cannot test push",
          description: "Missing VITE_VAPID_PUBLIC_KEY or notification permission on this device.",
          variant: "error",
        });
        return;
      }
      const { data, error } = await supabase.functions.invoke("send-push-notification", {
        body: {
          type: "INSERT",
          table: "notifications",
          record: {
            id: crypto.randomUUID(),
            user_id: user.id,
            group_id: null,
            title: "KhataFlow Test Push",
            body: "Mobile push notifications are working!",
          },
        },
      });
      if (error) {
        let detail = error.message;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx) {
            const text = await ctx.text();
            if (text) detail = `${ctx.status}: ${text}`;
          }
        } catch {
          // ignore parse error
        }
        toast({
          title: "Edge Function failed",
          description: detail,
          variant: "error",
        });
        return;
      }
      toast({
        title: `Push response: sent ${String((data as { sent?: number } | null)?.sent ?? 0)}`,
        description: "Check your notification bar!",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Test push failed",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "error",
      });
    } finally {
      setTestingPush(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications & Activity</h1>
          <p className="text-sm text-muted-foreground">
            Real-time audit trail of expenses, settlements, and group changes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {supportsBrowserNotifications && notifPermission === "default" && (
            <Button variant="outline" size="sm" onClick={handleEnableBrowserAlerts}>
              <BellRing className="h-4 w-4" />
              Enable Alerts
            </Button>
          )}
          {supportsBrowserNotifications && notifPermission === "granted" && (
            <>
              <button
                type="button"
                onClick={handleResyncPush}
                title="Tap to re-sync this device's push subscription"
                className="focus:outline-none"
              >
                <Badge variant="credit" className="cursor-pointer gap-1 py-1 hover:opacity-90">
                  <BellRing className="h-3 w-3" />
                  Alerts On
                </Badge>
              </button>
              <Button
                variant="outline"
                size="sm"
                disabled={testingPush}
                onClick={handleTestPush}
              >
                {testingPush ? "Sending..." : "Test Push"}
              </Button>
            </>
          )}
          {unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllNotificationsRead}>
              <CheckCheck className="h-4 w-4" />
              Mark All Read ({unreadCount})
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="notifications">
        <TabsList>
          <TabsTrigger value="notifications">
            <Bell className="mr-1.5 h-3.5 w-3.5" />
            Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
          </TabsTrigger>
          <TabsTrigger value="feed">
            <History className="mr-1.5 h-3.5 w-3.5" />
            Activity Feed ({activityLogs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="notifications" className="space-y-2.5">
          {notifications.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                You are all caught up — no notifications yet.
              </CardContent>
            </Card>
          ) : (
            notifications.map((n) => (
              <Card
                key={n.id}
                className={!n.is_read ? "border-primary/40 bg-primary/5" : undefined}
              >
                <CardContent className="flex items-start justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{n.title}</p>
                      {!n.is_read && <Badge>New</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{n.body}</p>
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
                      <span>{formatDateTimeIST(n.created_at)} IST</span>
                      {n.group_id && (
                        <Link
                          to={`/groups/${n.group_id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          Open group
                        </Link>
                      )}
                    </div>
                  </div>
                  {!n.is_read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markNotificationRead(n.id)}
                    >
                      Mark read
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="feed">
          <Card>
            <CardHeader>
              <CardTitle>Group Audit Feed</CardTitle>
              <CardDescription>Immutable log of all financial and membership events.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {activityLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No activity recorded yet.
                </p>
              ) : (
                activityLogs.map((log) => {
                  const actor = profilesById[log.actor_id]?.full_name ?? "Member";
                  const groupName = log.group_id ? groupsById[log.group_id]?.name : null;
                  return (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <span className="font-semibold">{actor}</span>{" "}
                        <span className="text-muted-foreground">
                          {describeActivity(log.action, log.metadata)}
                        </span>
                        {groupName && log.group_id && (
                          <>
                            {" "}
                            in{" "}
                            <Link
                              to={`/groups/${log.group_id}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {groupName}
                            </Link>
                          </>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTimeIST(log.created_at)} IST
                      </span>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
