import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, BookOpen, Search } from "lucide-react";
import { toast } from "sonner";

interface HelpArticle {
  id: string;
  title: string;
  slug: string | null;
  category: string | null;
  content: string;
  keywords: string | null;
  is_published: boolean;
  updated_at: string;
}

const empty: Partial<HelpArticle> = {
  title: "",
  slug: "",
  category: "",
  content: "",
  keywords: "",
  is_published: true,
};

export default function HelpArticles() {
  const [items, setItems] = useState<HelpArticle[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<HelpArticle> | null>(null);

  const load = async () => {
    setLoading(true);
    const { data: u } = await supabase.auth.getUser();
    if (u.user) {
      const { data: role } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", u.user.id)
        .eq("role", "admin")
        .maybeSingle();
      setIsAdmin(!!role);
    }
    const { data, error } = await supabase
      .from("help_articles")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) toast.error(error.message);
    setItems((data ?? []) as HelpArticle[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const startNew = () => {
    setEditing({ ...empty });
    setOpen(true);
  };
  const startEdit = (a: HelpArticle) => {
    setEditing(a);
    setOpen(true);
  };

  const save = async () => {
    if (!editing?.title || !editing.content) {
      toast.error("Title and content are required");
      return;
    }
    const payload = {
      title: editing.title,
      slug: editing.slug || null,
      category: editing.category || null,
      content: editing.content,
      keywords: editing.keywords || null,
      is_published: editing.is_published ?? true,
    };
    let res;
    if (editing.id) {
      res = await supabase.from("help_articles").update(payload).eq("id", editing.id);
    } else {
      res = await supabase.from("help_articles").insert(payload);
    }
    if (res.error) return toast.error(res.error.message);
    toast.success(editing.id ? "Article updated" : "Article created");
    setOpen(false);
    setEditing(null);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this article?")) return;
    const { error } = await supabase.from("help_articles").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    load();
  };

  const filtered = items.filter((a) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      (a.category ?? "").toLowerCase().includes(q) ||
      (a.keywords ?? "").toLowerCase().includes(q) ||
      a.content.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-semibold">Help Articles</h1>
          <Badge variant="outline" className="ml-2 text-xs">
            Used by AI Assistant
          </Badge>
        </div>
        {isAdmin && (
          <Button onClick={startNew} size="sm">
            <Plus className="h-4 w-4 mr-1" /> New article
          </Button>
        )}
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search articles…"
          className="pl-9"
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!loading && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">No articles found.</p>
        )}
        {filtered.map((a) => (
          <div
            key={a.id}
            className="rounded-lg border bg-card p-4 flex flex-col gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium truncate">{a.title}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-2">
                  {a.category && <span>{a.category}</span>}
                  {!a.is_published && (
                    <Badge variant="outline" className="text-[10px]">
                      Draft
                    </Badge>
                  )}
                </div>
              </div>
              {isAdmin && (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => startEdit(a)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={() => remove(a.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
            <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-line">
              {a.content}
            </p>
          </div>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit article" : "New article"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="grid gap-2">
                <Label>Title</Label>
                <Input
                  value={editing.title ?? ""}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label>Category</Label>
                  <Input
                    value={editing.category ?? ""}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>Slug</Label>
                  <Input
                    value={editing.slug ?? ""}
                    onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                    placeholder="purchase-orders-overview"
                  />
                </div>
              </div>
              <div className="grid gap-2">
                <Label>Keywords (comma separated)</Label>
                <Input
                  value={editing.keywords ?? ""}
                  onChange={(e) => setEditing({ ...editing, keywords: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label>Content (markdown supported)</Label>
                <Textarea
                  value={editing.content ?? ""}
                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                  rows={12}
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editing.is_published ?? true}
                  onCheckedChange={(v) => setEditing({ ...editing, is_published: v })}
                />
                <Label>Published</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
