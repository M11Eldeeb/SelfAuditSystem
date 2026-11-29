"use server";

import { redirect } from "next/navigation";
import { getCurrentUser, homePathFor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type ChangePasswordState = { error?: string; success?: string } | undefined;

export async function changePassword(
  _prev: ChangePasswordState,
  formData: FormData
): Promise<ChangePasswordState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not signed in." };
  if (user.viewedBy) return { error: "You are viewing as another user - the password is not changed." };

  const newPassword = String(formData.get("new_password") ?? "");
  const confirmPassword = String(formData.get("confirm_password") ?? "");

  if (newPassword.length < 8) {
    return { error: "New password must be at least 8 characters." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "Passwords don't match." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) return { error: error.message };
  // The first password (a new account, or after the welcome e-mail): straight on to the person's Home page.
  if (user.must_change_password) {
    await createAdminClient().from("self_audit_users").update({ must_change_password: false }).eq("id", user.id);
    redirect(homePathFor(user.role));
  }

  return { success: "Password updated." };
}
