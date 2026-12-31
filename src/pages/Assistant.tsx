import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Plus,
  Trash2,
  Sparkles,
  ArrowRight,
  FileText,
  Receipt,
  Building2,
  Monitor,
  Ticket as TicketIcon,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import {
  Tool,
  ToolHeader,
  ToolContent,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import { Shimmer } from "@/components/ai-elements/shimmer";

interface Thread {
  id: string;
  title: string;
  updated_at: string;
}

const SAMPLE_PROMPTS = [
  "Trace this invoice to its PO, GRN, payment, and assets",
  "Which software licenses expire in the next 30 days?",
  "Compare a requisition with its RFQ bids and purchase order",
];

const META_RE = /<meta>([\s\S]*?)<\/meta>/;

function parseMeta(text: string): {
  body: string;
  confidence?: "high" | "medium" | "low";
  citations?: { type: string; id: string; label: string }[];
} {
  const m = text.match(META_RE);
  if (!m) return { body: text };
  try {
    const j = JSON.parse(m[1]);
    return {
      body: text.replace(META_RE, "").trim(),
      confidence: j.confidence,
      citations: j.citations,
    };
  } catch {
    return { body: text.replace(META_RE, "").trim() };
  }
}

const confidenceTone = (c?: string) =>
  c === "high"
    ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
    : c === "medium"
      ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
      : "bg-slate-500/10 text-slate-500 border-slate-500/30";

const citationIcon = (t: string) =>
  ({
    invoice: <Receipt className="h-3 w-3" />,
    purchase_order: <FileText className="h-3 w-3" />,
    vendor: <Building2 className="h-3 w-3" />,
    asset: <Monitor className="h-3 w-3" />,
    ticket: <TicketIcon className="h-3 w-3" />,
    quotation: <ShoppingCart className="h-3 w-3" />,
  })[t] ?? <Sparkles className="h-3 w-3" />;

const citationRoute = (t: string, id: string) =>
  ({
    invoice: `/invoices/${id}`,
    purchase_order: `/purchase-orders/${id}`,
    vendor: `/vendors/${id}`,
    asset: `/assets/${id}`,
    ticket: `/tickets`,
    quotation: `/rfq`,
    requisition: `/purchase-requisitions`,
    rfq: `/rfq`,
    grn: `/grn`,
    prn: `/prn`,
    software_license: `/licenses`,
    contract: `/contracts`,
    amc: `/amc`,
    warranty: `/warranties`,
    shipment: `/shipments`,
    budget: `/budgets`,
    warehouse: `/warehouses`,
    inventory_item: `/inventory`,
    payment: `/payments`,
    maintenance: `/maintenance`,
    credit_debit_note: `/credit-debit-notes`,
    notification: `/notifications`,
    stock_transfer: `/stock-ops`,
    employee_asset: `/employee-assets`,
    inventory_movement: `/inventory-history`,
    cycle_count: `/inventory`,
    asset_write_off: `/write-off`,
    approval_policy: `/approval-policies`,
    approval_delegation: `/approval-delegations`,
    pr_template: `/pr-templates`,
    audit_log: `/audit-logs`,
    vendor_onboarding: `/vendor-onboarding`,
    rfq_bid: `/rfq`,
    help_article: `/help-articles`,
  })[t] ?? "/";

export default function Assistant() {
  const location = useLocation();
  const { threadId } = useParams<{ threadId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadedMessages, setLoadedMessages] = useState<UIMessage[] | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authError, setAuthError] = useState<null | { kind: "unauthenticated" | "forbidden"; message: string }>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // Load threads + auth, and keep access token in sync
  useEffect(() => {
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      setAccessToken(sess.session?.access_token ?? null);
      const { data, error } = await supabase
        .from("ai_chat_threads")
        .select("id,title,updated_at")
        .order("updated_at", { ascending: false });
      if (error) toast.error("Failed to load threads");
      setThreads((data ?? []) as Thread[]);
      setLoadingThreads(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccessToken(session?.access_token ?? null);
      if (session?.access_token) setAuthError(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Ensure a thread exists in the URL
  useEffect(() => {
    if (loadingThreads) return;
    if (threadId) return;
    (async () => {
      if (threads.length > 0) {
        navigate(`/assistant/${threads[0].id}`, { replace: true });
        return;
      }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: created, error } = await supabase
        .from("ai_chat_threads")
        .insert({ user_id: u.user.id, title: "New chat" })
        .select("id,title,updated_at")
        .single();
      if (error || !created) {
        toast.error("Could not create chat");
        return;
      }
      setThreads([created as Thread]);
      navigate(`/assistant/${created.id}`, { replace: true });
    })();
  }, [threadId, threads, loadingThreads, navigate]);

  // Load messages when threadId changes
  useEffect(() => {
    if (!threadId) {
      setLoadedMessages(null);
      return;
    }
    setLoadedMessages(null);
    (async () => {
      const { data } = await supabase
        .from("ai_chat_messages")
        .select("id,role,parts,created_at")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });
      const msgs: UIMessage[] = (data ?? []).map((r: any) => ({
        id: r.id,
        role: r.role,
        parts: Array.isArray(r.parts) ? r.parts : [],
      }));
      setLoadedMessages(msgs);
    })();
  }, [threadId]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-assistant`,
        headers: async () => {
          const { data } = await supabase.auth.getSession();
          const token = data.session?.access_token;
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        prepareSendMessagesRequest: ({ id, messages, trigger, messageId, body }) => ({
          body: { ...body, id, threadId: id, messages, trigger, messageId, context: { route: location.pathname } },
        }),
      }),
    [location.pathname],
  );

  const ready = !!threadId && loadedMessages !== null && !!accessToken;

  const { messages, sendMessage, status, error, stop } = useChat({
    id: threadId,
    messages: loadedMessages ?? [],
    transport,
    onError: async (e) => {
      console.error(e);
      const raw = (e?.message || "").toString();
      // The AI SDK surfaces the response body for non-2xx; detect 401/403 patterns.
      const isUnauthorized =
        /unauthorized|401|invalid jwt|jwt expired|missing.*authorization/i.test(raw);
      const isForbidden = /forbidden|403|not allowed|admin only|requires.*admin/i.test(raw);

      if (isUnauthorized) {
        // Try a silent refresh once before giving up.
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) {
          setAccessToken(refreshed.session.access_token);
          setAuthError(null);
          toast.info("Session refreshed — please resend your message.");
          return;
        }
        setAuthError({
          kind: "unauthenticated",
          message: "Your session has expired. Please sign in again to continue.",
        });
        toast.error("Session expired — please sign in again.");
        return;
      }

      if (isForbidden) {
        setAuthError({
          kind: "forbidden",
          message: "You don't have permission to perform this action. Ask an admin for access.",
        });
        toast.error("Access denied for this action.");
        return;
      }

      toast.error(raw || "Assistant request failed");
    },
  });

  // Auto-send seed prompt from ?q= query param (from AISearchBar)
  const seedSentRef = useRef(false);
  useEffect(() => {
    if (!ready || seedSentRef.current) return;
    const q = searchParams.get("q");
    if (!q) return;
    seedSentRef.current = true;
    sendMessage({ text: q });
    setSearchParams({}, { replace: true });
  }, [ready, searchParams, sendMessage, setSearchParams]);


  // Auto-rename thread from first user message
  useEffect(() => {
    if (!threadId) return;
    const firstUser = messages.find((m) => m.role === "user");
    if (!firstUser) return;
    const thread = threads.find((t) => t.id === threadId);
    if (!thread || thread.title !== "New chat") return;
    const text = firstUser.parts
      .map((p: any) => (p.type === "text" ? p.text : ""))
      .join(" ")
      .slice(0, 60);
    if (!text) return;
    supabase
      .from("ai_chat_threads")
      .update({ title: text })
      .eq("id", threadId)
      .then(() => {
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, title: text } : t)),
        );
      });
  }, [messages, threadId, threads]);

  // Focus composer
  useEffect(() => {
    composerRef.current?.focus();
  }, [threadId, status]);

  const handleSubmit = async (msg: PromptInputMessage) => {
    if (!msg.text?.trim() || !ready) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) {
      setAuthError({
        kind: "unauthenticated",
        message: "Your session has expired. Please sign in again to continue.",
      });
      return;
    }
    sendMessage({ text: msg.text.trim() });
  };

  const newThread = async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { data: created, error } = await supabase
      .from("ai_chat_threads")
      .insert({ user_id: u.user.id, title: "New chat" })
      .select("id,title,updated_at")
      .single();
    if (error || !created) {
      toast.error("Could not create chat");
      return;
    }
    setThreads((p) => [created as Thread, ...p]);
    navigate(`/assistant/${created.id}`);
  };

  const deleteThread = async (id: string) => {
    await supabase.from("ai_chat_threads").delete().eq("id", id);
    const remaining = threads.filter((t) => t.id !== id);
    setThreads(remaining);
    if (threadId === id) {
      if (remaining.length) navigate(`/assistant/${remaining[0].id}`, { replace: true });
      else navigate(`/assistant`, { replace: true });
    }
  };

  const isLoading = status === "submitted" || status === "streaming";

  return (
    <div className="flex h-[calc(100vh-10rem)] gap-4">
      {/* Thread rail */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col rounded-lg border bg-card">
        <div className="p-3 border-b">
          <Button onClick={newThread} className="w-full" size="sm">
            <Plus className="h-4 w-4 mr-2" /> New chat
          </Button>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-1">
            {threads.map((t) => (
              <div
                key={t.id}
                className={cn(
                  "group flex items-center gap-1 rounded-md text-sm",
                  threadId === t.id ? "bg-accent/30" : "hover:bg-accent/20",
                )}
              >
                <button
                  className="flex-1 text-left px-2 py-2 truncate"
                  onClick={() => navigate(`/assistant/${t.id}`)}
                >
                  {t.title}
                </button>
                <button
                  className="opacity-0 group-hover:opacity-100 p-1.5 text-muted-foreground hover:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteThread(t.id);
                  }}
                  aria-label="Delete thread"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {!threads.length && !loadingThreads && (
              <p className="px-2 py-4 text-xs text-muted-foreground text-center">
                No chats yet
              </p>
            )}
          </div>
        </ScrollArea>
      </aside>

      {/* Main chat */}
      <section className="flex-1 flex flex-col rounded-lg border bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-md bg-gradient-to-br from-primary to-accent flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-primary-foreground" />
            </div>
            <div>
              <div className="text-sm font-semibold">Search & Implement AI</div>
              <div className="text-xs text-muted-foreground">
                Ask, cite, and implement
              </div>
            </div>
          </div>
        </div>

        <Conversation key={threadId} className="flex-1">
          <ConversationContent>
            {messages.length === 0 ? (
              <ConversationEmptyState
                icon={<Sparkles className="h-8 w-8 text-primary" />}
                title="Ask about any tool"
                description="I'll cite the module, score my confidence, and can navigate + apply changes for you."
              >
                <div className="mt-4 flex flex-col gap-2 w-full max-w-sm">
                  {SAMPLE_PROMPTS.map((p) => (
                    <button
                      key={p}
                      onClick={() => sendMessage({ text: p })}
                      className="text-left text-sm rounded-md border px-3 py-2 hover:bg-accent/20 transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </ConversationEmptyState>
            ) : (
              messages.map((m) => <MessageBlock key={m.id} message={m} onNavigate={navigate} />)
            )}
            {isLoading && (
              <div className="px-2 py-1">
                <Shimmer>Thinking…</Shimmer>
              </div>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="border-t p-3">
          <PromptInput onSubmit={handleSubmit}>
            <PromptInputTextarea
              ref={composerRef as any}
              placeholder={ready ? "Ask about POs, invoices, assets…" : "Loading…"}
              disabled={!ready}
            />
            <PromptInputFooter className="justify-end">
              <PromptInputSubmit
                status={status}
                disabled={!ready}
                onClick={isLoading ? () => stop() : undefined}
              />
            </PromptInputFooter>
          </PromptInput>
          {authError ? (
            <div
              role="alert"
              className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              <div className="font-medium text-destructive">
                {authError.kind === "unauthenticated" ? "Sign-in required" : "Access denied"}
              </div>
              <p className="text-muted-foreground mt-1">{authError.message}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {authError.kind === "unauthenticated" ? (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await supabase.auth.signOut();
                      navigate(`/auth?redirect=${encodeURIComponent(window.location.pathname)}`);
                    }}
                  >
                    Sign in again
                  </Button>
                ) : (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setAuthError(null)}>
                      Dismiss
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => navigate("/profile")}>
                      Go to profile
                    </Button>
                  </>
                )}
                {authError.kind === "unauthenticated" && (
                  <Button size="sm" variant="outline" onClick={() => navigate("/profile")}>
                    Go to profile
                  </Button>
                )}
              </div>
            </div>
          ) : (
            error && <p className="text-xs text-destructive mt-2">{error.message}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function MessageBlock({
  message,
  onNavigate,
}: {
  message: UIMessage;
  onNavigate: (route: string) => void;
}) {
  const textParts = message.parts.filter((p: any) => p.type === "text") as any[];
  const fullText = textParts.map((p) => p.text).join("");
  const { body, confidence, citations } = parseMeta(fullText);

  const toolParts = message.parts.filter((p: any) =>
    typeof p.type === "string" && p.type.startsWith("tool-"),
  ) as any[];

  return (
    <Message from={message.role}>
      <MessageContent>
        {message.role === "assistant" ? (
          <>
            {toolParts.map((tp, i) => (
              <ToolBlock key={i} part={tp} onNavigate={onNavigate} />
            ))}
            {body && <MessageResponse>{body}</MessageResponse>}
            {(confidence || (citations && citations.length > 0)) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {confidence && (
                  <Badge
                    variant="outline"
                    className={cn("text-[10px] uppercase", confidenceTone(confidence))}
                  >
                    {confidence} confidence
                  </Badge>
                )}
                {citations?.map((c, i) => (
                  <button
                    key={i}
                    onClick={() => onNavigate(citationRoute(c.type, c.id))}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs hover:bg-accent/20"
                  >
                    {citationIcon(c.type)}
                    <span className="truncate max-w-[180px]">{c.label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="whitespace-pre-wrap">{fullText}</div>
        )}
      </MessageContent>
    </Message>
  );
}

function ToolBlock({
  part,
  onNavigate,
}: {
  part: any;
  onNavigate: (route: string) => void;
}) {
  const name = (part.type as string).replace(/^tool-/, "");
  const output = part.output;

  // Auto-navigate on successful navigate tool call
  const navigatedRef = useRef(false);
  useEffect(() => {
    if (
      name === "navigate" &&
      part.state === "output-available" &&
      output?.route &&
      !navigatedRef.current
    ) {
      navigatedRef.current = true;
      setTimeout(() => onNavigate(output.route), 400);
    }
  }, [name, part.state, output, onNavigate]);

  const isMutation =
    name === "update_invoice_status" ||
    name === "update_po_status" ||
    name === "update_asset_status" ||
    name === "create_record" ||
    name === "update_record" ||
    name === "archive_record";

  // Render a confirmation card for dry-run previews
  if (
    isMutation &&
    part.state === "output-available" &&
    output?.pending_confirmation &&
    output?.preview
  ) {
    return <ConfirmationCard part={part} />;
  }

  // Render an "applied" success card
  if (isMutation && part.state === "output-available" && output?.applied) {
    return <AppliedCard preview={output.preview} message={output.message} />;
  }

  return (
    <Tool defaultOpen={false}>
      <ToolHeader type={part.type} state={part.state} />
      <ToolContent>
        <ToolInput input={part.input} />
        <ToolOutput
          output={
            output ? (
              <pre className="text-xs">{JSON.stringify(output, null, 2)}</pre>
            ) : null
          }
          errorText={part.errorText}
        />
      </ToolContent>
    </Tool>
  );
}

function AppliedCard({ preview, message }: { preview: any; message?: string }) {
  const p = preview || {};
  return (
    <div className="my-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
      <div className="font-medium text-emerald-700 dark:text-emerald-400">✓ {message || "Change applied"}</div>
      {p.action === "create" && (
        <div className="mt-1 text-xs text-muted-foreground">
          Created {p.entity} {p.id ? `· ${String(p.id).slice(0, 8)}…` : ""}
        </div>
      )}
      {p.action === "update" && p.diff && (
        <ul className="mt-1 text-xs text-muted-foreground space-y-0.5">
          {Object.entries(p.diff as Record<string, { from: any; to: any }>).map(([k, v]) => (
            <li key={k}>
              <span className="font-mono">{k}</span>:{" "}
              <span className="line-through">{String(v.from ?? "—")}</span> →{" "}
              <span className="text-foreground font-medium">{String(v.to)}</span>
            </li>
          ))}
        </ul>
      )}
      {p.action === "archive" && (
        <div className="mt-1 text-xs text-muted-foreground">Archived {p.label}</div>
      )}
      {!p.action && p.from_status !== undefined && (
        <div className="mt-1 text-xs text-muted-foreground">
          {p.label} • <span className="line-through">{p.from_status}</span> →{" "}
          <span className="font-medium text-foreground">{p.to_status}</span>
        </div>
      )}
    </div>
  );
}

function ConfirmationCard({ part }: { part: any }) {
  const p = part.output.preview;
  const noChange = !!p.no_change;
  const action: string = p.action ?? "status";
  const headerLabel =
    action === "create"
      ? `Create ${p.entity}`
      : action === "update"
        ? `Update ${p.entity ?? "record"}`
        : action === "archive"
          ? `Archive ${p.entity ?? "record"}`
          : "Status change";

  return (
    <div className="my-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      <div className="flex items-center gap-2">
        <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-500/40 text-[10px] uppercase">
          Dry-run · {headerLabel}
        </Badge>
      </div>

      <div className="mt-2 text-sm">
        {p.label && <div className="font-medium">{p.label}</div>}
        <div className="text-xs text-muted-foreground mt-0.5">
          {p.table}
          {p.id ? ` · ${String(p.id).slice(0, 8)}…` : ""}
        </div>

        {/* status update */}
        {!p.action && p.to_status !== undefined && (
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="rounded bg-muted px-1.5 py-0.5">{p.from_status ?? "—"}</span>
            <ArrowRight className="h-3 w-3 text-muted-foreground" />
            <span className="rounded bg-primary/10 text-primary px-1.5 py-0.5 font-medium">
              {p.to_status}
            </span>
          </div>
        )}

        {/* create */}
        {p.action === "create" && p.data && (
          <ul className="mt-2 text-xs space-y-0.5">
            {Object.entries(p.data as Record<string, any>).map(([k, v]) => (
              <li key={k}>
                <span className="font-mono text-muted-foreground">{k}</span>:{" "}
                <span className="font-medium">{String(v ?? "")}</span>
              </li>
            ))}
          </ul>
        )}

        {/* update diff */}
        {p.action === "update" && p.diff && (
          <ul className="mt-2 text-xs space-y-0.5">
            {Object.entries(p.diff as Record<string, { from: any; to: any }>).map(([k, v]) => (
              <li key={k}>
                <span className="font-mono text-muted-foreground">{k}</span>:{" "}
                <span className="line-through">{String(v.from ?? "—")}</span> →{" "}
                <span className="font-medium">{String(v.to)}</span>
              </li>
            ))}
          </ul>
        )}

        {p.rejected_fields?.length > 0 && (
          <div className="mt-2 text-[11px] text-amber-700">
            Ignored unknown fields: {p.rejected_fields.join(", ")}
          </div>
        )}
      </div>

      {noChange ? (
        <p className="mt-2 text-xs text-muted-foreground">No effective change — nothing to apply.</p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Reply <span className="font-mono">apply</span> to confirm, or{" "}
          <span className="font-mono">cancel</span> to abort.
        </p>
      )}
    </div>
  );
}
