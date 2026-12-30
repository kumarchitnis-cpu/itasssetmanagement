import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Pencil, UserPlus, Search, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { VendorDialog } from "@/components/VendorDialog";
import { findBestVendorMatch } from "@/lib/vendorMatch";
import { resolveCountry } from "@/lib/countries";

type SortKey = "vendor_name" | "contact_person" | "contact_email" | "contact_phone" | "city";

export default function Vendors() {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<any | null>(null);
  const [prefill, setPrefill] = useState<Record<string, string> | null>(null);
  const [prefillWarnings, setPrefillWarnings] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("vendor_name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { data: vendors, refetch } = useQuery({
    queryKey: ["vendors"],
    queryFn: async () => {
      const { data } = await supabase
        .from("vendors")
        .select("*")
        .order("created_at", { ascending: false });
      return data || [];
    },
  });

  // Vendor names referenced by invoices (OCR / free-text)
  const { data: invoiceVendorNames } = useQuery({
    queryKey: ["invoice-vendor-names"],
    queryFn: async () => {
      const { data } = await supabase
        .from("invoices")
        .select("vendor_name")
        .not("vendor_name", "is", null);
      return (data || []).map((r) => r.vendor_name as string).filter(Boolean);
    },
  });

  // POs with their vendor record (used both for detection and for address prefill)
  const { data: poRows } = useQuery({
    queryKey: ["po-rows-with-vendor"],
    queryFn: async () => {
      const { data } = await supabase
        .from("purchase_orders")
        .select("id, billing_address, shipping_address, purchase_date, created_at, vendor_id, vendors(vendor_name)")
        .order("purchase_date", { ascending: false });
      return data || [];
    },
  });

  const poVendorNames = useMemo(
    () =>
      (poRows || [])
        .map((r: any) => r.vendors?.vendor_name as string | null)
        .filter(Boolean) as string[],
    [poRows],
  );

  // Build a clustered, deduped list across invoice + PO sources, using fuzzy matching
  const detected = useMemo(() => {
    if (!vendors) return [] as { name: string; invoiceCount: number; poCount: number }[];
    type Cluster = { name: string; invoiceCount: number; poCount: number };
    const clusters: Cluster[] = [];

    const addName = (raw: string, source: "invoice" | "po") => {
      const trimmed = raw.trim();
      if (!trimmed) return;
      // Skip if matches an existing vendor
      if (findBestVendorMatch(trimmed, vendors)) return;
      // Try to merge into an existing cluster via fuzzy match
      const clusterVendors = clusters.map((c, i) => ({ id: String(i), vendor_name: c.name }));
      const match = findBestVendorMatch(trimmed, clusterVendors);
      if (match) {
        const idx = Number(match.id);
        if (source === "invoice") clusters[idx].invoiceCount++;
        else clusters[idx].poCount++;
        return;
      }
      clusters.push({
        name: trimmed,
        invoiceCount: source === "invoice" ? 1 : 0,
        poCount: source === "po" ? 1 : 0,
      });
    };

    (invoiceVendorNames || []).forEach((n) => addName(n, "invoice"));
    (poVendorNames || []).forEach((n) => addName(n, "po"));

    return clusters.sort(
      (a, b) => (b.invoiceCount + b.poCount) - (a.invoiceCount + a.poCount),
    );
  }, [invoiceVendorNames, poVendorNames, vendors]);

  const detectedFromInvoices = detected.filter((d) => d.invoiceCount > 0);
  const detectedFromPOs = detected.filter((d) => d.poCount > 0);

  const filteredVendors = useMemo(() => {
    const list = vendors || [];
    const q = search.trim().toLowerCase();
    const filtered = q
      ? list.filter((v: any) =>
          [v.vendor_name, v.contact_person, v.contact_email, v.contact_phone, v.city]
            .some((f) => (f || "").toString().toLowerCase().includes(q)),
        )
      : list;
    const sorted = [...filtered].sort((a: any, b: any) => {
      const av = (a[sortKey] || "").toString().toLowerCase();
      const bv = (b[sortKey] || "").toString().toLowerCase();
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [vendors, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredVendors.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [page, currentPage]);
  const pagedVendors = filteredVendors.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const openCreate = () => {
    setEditingVendor(null);
    setPrefill(null);
    setPrefillWarnings([]);
    setIsDialogOpen(true);
  };

  const openEdit = (vendor: any) => {
    setEditingVendor(vendor);
    setPrefill(null);
    setPrefillWarnings([]);
    setIsDialogOpen(true);
  };

  // Try to parse a single-line address into structured fields. Returns parsed
  // values plus a list of human-readable warnings when the parse is uncertain.
  const parseAddress = (
    raw?: string | null,
  ): { values: Record<string, string>; warnings: string[] } => {
    const out: Record<string, string> = {};
    const warnings: string[] = [];
    if (!raw) return { values: out, warnings };
    const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length <= 1) {
      out.address_line1 = raw.trim();
      warnings.push(
        "Couldn't split the PO address into city/state/zip — please review and fill them in manually.",
      );
      return { values: out, warnings };
    }

    // Detect a trailing country segment (e.g. "USA", "United States", "India").
    const lastResolved = resolveCountry(parts[parts.length - 1]);
    if (lastResolved) {
      out.country = lastResolved;
      parts.pop();
    } else {
      // Sometimes the country is appended to the state/zip segment (e.g. "CA 94016 USA").
      const tailTokens = parts[parts.length - 1].split(/\s+/);
      for (let take = Math.min(3, tailTokens.length - 1); take >= 1; take--) {
        const candidate = tailTokens.slice(-take).join(" ");
        const resolved = resolveCountry(candidate);
        if (resolved) {
          out.country = resolved;
          parts[parts.length - 1] = tailTokens.slice(0, -take).join(" ").trim();
          if (!parts[parts.length - 1]) parts.pop();
          break;
        }
      }
      if (!out.country) {
        warnings.push("Couldn't detect a country in the PO address — please select one.");
      }
    }

    if (parts.length === 0) {
      return { values: out, warnings };
    }
    out.address_line1 = parts[0];
    if (parts.length >= 3) out.address_line2 = parts.slice(1, parts.length - 2).join(", ");
    const tail = parts.slice(-Math.min(2, parts.length));
    if (tail.length === 2) {
      out.city = tail[0];
      const stateZip = tail[1] || "";
      const zipMatch = stateZip.match(/(\d{4,10}|[A-Za-z0-9]{3,4}\s?[A-Za-z0-9]{3,4})/);
      if (zipMatch) {
        out.zip_code = zipMatch[1].trim();
        out.state = stateZip.replace(zipMatch[1], "").trim();
      } else {
        out.state = stateZip;
        warnings.push("Couldn't detect a zip/postal code in the PO address — please verify.");
      }
    } else if (parts.length === 1 && !out.address_line1) {
      out.address_line1 = parts[0];
    }
    // Sanity checks
    if (out.city && /\d/.test(out.city)) {
      warnings.push(`Detected city "${out.city}" contains digits — please verify.`);
    }
    if (out.state && /\d/.test(out.state.replace(out.zip_code || "", ""))) {
      warnings.push(`Detected state "${out.state}" looks unusual — please verify.`);
    }
    if (parts.length > 5) {
      warnings.push("PO address has many segments — fields may be misaligned.");
    }
    return { values: out, warnings };
  };

  const openCreateFromDetected = (name: string) => {
    setEditingVendor(null);
    const matchingPOs = (poRows || []).filter((r: any) => {
      const vn = r.vendors?.vendor_name as string | undefined;
      if (!vn) return false;
      return findBestVendorMatch(name, [{ id: "x", vendor_name: vn }]) !== null
        || findBestVendorMatch(vn, [{ id: "x", vendor_name: name }]) !== null;
    });
    // Sort by purchase_date desc (fallback to created_at), prefer POs that
    // actually have an address so prefill is useful.
    const sorted = [...matchingPOs].sort((a: any, b: any) => {
      const da = new Date(a.purchase_date || a.created_at || 0).getTime();
      const db = new Date(b.purchase_date || b.created_at || 0).getTime();
      return db - da;
    });
    const poMatch =
      sorted.find((r: any) => r.billing_address || r.shipping_address) || sorted[0];
    const addrSource = poMatch?.billing_address || poMatch?.shipping_address || null;
    const { values, warnings } = parseAddress(addrSource);
    setPrefill({ vendor_name: name, ...values });
    setPrefillWarnings(warnings);
    setIsDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Vendors</h1>
          <p className="text-muted-foreground">Manage your vendor information</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4 mr-2" />
          Add Vendor
        </Button>
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name, email, phone, city..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Rows:</span>
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
              <SelectTrigger className="w-20"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[10, 25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-border">
              <tr className="text-left">
                {([
                  ["vendor_name", "Vendor Name"],
                  ["contact_person", "Contact Person"],
                  ["contact_email", "Email"],
                  ["contact_phone", "Phone"],
                  ["city", "City"],
                ] as [SortKey, string][]).map(([key, label]) => {
                  const active = sortKey === key;
                  const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
                  return (
                    <th key={key} className="pb-3 text-sm font-medium text-muted-foreground">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-foreground"
                        onClick={() => {
                          if (active) setSortDir(sortDir === "asc" ? "desc" : "asc");
                          else { setSortKey(key); setSortDir("asc"); }
                          setPage(1);
                        }}
                      >
                        {label}
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    </th>
                  );
                })}
                <th className="pb-3 text-sm font-medium text-muted-foreground text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagedVendors.map((vendor) => (
                <tr key={vendor.id} className="hover:bg-muted/50">
                  <td className="py-3 text-sm font-medium">
                    <Link to={`/vendors/${vendor.id}`} className="text-primary hover:underline">
                      {vendor.vendor_name}
                    </Link>
                  </td>
                  <td className="py-3 text-sm">{vendor.contact_person || "N/A"}</td>
                  <td className="py-3 text-sm">{vendor.contact_email || "N/A"}</td>
                  <td className="py-3 text-sm">{vendor.contact_phone || "N/A"}</td>
                  <td className="py-3 text-sm">{vendor.city || "N/A"}</td>
                  <td className="py-3 text-sm text-right">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(vendor)}>
                      <Pencil className="w-4 h-4 mr-1" /> Edit
                    </Button>
                  </td>
                </tr>
              ))}
              {pagedVendors.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    {search ? "No vendors match your search." : "No vendors yet. Click \"Add Vendor\" to create one."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between text-sm">
          <p className="text-muted-foreground">
            {filteredVendors.length === 0
              ? "0 results"
              : `Showing ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, filteredVendors.length)} of ${filteredVendors.length}`}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
              Previous
            </Button>
            <span className="text-muted-foreground">Page {currentPage} of {totalPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
              Next
            </Button>
          </div>
        </div>
      </Card>


      {detectedFromInvoices.length > 0 && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">Detected from Invoices</h2>
              <p className="text-sm text-muted-foreground">
                These vendor names appear on invoices but aren't in your vendors list yet.
              </p>
            </div>
            <Badge variant="outline">{detectedFromInvoices.length}</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-border">
                <tr className="text-left">
                  <th className="pb-3 text-sm font-medium text-muted-foreground">Vendor Name (from invoice)</th>
                  <th className="pb-3 text-sm font-medium text-muted-foreground">Mentions</th>
                  <th className="pb-3 text-sm font-medium text-muted-foreground text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {detectedFromInvoices.map((d) => (
                  <tr key={`inv-${d.name}`} className="hover:bg-muted/50">
                    <td className="py-3 text-sm font-medium">{d.name}</td>
                    <td className="py-3 text-sm">{d.invoiceCount}</td>
                    <td className="py-3 text-sm text-right">
                      <Button variant="outline" size="sm" onClick={() => openCreateFromDetected(d.name)}>
                        <UserPlus className="w-4 h-4 mr-1" /> Add as Vendor
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {detectedFromPOs.length > 0 && (
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold">Detected from Purchase Orders</h2>
              <p className="text-sm text-muted-foreground">
                Vendor names referenced by purchase orders but missing from your vendors list.
              </p>
            </div>
            <Badge variant="outline">{detectedFromPOs.length}</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-border">
                <tr className="text-left">
                  <th className="pb-3 text-sm font-medium text-muted-foreground">Vendor Name (from PO)</th>
                  <th className="pb-3 text-sm font-medium text-muted-foreground">Mentions</th>
                  <th className="pb-3 text-sm font-medium text-muted-foreground text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {detectedFromPOs.map((d) => (
                  <tr key={`po-${d.name}`} className="hover:bg-muted/50">
                    <td className="py-3 text-sm font-medium">{d.name}</td>
                    <td className="py-3 text-sm">{d.poCount}</td>
                    <td className="py-3 text-sm text-right">
                      <Button variant="outline" size="sm" onClick={() => openCreateFromDetected(d.name)}>
                        <UserPlus className="w-4 h-4 mr-1" /> Add as Vendor
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <VendorDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSuccess={refetch}
        vendor={editingVendor}
        prefill={prefill}
        prefillWarnings={prefillWarnings}
      />
    </div>
  );
}
