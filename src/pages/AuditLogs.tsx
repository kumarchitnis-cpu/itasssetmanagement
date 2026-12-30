import React, { useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Shield, ChevronDown, ChevronRight, ChevronLeft, Download, FileSpreadsheet } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { toast } from "sonner";
import * as XLSX from "xlsx";

const PAGE_SIZE = 25;

const ACTION_COLORS: Record<string, string> = {
  DELETE: "destructive",
  RESTORE: "default",
  PERMANENT_DELETE: "destructive",
};

const TABLE_LABELS: Record<string, string> = {
  purchase_orders: "Purchase Order",
  vendors: "Vendor",
  invoices: "Invoice",
  assets: "Asset",
  grn: "GRN",
  prn: "PRN",
  vendor_payments: "Payment",
  asset_write_off: "Write-Off",
  employee_assets: "Employee Asset",
};

export default function AuditLogs() {
  const [actionFilter, setActionFilter] = useState("all");
  const [tableFilter, setTableFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const { data: userRole } = useQuery({
    queryKey: ["current-user-role"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id).single();
      return data?.role || "user";
    },
  });

  // Admins can now view all profiles thanks to the new RLS policy
  const { data: profileMap } = useQuery({
    queryKey: ["all-profiles-admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email");
      if (error) throw error;
      const map: Record<string, string> = {};
      (data || []).forEach((p: any) => {
        map[p.id] = p.full_name || p.email || p.id.slice(0, 8) + "…";
      });
      return map;
    },
    enabled: userRole === "admin",
  });

  // Distinct user IDs from audit logs for the filter dropdown
  const { data: auditUserIds } = useQuery({
    queryKey: ["audit-log-user-ids"],
    queryFn: async () => {
      const { data } = await supabase.from("audit_logs").select("user_id");
      return [...new Set((data || []).map((l: any) => l.user_id).filter(Boolean))] as string[];
    },
    enabled: userRole === "admin",
  });

  const { data: totalCount } = useQuery({
    queryKey: ["audit-logs-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("audit_logs")
        .select("*", { count: "exact", head: true });
      if (error) throw error;
      return count || 0;
    },
    enabled: userRole === "admin",
  });

  const { data: logs, isLoading } = useQuery({
    queryKey: ["audit-logs", page],
    queryFn: async () => {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return data;
    },
    enabled: userRole === "admin",
  });

  const getUserLabel = useCallback((userId: string | null) => {
    if (!userId) return "System";
    return profileMap?.[userId] || userId.slice(0, 8) + "…";
  }, [profileMap]);

  const filtered = (logs || []).filter((log: any) => {
    if (actionFilter !== "all" && log.action !== actionFilter) return false;
    if (tableFilter !== "all" && log.table_name !== tableFilter) return false;
    if (userFilter !== "all" && (log.user_id || "system") !== userFilter) return false;
    if (dateFrom && log.created_at < dateFrom) return false;
    if (dateTo && log.created_at > dateTo + "T23:59:59") return false;
    if (search) {
      const s = search.toLowerCase();
      if (
        !log.action.toLowerCase().includes(s) &&
        !(log.table_name || "").toLowerCase().includes(s) &&
        !(log.record_id || "").toLowerCase().includes(s) &&
        !getUserLabel(log.user_id).toLowerCase().includes(s)
      ) return false;
    }
    return true;
  });

  const uniqueActions = [...new Set((logs || []).map((l: any) => l.action))];
  const uniqueTables = [...new Set((logs || []).map((l: any) => l.table_name).filter(Boolean))];
  const totalPages = Math.ceil((totalCount || 0) / PAGE_SIZE);

  const handleFilterChange = (setter: (v: string) => void, value: string) => {
    setter(value);
    setPage(0);
  };

  const buildExportRows = useCallback(() => {
    return filtered.map((log: any) => ({
      Action: log.action,
      Table: TABLE_LABELS[log.table_name] || log.table_name || "",
      "Record ID": log.record_id || "",
      User: getUserLabel(log.user_id),
      Timestamp: log.created_at ? format(new Date(log.created_at), "yyyy-MM-dd HH:mm:ss") : "",
      "Old Data": log.old_data ? JSON.stringify(log.old_data) : "",
      "New Data": log.new_data ? JSON.stringify(log.new_data) : "",
    }));
  }, [filtered, getUserLabel]);

  const exportToCSV = useCallback(() => {
    const rows = buildExportRows();
    if (!rows.length) { toast.error("No data to export"); return; }
    const header = Object.keys(rows[0]).join(",");
    const csv = [header, ...rows.map(r => Object.values(r).map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-logs-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported successfully");
  }, [buildExportRows]);

  const exportToExcel = useCallback(() => {
    const rows = buildExportRows();
    if (!rows.length) { toast.error("No data to export"); return; }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Audit Logs");
    XLSX.writeFile(wb, `audit-logs-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
    toast.success("Excel exported successfully");
  }, [buildExportRows]);

  if (userRole !== "admin") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Shield className="h-16 w-16 text-muted-foreground" />
        <h2 className="text-2xl font-bold text-foreground">Access Denied</h2>
        <p className="text-muted-foreground">Only administrators can view audit logs.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Audit Logs</h1>
          <p className="text-muted-foreground">Track all delete, restore, and permanent delete actions</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportToCSV}>
            <Download className="h-4 w-4 mr-1.5" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportToExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-1.5" />
            Excel
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search logs..."
            value={search}
            onChange={(e) => handleFilterChange(setSearch, e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={actionFilter} onValueChange={(v) => handleFilterChange(setActionFilter, v)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="All Actions" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Actions</SelectItem>
            {uniqueActions.map((a) => (
              <SelectItem key={a} value={a}>{a}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={tableFilter} onValueChange={(v) => handleFilterChange(setTableFilter, v)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="All Tables" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Tables</SelectItem>
            {uniqueTables.map((t) => (
              <SelectItem key={t} value={t}>{TABLE_LABELS[t] || t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={userFilter} onValueChange={(v) => handleFilterChange(setUserFilter, v)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="All Users" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Users</SelectItem>
            {(auditUserIds || []).map((uid: string) => (
              <SelectItem key={uid} value={uid}>{getUserLabel(uid)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => handleFilterChange(setDateFrom, e.target.value)}
          className="w-[160px]"
          placeholder="From"
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => handleFilterChange(setDateTo, e.target.value)}
          className="w-[160px]"
          placeholder="To"
        />
        {(actionFilter !== "all" || tableFilter !== "all" || userFilter !== "all" || dateFrom || dateTo || search) && (
          <Button size="sm" variant="ghost" onClick={() => {
            setActionFilter("all");
            setTableFilter("all");
            setUserFilter("all");
            setDateFrom("");
            setDateTo("");
            setSearch("");
            setPage(0);
          }}>
            Clear Filters
          </Button>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          {filtered.length} of {totalCount ?? "..."} entries
        </span>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Action</TableHead>
              <TableHead>Table</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Record ID</TableHead>
              <TableHead>Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">Loading...</TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  No audit log entries found
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((log: any) => {
                const isExpanded = expandedIds.has(log.id);
                const hasData = log.old_data || log.new_data;
                return (
                  <React.Fragment key={log.id}>
                    <TableRow
                      className={hasData ? "cursor-pointer hover:bg-muted/50" : ""}
                      onClick={() => hasData && toggleExpand(log.id)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {hasData && (
                            isExpanded
                              ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                              : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          <Badge variant={ACTION_COLORS[log.action] as any || "secondary"}>
                            {log.action}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{TABLE_LABELS[log.table_name] || log.table_name || "—"}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {getUserLabel(log.user_id)}
                      </TableCell>
                      <TableCell className="font-mono text-xs max-w-[200px] truncate">
                        {log.record_id || "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {log.created_at ? format(new Date(log.created_at), "MMM d, yyyy h:mm:ss a") : "—"}
                      </TableCell>
                    </TableRow>
                    {isExpanded && hasData && (
                      <TableRow>
                        <TableCell colSpan={5} className="bg-muted/30 p-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {log.old_data && (
                              <div>
                                <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Old Data</p>
                                <ScrollArea className="max-h-[300px]">
                                  <pre className="text-xs bg-background rounded p-3 overflow-x-auto border">
                                    {JSON.stringify(log.old_data, null, 2)}
                                  </pre>
                                </ScrollArea>
                              </div>
                            )}
                            {log.new_data && (
                              <div>
                                <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">New Data</p>
                                <ScrollArea className="max-h-[300px]">
                                  <pre className="text-xs bg-background rounded p-3 overflow-x-auto border">
                                    {JSON.stringify(log.new_data, null, 2)}
                                  </pre>
                                </ScrollArea>
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Page {page + 1} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4 mr-1" /> Previous
            </Button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              let pageNum: number;
              if (totalPages <= 5) pageNum = i;
              else if (page < 3) pageNum = i;
              else if (page > totalPages - 4) pageNum = totalPages - 5 + i;
              else pageNum = page - 2 + i;
              return (
                <Button key={pageNum} variant={pageNum === page ? "default" : "outline"} size="sm" className="w-9" onClick={() => setPage(pageNum)}>
                  {pageNum + 1}
                </Button>
              );
            })}
            <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
