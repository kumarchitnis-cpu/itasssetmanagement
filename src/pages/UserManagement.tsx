import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Plus, Trash2 } from "lucide-react";
import { AddUserDialog } from "@/components/AddUserDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { refreshUserRole } from "@/hooks/useUserRole";


type AppRole = "admin" | "manager" | "user";

export default function UserManagement() {
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [addUserDialogOpen, setAddUserDialogOpen] = useState(false);

  const { data: currentUserRole, isLoading: roleLoading } = useQuery({
    queryKey: ["current-user-role"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;

      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .single();

      return data?.role;
    },
  });

  const { data: users, refetch } = useQuery({
    queryKey: ["users-with-roles"],
    queryFn: async () => {
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name, created_at");

      if (profilesError) throw profilesError;

      const { data: roles, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id, role");

      if (rolesError) throw rolesError;

      return profiles?.map((profile) => ({
        ...profile,
        role: roles?.find((r) => r.user_id === profile.id)?.role || "user",
      }));
    },
  });

  const handleRoleChange = async (userId: string, newRole: AppRole) => {
    setUpdatingUserId(userId);
    try {
      const { data, error } = await supabase.functions.invoke('update-user-role', {
        body: { userId, newRole }
      });

      if (error) {
        console.error('Edge function error:', error);
        throw error;
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      toast({ 
        title: "Role updated successfully",
        description: `User role has been changed to ${newRole}.`
      });
      refetch();
      await refreshUserRole();

    } catch (error: any) {
      toast({
        title: "Failed to update role",
        description: error.message || "An unexpected error occurred",
        variant: "destructive",
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm("Are you sure you want to delete this user? This will permanently delete the user and all associated data.")) return;

    try {
      // First delete user roles
      const { error: roleError } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", userId);
      
      if (roleError) throw roleError;

      // Then delete profile
      const { error: profileError } = await supabase
        .from("profiles")
        .delete()
        .eq("id", userId);
      
      if (profileError) throw profileError;

      toast({ title: "User deleted successfully" });
      refetch();
    } catch (error: any) {
      toast({
        title: "Failed to delete user",
        description: error.message || "An unexpected error occurred. Note: You cannot delete user accounts from the frontend. Please use the Lovable Cloud backend to manage user accounts.",
        variant: "destructive",
      });
    }
  };

  // Only admins can access user management
  if (roleLoading) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (currentUserRole !== "admin") {
    return (
      <div className="p-8">
        <Card className="p-6">
          <p className="text-muted-foreground">
            You don't have permission to access this page. Admin access required.
          </p>
        </Card>
      </div>
    );
  }

  const roleColors = {
    admin: "bg-destructive text-destructive-foreground",
    manager: "bg-primary text-primary-foreground",
    user: "bg-secondary text-secondary-foreground",
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-foreground">User Management</h1>
          <p className="text-muted-foreground">Manage user roles and permissions</p>
        </div>
        <Button onClick={() => setAddUserDialogOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> Add User
        </Button>
      </div>

      <Card className="p-6">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-border">
              <tr className="text-left">
                <th className="pb-3 text-sm font-medium text-muted-foreground">User</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Current Role</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Change Role</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Joined</th>
                <th className="pb-3 text-sm font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users?.map((user) => (
                <tr key={user.id} className="hover:bg-muted/50">
                  <td className="py-3 text-sm font-medium">
                    {user.full_name || "No name"}
                  </td>
                  <td className="py-3 text-sm">
                    <Badge className={roleColors[user.role as keyof typeof roleColors]}>
                      {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
                    </Badge>
                  </td>
                  <td className="py-3 text-sm">
                    <Select
                      value={user.role}
                      onValueChange={(value) => handleRoleChange(user.id, value as AppRole)}
                      disabled={updatingUserId === user.id}
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="manager">Manager</SelectItem>
                        <SelectItem value="user">User</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="py-3 text-sm text-muted-foreground">
                    {new Date(user.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-3 text-sm">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDeleteUser(user.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <AddUserDialog
        open={addUserDialogOpen}
        onOpenChange={setAddUserDialogOpen}
        onSuccess={refetch}
      />

      <Card className="p-6 bg-muted/50">
        <h3 className="font-semibold mb-3">Role Permissions</h3>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p><strong>Admin:</strong> Full access to all features including user management, vendors, payments</p>
          <p><strong>Manager:</strong> Can manage vendors, purchase orders, invoices, and payments</p>
          <p><strong>User:</strong> Can view assets only, no access to sensitive vendor/payment data</p>
        </div>
      </Card>
    </div>
  );
}
