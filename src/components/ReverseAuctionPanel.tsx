import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Gavel, Trophy } from "lucide-react";

interface Props {
  rfq: any;
  invite?: any; // when a public vendor is bidding, contains id + invite_token
  bidToken?: string;
  vendorId?: string | null;
  bidderName?: string;
  bidderEmail?: string;
  readOnly?: boolean;
}

export function ReverseAuctionPanel({ rfq, invite, bidToken, vendorId, bidderName, bidderEmail, readOnly }: Props) {
  const [bids, setBids] = useState<any[]>([]);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const now = new Date();
  const start = rfq.auction_start_at ? new Date(rfq.auction_start_at) : null;
  const end = rfq.auction_end_at ? new Date(rfq.auction_end_at) : null;
  const isLive = rfq.is_reverse_auction && start && end && now >= start && now <= end;
  const isEnded = rfq.is_reverse_auction && end && now > end;

  useEffect(() => {
    if (!rfq?.id) return;
    (async () => {
      const { data } = await supabase
        .from("rfq_bids" as any)
        .select("*")
        .eq("rfq_id", rfq.id)
        .order("bid_amount", { ascending: true })
        .limit(50);
      setBids((data as any[]) || []);
    })();

    const channel = supabase
      .channel(`rfq-bids-${rfq.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "rfq_bids", filter: `rfq_id=eq.${rfq.id}` }, (payload) => {
        setBids((prev) => {
          const next = [...prev, payload.new as any];
          return next.sort((a, b) => Number(a.bid_amount) - Number(b.bid_amount)).slice(0, 50);
        });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [rfq?.id]);

  const currentLow = bids.length ? Number(bids[0].bid_amount) : null;
  const decrement = Number(rfq.min_decrement || 0);
  const minAllowed = currentLow ? currentLow - Math.max(decrement, 0.01) : null;

  const placeBid = async () => {
    const n = Number(amount);
    if (!n || n <= 0) { toast({ title: "Enter a valid amount", variant: "destructive" }); return; }
    if (minAllowed !== null && n > minAllowed) {
      toast({ title: "Bid too high", description: `Must be ≤ ₹${minAllowed.toLocaleString()} (decrement ₹${decrement}).`, variant: "destructive" });
      return;
    }
    if (!isLive) { toast({ title: "Auction not live", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const { error } = await supabase.from("rfq_bids" as any).insert({
        rfq_id: rfq.id,
        rfq_vendor_id: invite?.id || null,
        vendor_id: vendorId || invite?.vendor_id || null,
        bid_amount: n,
        bidder_name: bidderName || invite?.submitted_by_name || null,
        bidder_email: bidderEmail || invite?.invite_email || null,
        bid_token: bidToken || invite?.invite_token || null,
      });
      if (error) throw error;
      setAmount("");
      toast({ title: "Bid submitted" });
    } catch (e: any) {
      toast({ title: "Bid failed", description: e.message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  if (!rfq.is_reverse_auction) return null;

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gavel className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-semibold">Reverse Auction</h2>
        </div>
        <Badge variant={isLive ? "default" : isEnded ? "secondary" : "outline"}>
          {isLive ? "Live" : isEnded ? "Ended" : "Scheduled"}
        </Badge>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        <div><div className="text-muted-foreground text-xs">Starts</div><div>{start ? start.toLocaleString() : "—"}</div></div>
        <div><div className="text-muted-foreground text-xs">Ends</div><div>{end ? end.toLocaleString() : "—"}</div></div>
        <div><div className="text-muted-foreground text-xs">Min decrement</div><div>₹{decrement.toLocaleString()}</div></div>
        <div><div className="text-muted-foreground text-xs">Bids</div><div>{bids.length}</div></div>
      </div>

      <div className="border rounded">
        <div className="p-2 bg-muted/40 text-xs font-medium flex items-center gap-2">
          <Trophy className="w-3 h-3" /> Leaderboard (lowest wins)
        </div>
        <ul className="divide-y max-h-56 overflow-y-auto">
          {bids.slice(0, 10).map((b, i) => (
            <li key={b.id} className="p-2 flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <Badge variant={i === 0 ? "default" : "outline"}>#{i + 1}</Badge>
                <span className="text-muted-foreground">{b.bidder_name ? `${(b.bidder_name || "").slice(0,1)}***` : "Vendor"}</span>
              </span>
              <span className="font-mono">₹{Number(b.bid_amount).toLocaleString()}</span>
            </li>
          ))}
          {!bids.length && <li className="p-3 text-center text-muted-foreground text-sm">No bids yet</li>}
        </ul>
      </div>

      {!readOnly && isLive && (
        <div className="grid md:grid-cols-[1fr_auto] gap-2 items-end">
          <div>
            <Label>Your bid (₹) {minAllowed !== null && <span className="text-xs text-muted-foreground">— must be ≤ ₹{minAllowed.toLocaleString()}</span>}</Label>
            <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Enter lower amount" />
          </div>
          <Button onClick={placeBid} disabled={busy || !amount}>{busy ? "Placing…" : "Place bid"}</Button>
        </div>
      )}
    </Card>
  );
}
