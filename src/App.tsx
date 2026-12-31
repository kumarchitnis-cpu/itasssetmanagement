import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import Dashboard from "./pages/Dashboard";
import UserManagement from "./pages/UserManagement";
import Auth from "./pages/Auth";
import Vendors from "./pages/Vendors";
import Assets from "./pages/Assets";
import PurchaseOrders from "./pages/PurchaseOrders";
import PurchaseOrderDetail from "./pages/PurchaseOrderDetail";
import VendorDetail from "./pages/VendorDetail";
import Invoices from "./pages/Invoices";
import InvoiceDetail from "./pages/InvoiceDetail";
import AssetDetail from "./pages/AssetDetail";
import GRN from "./pages/GRN";
import PRN from "./pages/PrnPage";
import Payments from "./pages/Payments";
import CreditDebitNotes from "./pages/CreditDebitNotes";
import WriteOff from "./pages/WriteOff";
import EmployeeAssetManagement from "./pages/EmployeeAssetManagement";
import NotFound from "./pages/NotFound";
import DeletedItems from "./pages/DeletedItems";
import AuditLogs from "./pages/AuditLogs";
import Reports from "./pages/Reports";
import WarrantyReports from "./pages/WarrantyReports";
import Tickets from "./pages/Tickets";
import Assistant from "./pages/Assistant";
import HelpArticles from "./pages/HelpArticles";
import PurchaseRequisitions from "./pages/PurchaseRequisitions";
import PRTemplates from "./pages/PRTemplates";
import ProcurementDashboard from "./pages/ProcurementDashboard";
import RFQ from "./pages/RFQ";
import Warehouses from "./pages/Warehouses";
import StockOps from "./pages/StockOps";
import Inventory from "./pages/Inventory";
import InventoryHistory from "./pages/InventoryHistory";

import Licenses from "./pages/Licenses";
import Contracts from "./pages/Contracts";
import Shipments from "./pages/Shipments";
import Budgets from "./pages/Budgets";
import AMC from "./pages/AMC";
import Maintenance from "./pages/Maintenance";
import Notifications from "./pages/Notifications";
import Settings from "./pages/Settings";
import OAuthConsent from "./pages/OAuthConsent";
import ApprovalPolicies from "./pages/ApprovalPolicies";
import ApprovalDelegations from "./pages/ApprovalDelegations";
import VendorOnboarding from "./pages/VendorOnboarding";
import VendorPortal from "./pages/VendorPortal";
import VendorOnboardPublic from "./pages/VendorOnboardPublic";
import RFQQuotePublic from "./pages/RFQQuotePublic";
import Warranties from "./pages/Warranties";
import WarrantyPortalPublic from "./pages/WarrantyPortalPublic";
import EnterpriseProcurement from "./pages/EnterpriseProcurement";

import { RoleGuard } from "./components/RoleGuard";
import { allowedRolesFor, validateAccessMatrix } from "./lib/permissions";
import { menuItems } from "./components/Sidebar";
import { useEffect } from "react";
import type { AppRole } from "./hooks/useUserRole";
import { BrandingProvider } from "./hooks/useBranding";

/** Route → element. Roles are looked up from the permissions matrix. */
const ROUTES: { path: string; element: JSX.Element }[] = [
  { path: "/", element: <Dashboard /> },
  { path: "/user-management", element: <UserManagement /> },
  { path: "/vendors", element: <Vendors /> },
  { path: "/vendors/:id", element: <VendorDetail /> },
  { path: "/vendor-onboarding", element: <VendorOnboarding /> },
  { path: "/vendor-portal", element: <VendorPortal /> },
  { path: "/purchase-orders", element: <PurchaseOrders /> },
  { path: "/purchase-orders/:id", element: <PurchaseOrderDetail /> },
  { path: "/invoices", element: <Invoices /> },
  { path: "/invoices/:id", element: <InvoiceDetail /> },
  { path: "/assets", element: <Assets /> },
  { path: "/assets/:id", element: <AssetDetail /> },
  { path: "/grn", element: <GRN /> },
  { path: "/prn", element: <PRN /> },
  { path: "/payments", element: <Payments /> },
  { path: "/credit-debit-notes", element: <CreditDebitNotes /> },
  { path: "/write-off", element: <WriteOff /> },
  { path: "/employee-assets", element: <EmployeeAssetManagement /> },
  { path: "/deleted", element: <DeletedItems /> },
  { path: "/audit-logs", element: <AuditLogs /> },
  { path: "/reports", element: <Reports /> },
  { path: "/reports/warranty", element: <WarrantyReports /> },
  { path: "/tickets", element: <Tickets /> },
  { path: "/assistant", element: <Assistant /> },
  { path: "/assistant/:threadId", element: <Assistant /> },
  { path: "/help-articles", element: <HelpArticles /> },
  { path: "/purchase-requisitions", element: <PurchaseRequisitions /> },
  { path: "/requisitions", element: <Navigate to="/purchase-requisitions" replace /> },
  { path: "/pr-templates", element: <PRTemplates /> },
  { path: "/procurement-dashboard", element: <ProcurementDashboard /> },
  { path: "/rfq", element: <RFQ /> },
  { path: "/warehouses", element: <Warehouses /> },
  { path: "/stock-ops", element: <StockOps /> },
  { path: "/inventory", element: <Inventory /> },
  { path: "/inventory-history", element: <InventoryHistory /> },

  { path: "/licenses", element: <Licenses /> },
  { path: "/amc", element: <AMC /> },
  { path: "/warranties", element: <Warranties /> },

  { path: "/contracts", element: <Contracts /> },
  { path: "/shipments", element: <Shipments /> },
  { path: "/budgets", element: <Budgets /> },
  { path: "/maintenance", element: <Maintenance /> },
  { path: "/notifications", element: <Notifications /> },
  { path: "/settings", element: <Settings /> },
  { path: "/approval-policies", element: <ApprovalPolicies /> },
  { path: "/approval-delegations", element: <ApprovalDelegations /> },
  { path: "/enterprise-procurement", element: <EnterpriseProcurement /> },
];

function guard(path: string, el: JSX.Element) {
  const allow = allowedRolesFor(path);
  if (!allow || allow.length === 3) return el;
  return <RoleGuard allow={allow as readonly AppRole[]}>{el}</RoleGuard>;
}

const queryClient = new QueryClient();

function AccessMatrixValidator() {
  useEffect(() => {
    validateAccessMatrix({
      appRoutes: ROUTES.map((r) => r.path),
      sidebarPaths: menuItems.map((m) => ({ path: m.path, roles: m.roles })),
    });
  }, []);
  return null;
}






const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrandingProvider>
    <TooltipProvider>
      <AccessMatrixValidator />
      <Toaster />
      <Sonner />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
          <Route path="/onboard/:token" element={<VendorOnboardPublic />} />
          <Route path="/rfq-quote/:token" element={<RFQQuotePublic />} />
          <Route path="/warranty-portal/:token" element={<WarrantyPortalPublic />} />

          <Route
            path="/*"
            element={
              <ProtectedRoute>
                <Layout>
                  <Routes>
                    {ROUTES.map((r) => (
                      <Route key={r.path} path={r.path} element={guard(r.path, r.element)} />
                    ))}
                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Layout>
              </ProtectedRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
    </BrandingProvider>
  </QueryClientProvider>
);


export default App;
