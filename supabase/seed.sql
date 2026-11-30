-- supabase/seed.sql
-- Development & testing seed data ONLY.
-- Do NOT run in production with real users; use admin-bootstrap + invite links in production.

-- Note: In local Supabase (`supabase db reset`), auth.users rows can be seeded for testing
-- or created via the admin-bootstrap Edge Function.
-- This script leaves production tables clean and documents how to seed a local test group.
SELECT 'Seed file ready for local development testing.' AS status;
