import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, extractErrorMessage, jsonResponse, sha256Hex } from "../_shared/utils.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = await req.json();
    const { action = "preview", token, email, password, full_name, upi_id } = body;

    if (!token || typeof token !== "string") {
      return jsonResponse({ error: "Invitation token is required" }, 400);
    }

    const tokenHash = await sha256Hex(token.trim());
    const { data: inv, error: invErr } = await supabaseAdmin
      .from("invitations")
      .select("id, invite_type, group_id, email, invited_by, status, expires_at")
      .eq("token_hash", tokenHash)
      .single();

    if (invErr || !inv) {
      return jsonResponse({ error: "Invalid invitation link" }, 404);
    }

    if (inv.status !== "pending") {
      return jsonResponse({ error: `Invitation has already been ${inv.status}` }, 410);
    }

    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      await supabaseAdmin.from("invitations").update({ status: "expired" }).eq("id", inv.id);
      return jsonResponse({ error: "This invitation has expired" }, 410);
    }

    let groupName: string | null = null;
    if (inv.group_id) {
      const { data: grp } = await supabaseAdmin.from("groups").select("name").eq("id", inv.group_id).single();
      groupName = grp?.name ?? null;
    }
    const { data: inviter } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", inv.invited_by)
      .single();

    if (action === "preview") {
      return jsonResponse({
        valid: true,
        invite_type: inv.invite_type,
        group_id: inv.group_id,
        group_name: groupName,
        inviter_name: inviter?.full_name ?? "A friend",
        bound_email: inv.email,
        expires_at: inv.expires_at,
      });
    }

    // ACCEPT FLOW
    const authHeader = req.headers.get("Authorization");
    let targetUserId: string | null = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
      const { data: userData } = await supabaseAdmin.auth.getUser(jwt);
      if (userData?.user) {
        if (inv.email && userData.user.email?.toLowerCase() !== inv.email.toLowerCase()) {
          return jsonResponse({ error: "This invitation is bound to a different email address" }, 403);
        }
        targetUserId = userData.user.id;
      }
    }

    // Atomically mark invitation accepted (one-time use) before provisioning
    const { data: claimed, error: claimErr } = await supabaseAdmin
      .from("invitations")
      .update({
        status: "accepted",
        accepted_at: new Date().toISOString(),
      })
      .eq("id", inv.id)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .single();

    if (claimErr || !claimed) {
      return jsonResponse({ error: "Invitation is no longer available" }, 409);
    }

    let createdNewAccount = false;

    try {
      if (!targetUserId) {
        const normalizedEmail = (inv.email || email || "").trim().toLowerCase();
        if (!normalizedEmail || !password || String(password).length < 8 || !full_name) {
          throw new Error("Email, full name, and password (8+ characters) are required");
        }
        if (inv.email && normalizedEmail !== inv.email.toLowerCase()) {
          throw new Error("Email does not match invitation");
        }

        const { data: existingProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("email", normalizedEmail)
          .maybeSingle();

        if (existingProfile) {
          throw new Error("An account with this email already exists. Please sign in first to accept.");
        }

        const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: normalizedEmail,
          password: String(password),
          email_confirm: true,
          user_metadata: { full_name: String(full_name).trim() },
        });

        if (createErr || !created.user) {
          throw new Error(createErr?.message ?? "Failed to create account");
        }

        createdNewAccount = true;
        targetUserId = created.user.id;

        const { error: profErr } = await supabaseAdmin.from("profiles").insert({
          id: targetUserId,
          email: normalizedEmail,
          full_name: String(full_name).trim(),
          upi_id: upi_id ? String(upi_id).trim() : null,
          role: "member",
          is_active: true,
        });
        if (profErr) throw profErr;
      }

      await supabaseAdmin.from("invitations").update({ accepted_by: targetUserId }).eq("id", inv.id);

      if (inv.group_id) {
        const { error: memberErr } = await supabaseAdmin
          .from("group_members")
          .upsert(
            {
              group_id: inv.group_id,
              user_id: targetUserId,
              role: "member",
              status: "active",
              invited_by: inv.invited_by,
              joined_at: new Date().toISOString(),
              left_at: null,
            },
            { onConflict: "group_id,user_id" },
          );
        if (memberErr) throw memberErr;

        const { data: joinedProf } = await supabaseAdmin
          .from("profiles")
          .select("full_name")
          .eq("id", targetUserId)
          .single();

        const { data: act } = await supabaseAdmin
          .from("activity_logs")
          .insert({
            group_id: inv.group_id,
            actor_id: targetUserId,
            action: "member_joined",
            entity_type: "group_member",
            entity_id: targetUserId,
            metadata: { invited_by: inv.invited_by, full_name: joinedProf?.full_name },
          })
          .select("id")
          .single();

        const { data: activeMembers } = await supabaseAdmin
          .from("group_members")
          .select("user_id")
          .eq("group_id", inv.group_id)
          .eq("status", "active")
          .neq("user_id", targetUserId);

        if (activeMembers && activeMembers.length > 0) {
          await supabaseAdmin.from("notifications").insert(
            activeMembers.map((m) => ({
              user_id: m.user_id,
              group_id: inv.group_id,
              actor_id: targetUserId,
              activity_id: act?.id ?? null,
              type: "member_joined",
              title: groupName ?? "Group update",
              body: `${joinedProf?.full_name ?? "A friend"} joined ${groupName ?? "the group"}`,
            })),
          );
        }
      }

      return jsonResponse({
        ok: true,
        group_id: inv.group_id,
        group_name: groupName,
        created_new_account: createdNewAccount,
      });
    } catch (innerErr) {
      // Roll back invitation claim if user creation / membership failed
      await supabaseAdmin
        .from("invitations")
        .update({ status: "pending", accepted_at: null, accepted_by: null })
        .eq("id", inv.id);
      if (createdNewAccount && targetUserId) {
        await supabaseAdmin.auth.admin.deleteUser(targetUserId);
      }
      return jsonResponse({ error: extractErrorMessage(innerErr) }, 400);
    }
  } catch (err) {
    return jsonResponse({ error: extractErrorMessage(err) }, 500);
  }
});
