-- Daily application access limit, enforced independently of browser timers.
CREATE OR REPLACE FUNCTION atlas_private.daily_session_current()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE sid uuid; uid uuid := auth.uid();
BEGIN
 IF uid IS NULL OR coalesce(auth.jwt()->>'aal','') <> 'aal2' THEN RETURN false; END IF;
 BEGIN sid := (auth.jwt()->>'session_id')::uuid;
 EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 IF sid IS NULL THEN RETURN false; END IF;
 RETURN EXISTS (
  SELECT 1 FROM auth.sessions s
  WHERE s.id=sid AND s.user_id=uid
   AND s.created_at > statement_timestamp()-interval '24 hours'
   AND s.created_at <= statement_timestamp()
   AND (s.not_after IS NULL OR s.not_after > statement_timestamp())
 );
END;
$$;
REVOKE ALL ON FUNCTION atlas_private.daily_session_current() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION atlas_private.daily_session_current() TO authenticated, authenticator;

-- Existing pre-request hook covers both raw Data API reads and SECURITY DEFINER RPCs.
CREATE OR REPLACE FUNCTION public.require_workspace_aal2()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF auth.role()='authenticated' THEN
  IF coalesce(auth.jwt()->>'aal','') <> 'aal2' THEN
   RAISE EXCEPTION 'Authenticator verification required' USING ERRCODE='42501';
  END IF;
  IF NOT atlas_private.daily_session_current() THEN
   RAISE EXCEPTION 'Your 24-hour session has ended. Sign in again and verify your authenticator.' USING ERRCODE='PT401';
  END IF;
 END IF;
END;
$$;
DO $$ BEGIN
 IF to_regclass('storage.objects') IS NOT NULL THEN
  CREATE POLICY atlas_daily_session ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
   USING ((SELECT atlas_private.daily_session_current()))
   WITH CHECK ((SELECT atlas_private.daily_session_current()));
 END IF;
END $$;
NOTIFY pgrst, 'reload schema';
