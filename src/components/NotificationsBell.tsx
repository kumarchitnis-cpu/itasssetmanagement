import { useEffect, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";

type N = {
  id: string; type: string; title: string; message: string | null;
  link: string | null; is_read: boolean; created_at: string; priority: string;
};

export function NotificationsBell() {
  const [items, setItems] = useState<N[]>([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const unread = items.filter((i) => !i.is_read).length;

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from("notifications" as any)
      .select("*").eq("user_id", user.id)
      .order("created_at", { ascending: false }).limit(30);
    setItems((data as any[]) || []);
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  const markRead = async (id: string) => {
    await supabase.from("notifications" as any).update({ is_read: true, read_at: new Date().toISOString() }).eq("id", id);
    setItems((cur) => cur.map((i) => i.id === id ? { ...i, is_read: true } : i));
  };
  const markAllRead = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("notifications" as any).update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id).eq("is_read", false);
    load();
  };

  const handleClick = (n: N) => {
    if (!n.is_read) markRead(n.id);
    if (n.link) { setOpen(false); navigate(n.link); }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="View notifications">
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <Badge className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px]">
              {unread > 9 ? "9+" : unread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0" align="end">
        <div className="flex items-center justify-between p-3 border-b">
          <div className="font-semibold text-sm">Notifications</div>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={markAllRead} className="h-7">
              <CheckCheck className="h-3.5 w-3.5 mr-1" /> Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="max-h-96">
          {items.length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">No notifications</div>
          )}
          {items.map((n) => (
            <button
              key={n.id}
              onClick={() => handleClick(n)}
              className={`w-full text-left p-3 border-b hover:bg-muted/50 transition-colors ${!n.is_read ? "bg-primary/5" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
                    <span className="text-sm font-medium truncate">{n.title}</span>
                    {n.priority === "urgent" && <Badge variant="destructive" className="h-4 text-[10px]">Urgent</Badge>}
                  </div>
                  {n.message && <p className="text-xs text-muted-foreground line-clamp-2">{n.message}</p>}
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                  </p>
                </div>
                {!n.is_read && (
                  <span onClick={(e) => { e.stopPropagation(); markRead(n.id); }} className="p-1 hover:bg-muted rounded">
                    <Check className="h-3.5 w-3.5 text-muted-foreground" />
                  </span>
                )}
              </div>
            </button>
          ))}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
