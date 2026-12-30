import { ReactNode, useState } from "react";
import { Sidebar, SidebarNav, SidebarCollapseProvider } from "./Sidebar";
import { AppBreadcrumb } from "./AppBreadcrumb";
import { UserMenu } from "./UserMenu";
import { AISearchBar } from "./AISearchBar";
import { NotificationsBell } from "./NotificationsBell";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu } from "lucide-react";

interface LayoutProps {
  children: ReactNode;
}

export const Layout = ({ children }: LayoutProps) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <SidebarCollapseProvider>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b bg-background px-4 lg:px-6">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="lg:hidden shrink-0" aria-label="Open menu">
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="p-0 w-64 bg-sidebar-background border-sidebar-border [&>button]:text-sidebar-foreground">
                  <SidebarNav onNavigate={() => setMobileOpen(false)} />
                </SheetContent>
              </Sheet>
              <AISearchBar />
            </div>
            <div className="flex items-center gap-2">
              <NotificationsBell />
              <UserMenu />
            </div>
          </header>
          <div className="px-4 lg:px-6 pt-3">
            <AppBreadcrumb />
          </div>
          <main className="flex-1 p-4 lg:p-8">
            {children}
          </main>
        </div>
      </div>
    </SidebarCollapseProvider>
  );
};
