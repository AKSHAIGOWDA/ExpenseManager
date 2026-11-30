import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, extractErrorMessage, jsonResponse } from "../_shared/utils.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const expectedSecret = Deno.env.get("BOOTSTRAP_ADMIN_SECRET");
    const providedSecret = req.headers.get("x-bootstrap-secret");
    if (!expectedSecret || providedSecret !== expectedSecret) {
      return jsonResponse({ error: "Unauthorized bootstrap request" }, 401);
    }

    const { email, password, full_name, upi_id } = await req.json();
    if (!email || !password || !full_name || String(password).length < 8) {
      return jsonResponse({ error: "Valid email, full_name, and password (8+ chars) are required" }, 400);
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: existingAdmins, error: checkErr } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .limit(1);

    if (checkErr) throw checkErr;
    if (existingAdmins && existingAdmins.length > 0) {
      return jsonResponse({ error: "Admin already bootstrapped. Use invitations for new users." }, 409);
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password: String(password),
      email_confirm: true,
      user_metadata: { full_name: String(full_name).trim() },
    });

    if (createErr || !created.user) {
      return jsonResponse({ error: createErr?.message ?? "Failed to create admin user" }, 400);
    }

    const { error: profileErr } = await supabaseAdmin.from("profiles").insert({
      id: created.user.id,
      email: normalizedEmail,
      full_name: String(full_name).trim(),
      upi_id: upi_id ? String(upi_id).trim() : null,
      role: "admin",
      is_active: true,
    });

    if (profileErr) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw profileErr;
    }

    return jsonResponse({ ok: true, user_id: created.user.id, email: normalizedEmail }, 201);
  } catch (err) {
    return jsonResponse({ error: extractErrorMessage(err) }, 500);
  }
});
