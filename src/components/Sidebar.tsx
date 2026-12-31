import { useEffect, useState, createContext, useContext } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { 
  LayoutDashboard, 
  Building2, 
  ShoppingCart, 
  FileText, 
  Package, 
  FileCheck, 
  FileX, 
  CreditCard, 
  Trash2,
  LogOut,
  Users,
  UserPlus,
  Archive,
  ClipboardList,
  BarChart3,
  PanelLeftClose,
  PanelLeft,
  Ticket,
  Sparkles,
  BookOpen,
  ClipboardCheck,
  FileSearch,
  Warehouse,
  ArrowLeftRight,
  KeyRound,
  ShieldCheck,
  Wrench,
  Bell,
  Settings as SettingsIcon,
  FileStack,
  FileSignature,
  Truck,
  PiggyBank,
  Boxes,
  History,
  Library,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { UserRoleBadge } from "./UserRoleBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// Context for sidebar collapsed state
const SidebarContext = createContext<{ collapsed: boolean; toggle: () => void }>({ collapsed: false, toggle: () => {} });
export const useSidebarCollapse = () => useContext(SidebarContext);

export function SidebarCollapseProvider({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("sidebar-collapsed") === "true"; } catch { return false; }
  });
  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem("sidebar-collapsed", String(next)); } catch {}
      return next;
    });
  };
  return <SidebarContext.Provider value={{ collapsed, toggle }}>{children}</SidebarContext.Provider>;
}

import { useUserRole, canAccess, type AppRole } from "@/hooks/useUserRole";
import { useBranding } from "@/hooks/useBranding";
import { allowedRolesFor, MGR, ADMIN_ONLY } from "@/lib/permissions";

type MenuItem = {
  icon: typeof LayoutDashboard;
  label: string;
  path: string;
  /** Roles that may access. Derived from routePermissions if omitted. */
  roles?: readonly AppRole[];
};

export const menuItems: MenuItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", path: "/" },
  { icon: Sparkles, label: "AI Assistant", path: "/assistant" },
  { icon: Users, label: "User Management", path: "/user-management", roles: ADMIN_ONLY },
  { icon: Building2, label: "Vendors", path: "/vendors", roles: MGR },
  { icon: UserPlus, label: "Vendor Onboarding", path: "/vendor-onboarding" },
  { icon: ShieldCheck, label: "Vendor Portal", path: "/vendor-portal" },
  { icon: BarChart3, label: "Procurement", path: "/procurement-dashboard", roles: MGR },
  { icon: Library, label: "Enterprise Controls", path: "/enterprise-procurement", roles: MGR },
  { icon: ClipboardCheck, label: "Requisitions", path: "/purchase-requisitions" },
  { icon: FileStack, label: "PR Templates", path: "/pr-templates", roles: MGR },
  { icon: FileSearch, label: "RFQ", path: "/rfq", roles: MGR },
  { icon: ShoppingCart, label: "Purchase Orders", path: "/purchase-orders", roles: MGR },
  { icon: FileText, label: "Invoices", path: "/invoices", roles: MGR },
  { icon: Package, label: "Assets", path: "/assets" },
  { icon: Users, label: "Emp Asset Mgmt", path: "/employee-assets", roles: MGR },
  { icon: Warehouse, label: "Warehouses", path: "/warehouses", roles: MGR },
  { icon: ArrowLeftRight, label: "Stock Ops", path: "/stock-ops", roles: MGR },
  { icon: Boxes, label: "Inventory", path: "/inventory", roles: MGR },
  { icon: History, label: "Inventory History", path: "/inventory-history", roles: MGR },

  { icon: FileCheck, label: "GRN", path: "/grn", roles: MGR },
  { icon: FileX, label: "PRN", path: "/prn", roles: MGR },
  { icon: KeyRound, label: "Licenses", path: "/licenses", roles: MGR },
  { icon: ShieldCheck, label: "AMC", path: "/amc", roles: MGR },
  { icon: ShieldCheck, label: "Warranties", path: "/warranties", roles: MGR },

  { icon: FileSignature, label: "Contracts", path: "/contracts", roles: MGR },
  { icon: Truck, label: "Shipments", path: "/shipments", roles: MGR },
  { icon: PiggyBank, label: "Budgets", path: "/budgets", roles: MGR },
  { icon: Wrench, label: "Maintenance", path: "/maintenance", roles: MGR },
  { icon: CreditCard, label: "Payments", path: "/payments", roles: MGR },
  { icon: FileText, label: "Credit/Debit Notes", path: "/credit-debit-notes", roles: MGR },
  { icon: Trash2, label: "Write-Off", path: "/write-off", roles: MGR },
  { icon: Ticket, label: "Tickets", path: "/tickets" },
  { icon: Bell, label: "Notifications", path: "/notifications" },
  { icon: SettingsIcon, label: "Settings", path: "/settings", roles: ADMIN_ONLY },
  { icon: ShieldCheck, label: "Approval Policies", path: "/approval-policies", roles: ADMIN_ONLY },
  { icon: Users, label: "Delegations", path: "/approval-delegations" },
  { icon: Archive, label: "Deleted", path: "/deleted", roles: ADMIN_ONLY },
  { icon: ClipboardList, label: "Audit Logs", path: "/audit-logs", roles: ADMIN_ONLY },
  { icon: BookOpen, label: "Help Articles", path: "/help-articles" },
  { icon: BarChart3, label: "Reports", path: "/reports", roles: MGR },
];

/** Role→allowed-paths map, exported so route guards stay in sync with the sidebar. */
export const rolePermissions = {
  isAllowed(role: AppRole | null, path: string): boolean {
    const item = menuItems.find((m) => m.path === path);
    const roles = item?.roles ?? allowedRolesFor(path);
    return canAccess(role, roles);
  },
};



export function SidebarNav({ onNavigate, collapsed = false }: { onNavigate?: () => void; collapsed?: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { role } = useUserRole();
  const brand = useBranding();

  const visibleItems = menuItems.filter((item) => canAccess(role, item.roles));

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast({ title: "Error signing out", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Signed out successfully" });
      navigate("/auth");
    }
  };

  return (
    <div className="flex flex-col h-full text-white">
      <div className={cn("p-4", collapsed ? "px-2 text-center" : "p-6")}>
        {collapsed ? (
          brand.logoUrl ? (
            <img src={brand.logoUrl} alt={brand.appName} className="h-8 w-8 mx-auto object-contain" />
          ) : (
            <h1 className="text-lg font-bold">{brand.appName.charAt(0)}</h1>
          )
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              {brand.logoUrl && (
                <img src={brand.logoUrl} alt="" className="h-8 w-8 object-contain shrink-0" />
              )}
              <h1 className="text-xl font-bold truncate">{brand.appName}</h1>
            </div>
            <UserRoleBadge />
          </>
        )}
      </div>
      <nav className={cn("space-y-0.5 flex-1 overflow-y-auto sidebar-scroll", collapsed ? "px-1.5" : "px-3")}>
        {visibleItems.map((item) => {

          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          const linkContent = (
            <Link
              key={item.path}
              to={item.path}
              onClick={onNavigate}
              aria-label={item.label}
              style={{ color: '#ffffff' }}
              className={cn(
                "flex items-center rounded-lg text-sm font-medium transition-all duration-150",
                collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5",
                isActive
                  ? "bg-sidebar-primary shadow-sm"
                  : "hover:bg-sidebar-accent"
              )}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );

          if (collapsed) {
            return (
              <Tooltip key={item.path} delayDuration={0}>
                <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                  {item.label}
                </TooltipContent>
              </Tooltip>
            );
          }
          return linkContent;
        })}
      </nav>
      <div className={cn("border-t border-sidebar-border", collapsed ? "p-2" : "p-4")}>
        {collapsed ? (
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                style={{ color: '#f1f5f9' }}
                className="w-full hover:!bg-sidebar-accent"
                onClick={handleLogout}
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>Sign Out</TooltipContent>
          </Tooltip>
        ) : (
          <Button
            variant="ghost"
            style={{ color: '#f1f5f9' }}
            className="w-full justify-start hover:!bg-sidebar-accent"
            onClick={handleLogout}
          >
            <LogOut className="w-5 h-5 mr-3" />
            Sign Out
          </Button>
        )}
      </div>
    </div>
  );
}

/** Desktop-only fixed sidebar */
export const Sidebar = () => {
  const { collapsed, toggle } = useSidebarCollapse();

  return (
    <aside
      style={{ backgroundColor: '#0f172a' }}
      className={cn(
        "hidden lg:flex border-r border-sidebar-border flex-col sticky top-0 h-screen shrink-0 transition-[width] duration-200",
        collapsed ? "w-[60px]" : "w-64"
      )}
    >
      <div className="flex-1 min-h-0">
        <SidebarNav collapsed={collapsed} />
      </div>
      <div className={cn("border-t border-sidebar-border", collapsed ? "p-2" : "p-2 px-3")}>
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size={collapsed ? "icon" : "sm"}
              style={{ color: '#f1f5f9' }}
              className={cn(
                "hover:!bg-sidebar-accent",
                collapsed ? "w-full" : "w-full justify-start"
              )}
              onClick={toggle}
            >
              {collapsed ? <PanelLeft className="w-4 h-4" /> : (
                <>
                  <PanelLeftClose className="w-4 h-4 mr-2" />
                  Collapse
                </>
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {collapsed ? "Expand sidebar" : "Collapse sidebar"}
          </TooltipContent>
        </Tooltip>
      </div>
    </aside>
  );
};
