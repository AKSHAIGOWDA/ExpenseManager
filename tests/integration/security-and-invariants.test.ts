import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

function readAllFiles(dir: string, exts: string[]): Array<{ file: string; content: string }> {
  const results: Array<{ file: string; content: string }> = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...readAllFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push({ file: full, content: fs.readFileSync(full, "utf8") });
    }
  }
  return results;
}

describe("Security, RLS & Financial Transaction Invariants", () => {
  it("never exposes SUPABASE_SERVICE_ROLE_KEY in frontend source code", () => {
    const srcFiles = readAllFiles(path.join(ROOT, "src"), [".ts", ".tsx"]);
    for (const { file, content } of srcFiles) {
      expect(content, `Service role reference found in ${file}`).not.toMatch(
        /SERVICE_ROLE_KEY/i,
      );
    }
  });

  it("enables Row Level Security on all 10 application tables and revokes direct financial writes", () => {
    const rlsSql = fs.readFileSync(
      path.join(ROOT, "supabase/migrations/0002_rls_policies.sql"),
      "utf8",
    );

    const requiredTables = [
      "profiles",
      "groups",
      "group_members",
      "invitations",
      "expenses",
      "expense_splits",
      "expense_comments",
      "settlements",
      "activity_logs",
      "notifications",
    ];

    for (const table of requiredTables) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
    }

    expect(rlsSql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.expenses FROM authenticated");
    expect(rlsSql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.settlements FROM authenticated");
    expect(rlsSql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.group_members FROM authenticated");
    expect(rlsSql).toContain("public.is_active_group_member");
  });

  it("enforces idempotency, optimistic concurrency, and sum invariants in financial RPCs", () => {
    const rpcSql = fs.readFileSync(
      path.join(ROOT, "supabase/migrations/0003_financial_rpcs.sql"),
      "utf8",
    );

    // Idempotency via client_request_id for offline sync / duplicate prevention
    expect(rpcSql).toContain("WHERE client_request_id = p_client_request_id");

    // Optimistic concurrency & row locking for concurrent updates
    expect(rpcSql).toContain("FOR UPDATE");
    expect(rpcSql).toContain("v_old.version <> p_expected_version");

    // Exact split sum check in DB transaction
    expect(rpcSql).toContain("IF v_split_sum <> p_amount_paise THEN");

    // Soft deletion & settlement reversal instead of destroying financial history
    expect(rpcSql).toContain("SET deleted_at = now()");
    expect(rpcSql).toContain("SET status = 'cancelled'");
  });

  it("disables unrestricted public signups in Supabase config", () => {
    const cfg = fs.readFileSync(path.join(ROOT, "supabase/config.toml"), "utf8");
    expect(cfg).toContain("enable_signup = false");
  });
});
