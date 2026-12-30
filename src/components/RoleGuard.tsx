import { Navigate, useLocation } from "react-router-dom";
import { useUserRole, canAccess, type AppRole } from "@/hooks/useUserRole";
import { toast } from "@/hooks/use-toast";
import { useEffect, useRef } from "react";

/**
 * Wraps a route element and redirects users without permission.
 * When the user's role is unknown at first render, waits for it.
 */
export function RoleGuard({
  allow,
  children,
}: {
  allow: readonly AppRole[];
  children: React.ReactNode;
}) {
  const { role, loading } = useUserRole();
  const location = useLocation();
  const notified = useRef(false);

  const allowed = canAccess(role, allow);

  useEffect(() => {
    if (!loading && !allowed && !notified.current) {
      notified.current = true;
      toast({
        title: "Access denied",
        description: "You don't have permission to view that page.",
        variant: "destructive",
      });
    }
  }, [loading, allowed]);

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
      </div>
    );
  }
  if (!allowed) return <Navigate to="/" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}
