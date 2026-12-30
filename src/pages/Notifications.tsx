import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckCheck, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";

export default function Notifications() {
  const [items, setItems] = useState<any[]>([]);
  const navigate = useNavigate();
  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from("notifications" as any).select("*").eq("user_id", user.id).order("created_at", { ascending: false });
    setItems((data as any[]) || []);
  };
  useEffect(() => { load(); }, []);

  const markAll = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("notifications" as any).update({ is_read: true, read_at: new Date().toISOString() }).eq("user_id", user!.id).eq("is_read", false);
    load();
  };
  const remove = async (id: string) => { await supabase.from("notifications" as any).delete().eq("id", id); load(); };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div><h1 className="text-3xl font-bold">Notifications</h1><p className="text-muted-foreground">All your alerts and updates</p></div>
        <Button variant="outline" onClick={markAll}><CheckCheck className="w-4 h-4 mr-1" /> Mark all read</Button>
      </div>
      <Card className="divide-y">
        {items.length === 0 && <div className="p-12 text-center text-muted-foreground">No notifications</div>}
        {items.map((n) => (
          <div key={n.id} className={`p-4 flex items-start gap-3 hover:bg-muted/50 ${!n.is_read ? "bg-primary/5" : ""}`}>
            <div className={`w-2 h-2 rounded-full mt-2 ${!n.is_read ? "bg-primary" : "bg-transparent"}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium">{n.title}</span>
                <Badge variant="outline" className="text-[10px]">{n.type}</Badge>
                {n.priority === "urgent" && <Badge variant="destructive" className="text-[10px]">Urgent</Badge>}
              </div>
              {n.message && <p className="text-sm text-muted-foreground mt-0.5">{n.message}</p>}
              <p className="text-xs text-muted-foreground mt-1">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</p>
            </div>
            <div className="flex items-center gap-1">
              {n.link && <Button size="sm" variant="outline" onClick={() => navigate(n.link)}>Open</Button>}
              <Button size="icon" variant="ghost" onClick={() => remove(n.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
