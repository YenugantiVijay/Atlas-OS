BEGIN;
-- Website customer identity does not grant product access or weaken workspace MFA.
CREATE FUNCTION atlas_private.website_account_session_current()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE sid uuid; uid uuid:=auth.uid();
BEGIN
 IF uid IS NULL OR coalesce(auth.jwt()->>'aal','') NOT IN ('aal1','aal2') THEN RETURN false; END IF;
 BEGIN sid:=(auth.jwt()->>'session_id')::uuid;
 EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 IF sid IS NULL THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
 WHERE s.id=sid AND s.user_id=uid AND u.email_confirmed_at IS NOT NULL
 AND s.created_at>statement_timestamp()-interval '24 hours' AND s.created_at<=statement_timestamp()
 AND (s.not_after IS NULL OR s.not_after>statement_timestamp()));
END; $$;
REVOKE ALL ON FUNCTION atlas_private.website_account_session_current() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.website_account_session_current() TO authenticated,authenticator;
CREATE OR REPLACE FUNCTION public.atlas_account_request(p_action text,p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); result jsonb; product_id text:=p_data->>'product'; changed integer;
BEGIN
 IF actor IS NULL OR NOT atlas_private.website_account_session_current() OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=actor AND email_confirmed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'A verified email and current website account session are required.' USING ERRCODE='42501';
 END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>8000 THEN RAISE EXCEPTION 'Invalid account request' USING ERRCODE='22023'; END IF;
 IF p_action='overview' THEN
  SELECT jsonb_build_object('profile',coalesce((SELECT jsonb_build_object('display_name',display_name,'company_name',company_name,'activity_consent',activity_consent) FROM atlas_private.customer_profiles WHERE user_id=actor),'{"display_name":"","company_name":"","activity_consent":false}'::jsonb),
   'workspaces',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT o.id,o.name,w.product,m.role,s.status,s.plan_tier,s.trial_ends_at,s.current_period_ends_at,CASE WHEN public.can_read_organization_data(o.id) THEN atlas_private.atlas_portal_access(o.id,w.product,'workspace')->'portals' ELSE '[]'::jsonb END portals
    FROM public.memberships m JOIN public.organizations o ON o.id=m.organization_id
    JOIN atlas_private.workspace_products w ON w.organization_id=o.id
    LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
    WHERE m.user_id=actor AND m.is_active ORDER BY o.name,o.id LIMIT 100
   )x),'[]'::jsonb),
   'reports',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT id,subject,status,client_update,created_at FROM atlas_private.client_support_tickets WHERE author_id=actor ORDER BY created_at DESC,id LIMIT 30
   )x),'[]'::jsonb),
   'enquiries',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT id,product,plan,billing,kind,note,status,created_at FROM atlas_private.customer_enquiries WHERE user_id=actor ORDER BY created_at DESC,id LIMIT 50
   )x),'[]'::jsonb)) INTO result;
  RETURN result;
 ELSIF p_action='profile' THEN
  IF p_data-ARRAY['display_name','company_name','activity_consent']<>'{}'::jsonb OR jsonb_typeof(p_data->'activity_consent') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid profile fields' USING ERRCODE='22023'; END IF;
  INSERT INTO atlas_private.customer_profiles(user_id,display_name,company_name,activity_consent)
   VALUES(actor,trim(coalesce(p_data->>'display_name','')),trim(coalesce(p_data->>'company_name','')),(p_data->>'activity_consent')::boolean)
   ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,company_name=excluded.company_name,activity_consent=excluded.activity_consent,updated_at=now();
  IF NOT (p_data->>'activity_consent')::boolean THEN DELETE FROM atlas_private.customer_activity WHERE user_id=actor; END IF;
  RETURN '{"saved":true}'::jsonb;
 ELSIF p_action='enquiry' THEN
  IF p_data-ARRAY['id','product','plan','billing','kind','note']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid enquiry fields' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,701));
  SELECT jsonb_build_object('id',id,'saved',true) INTO result FROM atlas_private.customer_enquiries WHERE id=(p_data->>'id')::uuid AND user_id=actor;
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF (SELECT count(*) FROM atlas_private.customer_enquiries WHERE user_id=actor AND created_at>now()-interval '1 day')>=10 THEN RAISE EXCEPTION 'Daily enquiry limit reached. Please try tomorrow.' USING ERRCODE='54000'; END IF;
  INSERT INTO atlas_private.customer_enquiries(id,user_id,product,plan,billing,kind,note)
   VALUES((p_data->>'id')::uuid,actor,product_id,p_data->>'plan',p_data->>'billing',p_data->>'kind',trim(coalesce(p_data->>'note',''))) RETURNING jsonb_build_object('id',id,'saved',true) INTO result;
  RETURN result;
 ELSIF p_action='support' THEN
  IF p_data-ARRAY['id','subject','body']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid support fields' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,701));
  IF EXISTS(SELECT 1 FROM atlas_private.client_support_tickets WHERE id=(p_data->>'id')::uuid AND author_id=actor) THEN RETURN '{"saved":true}'::jsonb; END IF;
  IF (SELECT count(*) FROM atlas_private.client_support_tickets WHERE author_id=actor AND created_at>now()-interval '1 hour')>=10 THEN RAISE EXCEPTION 'Support request limit reached. Please try later.' USING ERRCODE='54000'; END IF;
  INSERT INTO atlas_private.client_support_tickets(id,author_id,source,contact_email,company,area,subject,body)
   SELECT (p_data->>'id')::uuid,actor,'website',u.email,coalesce(p.company_name,''),'account',trim(p_data->>'subject'),trim(p_data->>'body')
   FROM auth.users u LEFT JOIN atlas_private.customer_profiles p ON p.user_id=u.id WHERE u.id=actor;
  RETURN '{"saved":true}'::jsonb;
 ELSIF p_action='activity' THEN
  IF p_data-ARRAY['product','event']<>'{}'::jsonb OR NOT EXISTS(SELECT 1 FROM unnest(ARRAY['company','stationery','computer-hardware','furniture','fmcg','pharmacy','grocery','school','electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution']) p WHERE p=product_id) THEN RAISE EXCEPTION 'Invalid activity fields' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,701));
  -- Reading or appending activity enforces a rolling 30-day visibility window.
  DELETE FROM atlas_private.customer_activity WHERE user_id=actor AND created_at<now()-interval '30 days';
  IF EXISTS(SELECT 1 FROM atlas_private.customer_profiles WHERE user_id=actor AND activity_consent)
   AND (SELECT count(*) FROM atlas_private.customer_activity WHERE user_id=actor AND created_at>now()-interval '1 day')<50 THEN
   INSERT INTO atlas_private.customer_activity(user_id,product,event) VALUES(actor,product_id,p_data->>'event');
  END IF;
  RETURN '{"accepted":true}'::jsonb;
 ELSE RAISE EXCEPTION 'Unknown account action' USING ERRCODE='22023'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.require_workspace_aal2()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF auth.role()='authenticated' THEN
  -- Exact PostgREST RPC path only. The RPC independently checks identity, email and session.
  IF current_setting('request.path',true)='/rpc/atlas_account_request' THEN
   IF NOT atlas_private.website_account_session_current() THEN
    RAISE EXCEPTION 'A verified email and current website account session are required.' USING ERRCODE='42501';
   END IF;
   RETURN;
  END IF;
  IF coalesce(auth.jwt()->>'aal','')<>'aal2' THEN
   RAISE EXCEPTION 'Authenticator verification required' USING ERRCODE='42501';
  END IF;
  IF NOT atlas_private.daily_session_current() THEN
   RAISE EXCEPTION 'Your 24-hour session has ended. Sign in again and verify your authenticator.' USING ERRCODE='PT401';
  END IF;
 END IF;
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
