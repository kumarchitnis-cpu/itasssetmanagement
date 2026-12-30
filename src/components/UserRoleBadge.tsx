import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";

export function UserRoleBadge() {
  const { data: userRole } = useQuery({
    queryKey: ["user-role"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;

      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .single();

      if (error) throw error;
      return data?.role || "user";
    },
  });

  if (!userRole) return null;

  const roleColors = {
    admin: "bg-destructive text-destructive-foreground",
    manager: "bg-primary text-primary-foreground",
    user: "bg-secondary text-secondary-foreground",
  };

  return (
    <Badge className={roleColors[userRole as keyof typeof roleColors] || roleColors.user}>
      {userRole.charAt(0).toUpperCase() + userRole.slice(1)}
    </Badge>
  );
}
