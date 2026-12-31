import { Sparkles, Send, Bot, Square, ExternalLink, Receipt, FileText, Building2, Monitor, Ticket as TicketIcon, ShoppingCart } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const META_RE = /<meta>([\s\S]*?)<\/meta>/;

type Citation = { type: string; id: string; label: string };

function parseMeta(text: string): {
  body: string;
  confidence?: "high" | "medium" | "low";
  citations?: Citation[];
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

// Renders markdown-style [label](/route) links inline as clickable chips.
const LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;
function renderBody(
  body: string,
  onNavigate: (route: string) => void,
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of body.matchAll(LINK_RE)) {
    const [full, label, href] = m;
    const start = m.index ?? 0;
    if (start > last) out.push(body.slice(last, start));
    const isInternal = href.startsWith("/");
    out.push(
      isInternal ? (
        <button
          key={`l-${i++}`}
          onClick={() => onNavigate(href)}
          className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
        >
          {label}
        </button>
      ) : (
        <a
          key={`l-${i++}`}
          href={href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
        >
          {label} <ExternalLink className="h-3 w-3" />
        </a>
      ),
    );
    last = start + full.length;
  }
  if (last < body.length) out.push(body.slice(last));
  return out;
}

export const AISearchBar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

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
          body: {
            ...body,
            id,
            messages,
            trigger,
            messageId,
            context: { route: location.pathname },
          },
        }),
      }),
    [location.pathname],
  );

  const { messages, sendMessage, status, stop, setMessages } = useChat({
    transport,
    onError: (e) => {
      toast.error(e?.message || "Assistant request failed");
    },
  });

  const isLoading = status === "submitted" || status === "streaming";

  const handleSend = async () => {
    const text = value.trim();
    if (!text || isLoading) return;
    const { data } = await supabase.auth.getSession();
    if (!data.session?.access_token) {
      toast.error("Please sign in to use the assistant.");
      return;
    }
    setValue("");
    sendMessage({ text });
  };

  const handleNavigateCitation = (route: string) => {
    setOpen(false);
    navigate(route);
  };

  // Reset chat when dialog closes
  useEffect(() => {
    if (!open) {
      setValue("");
      setMessages([]);
    }
  }, [open, setMessages]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative w-full max-w-md flex items-center gap-3 rounded-lg border border-border/60 bg-secondary/40 hover:bg-secondary/70 hover:border-primary/40 transition-colors h-9 px-3 text-left"
        aria-label="Open Search & Implement AI"
      >
        <Sparkles className="h-4 w-4 text-primary shrink-0" />
        <span className="flex-1 text-sm text-muted-foreground truncate">
          Ask across procurement, assets, and finance…
        </span>
        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground border rounded px-1.5 py-0.5 group-hover:border-primary/40">
          AI
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl p-0 gap-0 overflow-hidden border-border/60 bg-card">
          <DialogHeader className="px-5 py-4 border-b border-border/60">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Search & Implement AI
            </DialogTitle>
          </DialogHeader>

          {messages.length === 0 ? (
            <div className="px-6 py-12 flex flex-col items-center text-center">
              <div className="h-12 w-12 rounded-full bg-secondary/60 flex items-center justify-center mb-4">
                <Bot className="h-6 w-6 text-muted-foreground" />
              </div>
              <h3 className="text-base font-semibold">Ask, cite, and implement</h3>
              <p className="mt-2 text-sm text-muted-foreground max-w-md">
                Ask about any tool. I'll cite the module, score my confidence, and can
                navigate + apply changes for you.
              </p>
            </div>
          ) : (
            <ScrollArea className="max-h-[60vh]">
              <div className="px-5 py-4 space-y-4">
                {messages.map((m) => (
                  <MessageBlock
                    key={m.id}
                    message={m}
                    onNavigate={handleNavigateCitation}
                  />
                ))}
                {isLoading && (
                  <div className="px-1">
                    <Shimmer>Thinking…</Shimmer>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}

          <div className="border-t border-border/60 p-3 flex items-center gap-2">
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask across tabs, trace linked records, or navigate (e.g. 'trace invoice INV-… to its PO and payment')…"
              className="flex-1 h-10 rounded-md border border-border/60 bg-secondary/30 px-3 text-sm outline-none focus:border-primary/50 placeholder:text-muted-foreground"
              disabled={isLoading}
            />
            {isLoading ? (
              <Button size="icon" variant="secondary" onClick={() => stop()} aria-label="Stop">
                <Square className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                size="icon"
                onClick={handleSend}
                disabled={!value.trim()}
                aria-label="Send"
              >
                <Send className="h-4 w-4" />
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

function MessageBlock({
  message,
  onNavigate,
}: {
  message: UIMessage;
  onNavigate: (route: string) => void;
}) {
  const textParts = message.parts.filter((p: any) => p.type === "text") as any[];
  const fullText = textParts.map((p) => p.text).join("");

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm max-w-[85%]">
          {fullText}
        </div>
      </div>
    );
  }

  const { body, confidence, citations } = parseMeta(fullText);
  return (
    <div className="text-sm leading-relaxed whitespace-pre-wrap">
      {renderBody(body, onNavigate)}
      {(confidence || (citations && citations.length > 0)) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {confidence && (
            <Badge
              variant="outline"
              className={cn("text-[10px] uppercase tracking-wider", confidenceTone(confidence))}
            >
              {confidence} confidence
            </Badge>
          )}
          {citations?.map((c, i) => (
            <button
              key={`${c.type}-${c.id}-${i}`}
              onClick={() => onNavigate(citationRoute(c.type, c.id))}
              className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-secondary/40 hover:bg-secondary px-2 py-0.5 text-xs transition-colors"
            >
              {citationIcon(c.type)}
              <span className="truncate max-w-[180px]">{c.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
