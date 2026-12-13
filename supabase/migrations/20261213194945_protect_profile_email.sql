-- Restrict direct client email reads without rewriting profile data or RLS.
-- Browser callers select user_id/username or active_title; server access is unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE SELECT (email) ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  user_id, username, display_name, is_admin, created_at, updated_at, role,
  alpha_ribbon_awarded, daily_care_completed_at, timezone, intro_seen,
  intro_cutscene_completed, hatchery_initialized, active_title,
  starter_cleanup_affected, starter_cleanup_notice_seen,
  avatar_customization, default_avatar_customization
) ON public.profiles TO anon, authenticated;
DO $$ BEGIN
  IF has_column_privilege('authenticated','public.profiles','email','SELECT')
    OR has_column_privilege('anon','public.profiles','email','SELECT') THEN
    RAISE EXCEPTION 'Profile email remains readable through inherited grants';
  END IF;
  IF NOT has_column_privilege('service_role','public.profiles','email','SELECT') THEN
    RAISE EXCEPTION 'Server profile access must be preserved';
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
