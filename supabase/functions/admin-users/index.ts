import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const cleanUsername = (value: unknown) => String(value ?? "").trim().toLowerCase();
const emailFor = (username: string) => `${username}@asha-login.invalid`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);

  // Validate the caller's JWT and Admin profile with the user's own access token.
  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await callerClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "Invalid session" }, 401);

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: profile, error: profileError } = await adminClient
    .from("profiles").select("role,is_active").eq("id", authData.user.id).maybeSingle();
  if (profileError) return json({ error: "Could not verify account permissions" }, 500);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request body" }, 400); }
  const action = String(body.action ?? "");

  // One-time conversion of the already-authenticated existing Admin account.
  // Requires both an active Admin profile and exact UID allowlisted in function secrets.
  if (action === "bootstrap") {
    const allowedUid = Deno.env.get("BOOTSTRAP_ADMIN_UID");
    const username = cleanUsername(body.username);
    if (!allowedUid || authData.user.id !== allowedUid || profile?.role !== "admin" || profile?.is_active !== true) {
      return json({ error: "Bootstrap is not authorized for this account" }, 403);
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return json({ error: "Invalid username format" }, 400);
    const { data: existing, error: lookupError } = await adminClient
      .from("username_accounts").select("auth_user_id").eq("username", username).maybeSingle();
    if (lookupError) return json({ error: "Could not verify username" }, 500);
    if (existing && existing.auth_user_id !== authData.user.id) return json({ error: "Username is already in use" }, 409);
    const { error: updateError } = await adminClient.auth.admin.updateUserById(authData.user.id, {
      email: emailFor(username), email_confirm: true,
    });
    if (updateError) return json({ error: `Could not update the existing Admin login: ${updateError.message}` }, 400);
    const { error: mapError } = await adminClient.from("username_accounts").upsert({
      username, auth_user_id: authData.user.id, updated_at: new Date().toISOString(),
    });
    if (mapError) return json({ error: `Auth email updated but username mapping failed: ${mapError.message}. Contact support before signing out.` }, 500);
    return json({ success: true, username, message: "Existing Admin account is now configured for username/password login." });
  }

  if (profile?.role !== "admin" || profile?.is_active !== true) return json({ error: "Administrator permission required" }, 403);

  if (action === "create") {
    const username = cleanUsername(body.username);
    const fullName = String(body.full_name ?? "").trim();
    const role = String(body.role ?? "viewer");
    const password = String(body.password ?? "");
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return json({ error: "Username must be 3–32 valid characters" }, 400);
    if (!fullName || fullName.length > 120) return json({ error: "Enter a valid full name" }, 400);
    if (!(["viewer", "admin"] as string[]).includes(role)) return json({ error: "Invalid role" }, 400);
    if (password.length < 10 || password.length > 128) return json({ error: "Password must be 10–128 characters" }, 400);
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: emailFor(username), password, email_confirm: true,
      user_metadata: { display_name: fullName },
    });
    if (createError || !created.user) return json({ error: createError?.message ?? "Could not create account" }, 400);
    const { error: profileInsertError } = await adminClient.from("profiles").insert({
      id: created.user.id, full_name: fullName, role, is_active: true,
    });
    if (profileInsertError) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json({ error: `Profile creation failed: ${profileInsertError.message}` }, 500);
    }
    const { error: mapInsertError } = await adminClient.from("username_accounts").insert({ username, auth_user_id: created.user.id });
    if (mapInsertError) {
      await adminClient.from("profiles").delete().eq("id", created.user.id);
      await adminClient.auth.admin.deleteUser(created.user.id);
      return json({ error: `Username mapping failed: ${mapInsertError.message}` }, 500);
    }
    return json({ success: true, username, role });
  }

  if (action === "set-active" || action === "reset-password") {
    const username = cleanUsername(body.username);
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) return json({ error: "Invalid username" }, 400);
    const { data: account, error: findError } = await adminClient.from("username_accounts")
      .select("auth_user_id").eq("username", username).maybeSingle();
    if (findError || !account) return json({ error: "Account not found" }, 404);
    if (account.auth_user_id === authData.user.id && action === "set-active" && body.is_active === false) {
      return json({ error: "You cannot deactivate your own account" }, 400);
    }
    if (action === "set-active") {
      const active = body.is_active === true;
      const { error } = await adminClient.from("profiles").update({ is_active: active }).eq("id", account.auth_user_id);
      if (error) return json({ error: error.message }, 500);
      return json({ success: true, username, is_active: active });
    }
    const password = String(body.password ?? "");
    if (password.length < 10 || password.length > 128) return json({ error: "Password must be 10–128 characters" }, 400);
    const { error } = await adminClient.auth.admin.updateUserById(account.auth_user_id, { password });
    if (error) return json({ error: error.message }, 400);
    return json({ success: true, username, password_updated: true });
  }
  return json({ error: "Unknown action" }, 400);
});
