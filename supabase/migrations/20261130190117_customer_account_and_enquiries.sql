BEGIN;
-- Customer relationship data never grants a workspace, role or subscription.
CREATE TABLE atlas_private.customer_profiles (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 display_name text NOT NULL DEFAULT '' CHECK(length(display_name)<=100),
 company_name text NOT NULL DEFAULT '' CHECK(length(company_name)<=160),
 activity_consent boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE atlas_private.customer_enquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 product text NOT NULL CHECK(product IN ('company','stationery','computer-hardware','furniture','fmcg','pharmacy','grocery','school','electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution')),
 plan text NOT NULL CHECK(plan IN ('starter','professional','enterprise-network','people-quote')),
 billing text NOT NULL CHECK(billing IN ('monthly','yearly')),
 kind text NOT NULL CHECK(kind IN ('interested','quote','demo')),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','quoted','closed')),
 owner_note text NOT NULL DEFAULT '' CHECK(length(owner_note)<=1000),
 follow_up date,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((product='company')=(plan='people-quote'))
);
CREATE INDEX customer_enquiries_user_time ON atlas_private.customer_enquiries(user_id,created_at DESC);
CREATE INDEX customer_enquiries_queue ON atlas_private.customer_enquiries(status,created_at DESC);
CREATE TABLE atlas_private.customer_activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 product text NOT NULL CHECK(length(product)<=40),
 event text NOT NULL CHECK(event IN ('product_view','plan_compare')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_activity_user_time ON atlas_private.customer_activity(user_id,created_at DESC);
ALTER TABLE atlas_private.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.customer_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.customer_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.customer_profiles,atlas_private.customer_enquiries,atlas_private.customer_activity FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.atlas_account_request(p_action text,p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); result jsonb; product_id text:=p_data->>'product'; changed integer;
BEGIN
 IF actor IS NULL OR NOT atlas_private.daily_session_current() OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=actor AND email_confirmed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'A verified account and current authenticator session are required.' USING ERRCODE='42501';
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

CREATE FUNCTION public.atlas_enquiry_pipeline(p_action text,p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; changed integer;
BEGIN
 IF NOT atlas_private.owner_console_gate() OR NOT atlas_private.daily_session_current() THEN RAISE EXCEPTION 'Private owner access required' USING ERRCODE='42501'; END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>8000 THEN RAISE EXCEPTION 'Invalid pipeline request' USING ERRCODE='22023'; END IF;
 IF p_action='list' THEN
  IF p_data-ARRAY['offset','status']<>'{}'::jsonb OR coalesce((p_data->>'offset')::integer,0) NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Invalid pagination' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (
   SELECT e.*,u.email,p.display_name,p.company_name,
    coalesce((SELECT jsonb_agg(jsonb_build_object('product',a.product,'event',a.event,'count',a.count)) FROM (
     SELECT product,event,count(*) count FROM atlas_private.customer_activity WHERE user_id=e.user_id AND created_at>now()-interval '30 days'
     AND p.activity_consent GROUP BY product,event ORDER BY product,event LIMIT 36)a),'[]'::jsonb) activity
   FROM atlas_private.customer_enquiries e JOIN auth.users u ON u.id=e.user_id LEFT JOIN atlas_private.customer_profiles p ON p.user_id=e.user_id
   WHERE nullif(p_data->>'status','') IS NULL OR e.status=p_data->>'status'
   ORDER BY e.created_at DESC,e.id LIMIT 25 OFFSET coalesce((p_data->>'offset')::integer,0)
  )x; RETURN result;
 ELSIF p_action='update' THEN
  IF p_data-ARRAY['id','updated_at','status','owner_note','follow_up']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid pipeline fields' USING ERRCODE='22023'; END IF;
  UPDATE atlas_private.customer_enquiries SET status=p_data->>'status',owner_note=coalesce(p_data->>'owner_note',''),follow_up=nullif(p_data->>'follow_up','')::date,updated_at=clock_timestamp()
   WHERE id=(p_data->>'id')::uuid AND updated_at=(p_data->>'updated_at')::timestamptz;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>1 THEN RAISE EXCEPTION 'This enquiry changed. Refresh before saving.' USING ERRCODE='40001'; END IF;
  INSERT INTO atlas_private.owner_console_events(actor_id,action,entity_id,details) VALUES(auth.uid(),'enquiry_follow_up',(p_data->>'id')::uuid,jsonb_build_object('status',p_data->>'status'));
  RETURN '{"saved":true}'::jsonb;
 ELSE RAISE EXCEPTION 'Unknown pipeline action' USING ERRCODE='22023'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.atlas_account_request(text,jsonb),public.atlas_enquiry_pipeline(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.atlas_account_request(text,jsonb),public.atlas_enquiry_pipeline(text,jsonb) TO authenticated;
COMMIT;
