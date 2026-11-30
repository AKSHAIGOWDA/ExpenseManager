import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, extractErrorMessage, generateInviteToken, jsonResponse, sha256Hex } from "../_shared/utils.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
    if (userErr || !userData.user) {
      return jsonResponse({ error: "Invalid session" }, 401);
    }

    const caller = userData.user;
    const { invite_type, group_id, email, expires_in_hours = 72, app_origin } = await req.json();

    if (invite_type !== "platform" && invite_type !== "group") {
      return jsonResponse({ error: "invite_type must be 'platform' or 'group'" }, 400);
    }

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, role, full_name")
      .eq("id", caller.id)
      .single();

    if (!profile) {
      return jsonResponse({ error: "Profile not found" }, 403);
    }

    if (invite_type === "platform") {
      if (profile.role !== "admin") {
        return jsonResponse({ error: "Only administrators can issue platform-level invitations" }, 403);
      }
    } else {
      if (!group_id) {
        return jsonResponse({ error: "group_id is required for group invitations" }, 400);
      }

      const { data: membership } = await supabaseAdmin
        .from("group_members")
        .select("role, status")
        .eq("group_id", group_id)
        .eq("user_id", caller.id)
        .single();

      if (!membership || membership.status !== "active" || !["creator", "admin"].includes(membership.role)) {
        return jsonResponse({ error: "Only group creators or authorized group admins can invite friends" }, 403);
      }
    }

    const rawToken = generateInviteToken();
    const tokenHash = await sha256Hex(rawToken);
    const clampedHours = Math.min(Math.max(Number(expires_in_hours) || 72, 1), 168);
    const expiresAt = new Date(Date.now() + clampedHours * 3600 * 1000).toISOString();
    const normalizedEmail = email ? String(email).trim().toLowerCase() : null;

    const { data: invitation, error: insertErr } = await supabaseAdmin
      .from("invitations")
      .insert({
        invite_type,
        group_id: invite_type === "group" ? group_id : null,
        email: normalizedEmail,
        token_hash: tokenHash,
        invited_by: caller.id,
        status: "pending",
        expires_at: expiresAt,
      })
      .select("*")
      .single();

    if (insertErr) throw insertErr;

    if (group_id) {
      await supabaseAdmin.from("activity_logs").insert({
        group_id,
        actor_id: caller.id,
        action: "invite_created",
        entity_type: "invitation",
        entity_id: invitation.id,
        metadata: { email: normalizedEmail, expires_at: expiresAt },
      });
    }

    const origin = (app_origin || Deno.env.get("APP_URL") || "http://localhost:5173").replace(/\/$/, "");
    const inviteUrl = `${origin}/invite/${rawToken}`;

    return jsonResponse({ invitation, invite_url: inviteUrl }, 201);
  } catch (err) {
    return jsonResponse({ error: extractErrorMessage(err) }, 500);
  }
});
