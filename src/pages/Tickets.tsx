import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Ticket } from "lucide-react";
import { format } from "date-fns";
import { TicketDialog } from "@/components/TicketDialog";
import { TicketDetailDialog } from "@/components/TicketDetailDialog";
import { toast } from "@/hooks/use-toast";
import { TablePagination } from "@/components/TablePagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

const STATUS_COLORS: Record<string, string> = {
  Open: "bg-yellow-100 text-yellow-800",
  "In Progress": "bg-blue-100 text-blue-800",
  Closed: "bg-green-100 text-green-800",
};

const PRIORITY_COLORS: Record<string, string> = {
  Low: "bg-muted text-muted-foreground",
  Medium: "bg-yellow-100 text-yellow-800",
  High: "bg-orange-100 text-orange-800",
  Critical: "bg-red-100 text-red-800",
};

export default function Tickets() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const queryClient = useQueryClient();

  const { data: tickets, isLoading } = useQuery({
    queryKey: ["tickets", statusFilter, search, page],
    queryFn: async () => {
      let query = supabase
        .from("tickets")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1);

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter as any);
      }
      if (search) {
        query = query.or(
          `ticket_number.ilike.%${search}%,employee_name.ilike.%${search}%,employee_id.ilike.%${search}%`
        );
      }
      const { data, error, count } = await query;
      if (error) throw error;
      return { data: data || [], count: count || 0 };
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from("tickets")
        .update({ status } as any)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      toast({ title: "Ticket status updated" });
    },
  });

  const totalPages = Math.ceil((tickets?.count || 0) / pageSize);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Tickets</h1>
          <p className="text-muted-foreground">IT Support Ticket Management</p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="w-4 h-4 mr-2" /> New Ticket
        </Button>
      </div>

      <div className="flex gap-4 items-center">
        <Input
          placeholder="Search by ticket #, employee name or ID..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="max-w-sm"
        />
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="Open">Open</SelectItem>
            <SelectItem value="In Progress">In Progress</SelectItem>
            <SelectItem value="Closed">Closed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-border bg-muted/50">
              <tr className="text-left">
                <th className="p-3 text-sm font-medium text-muted-foreground">Ticket #</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Type</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Employee</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Department</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Priority</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Status</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Created</th>
                <th className="p-3 text-sm font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Loading...</td></tr>
              ) : !tickets?.data.length ? (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No tickets found</td></tr>
              ) : (
                tickets.data.map((ticket: any) => (
                  <tr key={ticket.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => setSelectedTicket(ticket)}>
                    <td className="p-3 text-sm font-mono font-medium">{ticket.ticket_number}</td>
                    <td className="p-3 text-sm">{ticket.ticket_type}</td>
                    <td className="p-3 text-sm">
                      <div>{ticket.employee_name}</div>
                      <div className="text-xs text-muted-foreground">{ticket.employee_id}</div>
                    </td>
                    <td className="p-3 text-sm">{ticket.department || "—"}</td>
                    <td className="p-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${PRIORITY_COLORS[ticket.priority]}`}>
                        {ticket.priority}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[ticket.status]}`}>
                        {ticket.status}
                      </span>
                    </td>
                    <td className="p-3 text-sm text-muted-foreground">
                      {ticket.created_at ? format(new Date(ticket.created_at), "MMM d, yyyy") : "—"}
                    </td>
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      {ticket.status !== "Closed" && (
                        <Select
                          value={ticket.status}
                          onValueChange={(v) => updateStatus.mutate({ id: ticket.id, status: v })}
                        >
                          <SelectTrigger className="h-8 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Open">Open</SelectItem>
                            <SelectItem value="In Progress">In Progress</SelectItem>
                            <SelectItem value="Closed">Closed</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {totalPages > 1 && (
        <TablePagination
          currentPage={page}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={tickets?.count || 0}
          onPageChange={setPage}
          onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
        />
      )}

      <TicketDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      <TicketDetailDialog
        ticket={selectedTicket}
        open={!!selectedTicket}
        onOpenChange={(open) => { if (!open) setSelectedTicket(null); }}
      />
    </div>
  );
}
