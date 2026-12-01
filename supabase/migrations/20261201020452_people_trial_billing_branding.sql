BEGIN;
ALTER TABLE atlas_private.atlas_plan_purchases DROP CONSTRAINT atlas_plan_purchases_product_check;
ALTER TABLE atlas_private.atlas_plan_purchases ADD CONSTRAINT atlas_plan_purchases_product_check CHECK(product IN ('starter','professional','enterprise_network','people_orbit'));
CREATE TABLE atlas_private.people_trials (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id),
 company_key text NOT NULL UNIQUE, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 started_by uuid NOT NULL REFERENCES auth.users(id)
);
CREATE TABLE atlas_private.people_orders (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id),
 requested_by uuid NOT NULL REFERENCES auth.users(id), cycle text NOT NULL CHECK(cycle IN ('monthly','yearly','lifetime')),
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 status text NOT NULL DEFAULT 'awaiting_payment' CHECK(status IN ('awaiting_payment','submitted','approved','rejected')),
 payment_reference text CHECK(length(payment_reference) BETWEEN 3 AND 100),
 verified_by uuid REFERENCES auth.users(id), verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((cycle='monthly' AND amount=799) OR (cycle='yearly' AND amount=7990) OR (cycle='lifetime' AND amount=29990))
);
CREATE UNIQUE INDEX people_verified_payment_reference ON atlas_private.people_orders(lower(payment_reference)) WHERE status='approved';
CREATE INDEX people_orders_org ON atlas_private.people_orders(organization_id,created_at DESC);
CREATE INDEX people_orders_status ON atlas_private.people_orders(status,created_at DESC);
ALTER TABLE atlas_private.people_trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.people_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.people_trials,atlas_private.people_orders FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.people_commerce(p_org uuid,p_action text,p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; start_time timestamptz:=now(); finish_time timestamptz; identity_key text; order_id uuid; term text; charge numeric;
BEGIN
 IF NOT atlas_private.daily_session_current() OR NOT public.workspace_has_product(p_org,'company') OR NOT public.user_has_org_role(p_org,'owner','admin') THEN RAISE EXCEPTION 'Company owner/admin and current authenticator required' USING ERRCODE='42501'; END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>220000 THEN RAISE EXCEPTION 'Invalid company request' USING ERRCODE='22023'; END IF;
 IF p_action='status' THEN
  SELECT jsonb_build_object('trial',(SELECT jsonb_build_object('startsAt',starts_at,'endsAt',ends_at) FROM atlas_private.people_trials WHERE organization_id=p_org),
  'subscription',(SELECT jsonb_build_object('status',status,'endsAt',CASE WHEN current_period_ends_at='infinity'::timestamptz THEN NULL ELSE current_period_ends_at END,'lifetime',current_period_ends_at='infinity'::timestamptz,'trialEndsAt',trial_ends_at) FROM public.organization_subscriptions WHERE organization_id=p_org),
  'brandingAllowed',EXISTS(SELECT 1 FROM atlas_private.people_orders WHERE organization_id=p_org AND status='approved') AND EXISTS(SELECT 1 FROM public.organization_subscriptions WHERE organization_id=p_org AND status='active' AND current_period_ends_at>now()),
  'orders',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,cycle,amount,status,payment_reference,created_at FROM atlas_private.people_orders WHERE organization_id=p_org ORDER BY created_at DESC LIMIT 25)x),'[]'::jsonb)) INTO result; RETURN result;
 ELSIF p_action='trial' THEN
  IF p_data<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid trial fields' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(731022,1);
  IF EXISTS(SELECT 1 FROM atlas_private.people_trials WHERE organization_id=p_org) THEN RETURN '{"saved":true}'::jsonb; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organization_eligibility WHERE organization_id=p_org AND status='approved') OR NOT EXISTS(SELECT 1 FROM public.organization_subscriptions WHERE organization_id=p_org AND status IN ('trialing','expired') AND current_period_starts_at IS NULL) OR EXISTS(SELECT 1 FROM atlas_private.people_orders WHERE organization_id=p_org AND status='approved') THEN RAISE EXCEPTION 'Trial requires an approved company without an active paid subscription' USING ERRCODE='42501'; END IF;
  SELECT encode(sha256(convert_to(upper(pan),'UTF8')),'hex') INTO identity_key FROM public.organizations WHERE id=p_org AND pan IS NOT NULL AND pan~'^[A-Z]{5}[0-9]{4}[A-Z]$';
  IF identity_key IS NULL OR EXISTS(SELECT 1 FROM atlas_private.people_trials WHERE company_key=identity_key) THEN RAISE EXCEPTION 'A trial has already been used for this company or company verification is missing' USING ERRCODE='42501'; END IF;
  finish_time:=((start_time AT TIME ZONE 'Asia/Kolkata')+interval '2 months') AT TIME ZONE 'Asia/Kolkata';
  INSERT INTO atlas_private.people_trials VALUES(p_org,identity_key,start_time,finish_time,auth.uid());
  UPDATE public.organization_subscriptions SET status='trialing',plan_tier='professional',trial_started_at=start_time,trial_ends_at=finish_time,grace_period_ends_at=NULL,updated_at=clock_timestamp() WHERE organization_id=p_org;
  INSERT INTO atlas_private.owner_console_events(actor_id,action,entity_id,details) VALUES(auth.uid(),'people_trial_started',p_org,'{}');
  RETURN '{"saved":true}'::jsonb;
 ELSIF p_action='order' THEN
  IF p_data-ARRAY['id','cycle']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid order fields' USING ERRCODE='22023'; END IF;
  order_id:=(p_data->>'id')::uuid; term:=p_data->>'cycle'; charge:=CASE term WHEN 'monthly' THEN 799 WHEN 'yearly' THEN 7990 WHEN 'lifetime' THEN 29990 END;
  IF charge IS NULL OR order_id IS NULL THEN RAISE EXCEPTION 'Choose a valid People plan' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text,702));
  IF EXISTS(SELECT 1 FROM atlas_private.people_orders WHERE id=order_id AND organization_id=p_org AND cycle=term) THEN RETURN jsonb_build_object('id',order_id); END IF;
  IF EXISTS(SELECT 1 FROM public.organization_subscriptions WHERE organization_id=p_org AND status='active' AND current_period_ends_at='infinity'::timestamptz) THEN RAISE EXCEPTION 'Lifetime access is already active' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM atlas_private.people_orders WHERE organization_id=p_org AND created_at>now()-interval '1 day')>=5 THEN RAISE EXCEPTION 'Daily order limit reached' USING ERRCODE='54000'; END IF;
  INSERT INTO atlas_private.people_orders(id,organization_id,requested_by,cycle,amount) VALUES(order_id,p_org,auth.uid(),term,charge);
  RETURN jsonb_build_object('id',order_id);
 ELSIF p_action='payment' THEN
  IF p_data-ARRAY['id','reference']<>'{}'::jsonb OR coalesce(length(trim(p_data->>'reference')),0) NOT BETWEEN 3 AND 100 THEN RAISE EXCEPTION 'Enter a valid payment reference' USING ERRCODE='22023'; END IF;
  UPDATE atlas_private.people_orders SET payment_reference=trim(p_data->>'reference'),status='submitted',updated_at=clock_timestamp() WHERE id=(p_data->>'id')::uuid AND organization_id=p_org AND status IN ('awaiting_payment','rejected');
  IF NOT FOUND THEN RAISE EXCEPTION 'Order cannot be changed' USING ERRCODE='42501'; END IF;
  RETURN '{"saved":true}'::jsonb;
 ELSIF p_action='branding' THEN
  IF p_data-ARRAY['name','logo','email','phone','address']<>'{}'::jsonb OR length(trim(p_data->>'name')) NOT BETWEEN 2 AND 100 OR length(coalesce(p_data->>'email',''))>120 OR length(coalesce(p_data->>'phone',''))>30 OR length(coalesce(p_data->>'address',''))>300 THEN RAISE EXCEPTION 'Invalid company details' USING ERRCODE='22023'; END IF;
  UPDATE public.organizations SET name=trim(p_data->>'name'),logo_url=nullif(p_data->>'logo',''),email=nullif(p_data->>'email',''),phone=nullif(p_data->>'phone',''),address_line1=nullif(p_data->>'address',''),updated_at=clock_timestamp() WHERE id=p_org;
  RETURN '{"saved":true}'::jsonb;
 ELSE RAISE EXCEPTION 'Unknown company request' USING ERRCODE='22023'; END IF;
END; $$;

CREATE FUNCTION public.people_payment_review(p_action text,p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE selected atlas_private.people_orders%ROWTYPE; previous public.organization_subscriptions%ROWTYPE; result jsonb; finish_time timestamptz;
BEGIN
 IF NOT atlas_private.daily_session_current() OR NOT atlas_private.owner_console_gate() THEN RAISE EXCEPTION 'Private owner verification required' USING ERRCODE='42501'; END IF;
 IF p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR length(p_data::text)>4000 THEN RAISE EXCEPTION 'Invalid payment review' USING ERRCODE='22023'; END IF;
 IF p_action='list' THEN
  IF p_data-ARRAY['offset']<>'{}'::jsonb OR coalesce((p_data->>'offset')::integer,0) NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (SELECT p.*,o.name FROM atlas_private.people_orders p JOIN public.organizations o ON o.id=p.organization_id WHERE p.status='submitted' ORDER BY p.created_at,p.id LIMIT 25 OFFSET coalesce((p_data->>'offset')::integer,0))x; RETURN result;
 ELSIF p_action='approve' OR p_action='reject' THEN
  IF p_data-ARRAY['id','updated_at','confirmed','received_amount','paid_on']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid review fields' USING ERRCODE='22023'; END IF;
  SELECT * INTO selected FROM atlas_private.people_orders WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR selected.status<>'submitted' OR selected.updated_at IS DISTINCT FROM (p_data->>'updated_at')::timestamptz THEN RAISE EXCEPTION 'Payment changed. Refresh the queue.' USING ERRCODE='40001'; END IF;
  IF p_action='reject' THEN UPDATE atlas_private.people_orders SET status='rejected',updated_at=clock_timestamp() WHERE id=selected.id; RETURN '{"saved":true}'::jsonb; END IF;
  IF (p_data->>'paid_on')::date IS NULL OR (p_data->>'paid_on')::date>(now() AT TIME ZONE 'Asia/Kolkata')::date OR (p_data->>'paid_on')::date<(now() AT TIME ZONE 'Asia/Kolkata')::date-90 THEN RAISE EXCEPTION 'Enter the actual settled payment date within the last 90 days' USING ERRCODE='22023'; END IF;
  IF coalesce((p_data->>'confirmed')::boolean,false)<>true OR (p_data->>'received_amount')::numeric IS DISTINCT FROM selected.amount THEN RAISE EXCEPTION 'Confirm the exact settled amount from your bank before activating' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM atlas_private.workspace_products WHERE organization_id=selected.organization_id AND product='company') OR NOT EXISTS(SELECT 1 FROM public.organization_eligibility WHERE organization_id=selected.organization_id AND status='approved') THEN RAISE EXCEPTION 'Approved company workspace required' USING ERRCODE='42501'; END IF;
  SELECT * INTO previous FROM public.organization_subscriptions WHERE organization_id=selected.organization_id FOR UPDATE;
  IF NOT FOUND OR previous.current_period_ends_at='infinity'::timestamptz THEN RAISE EXCEPTION 'Company has no subscription or lifetime is already active' USING ERRCODE='22023'; END IF;
  finish_time:=CASE WHEN selected.cycle='lifetime' THEN 'infinity'::timestamptz ELSE ((greatest(now(),CASE WHEN previous.status='active' THEN previous.current_period_ends_at WHEN previous.status='trialing' THEN previous.trial_ends_at END) AT TIME ZONE 'Asia/Kolkata')+CASE WHEN selected.cycle='yearly' THEN interval '1 year' ELSE interval '1 month' END) AT TIME ZONE 'Asia/Kolkata' END;
  UPDATE atlas_private.people_orders SET status='approved',verified_by=auth.uid(),verified_at=now(),updated_at=clock_timestamp() WHERE id=selected.id;
  INSERT INTO atlas_private.atlas_plan_purchases(organization_id,product,amount,paid_on,payment_reference,recorded_by) VALUES(selected.organization_id,'people_orbit',selected.amount,(p_data->>'paid_on')::date,selected.payment_reference,auth.uid());
  UPDATE public.organization_subscriptions SET status='active',plan_tier='professional',current_period_starts_at=now(),current_period_ends_at=finish_time,grace_period_ends_at=NULL,updated_at=clock_timestamp() WHERE organization_id=selected.organization_id;
  INSERT INTO atlas_private.owner_console_events(actor_id,action,entity_id,details) VALUES(auth.uid(),'people_payment_verified',selected.id,jsonb_build_object('organization_id',selected.organization_id,'cycle',selected.cycle));
  RETURN '{"saved":true}'::jsonb;
 ELSE RAISE EXCEPTION 'Unknown payment review action' USING ERRCODE='22023'; END IF;
END; $$;

CREATE FUNCTION atlas_private.people_branding_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM atlas_private.workspace_products WHERE organization_id=NEW.id AND product='company') AND ROW(NEW.name,NEW.logo_url,NEW.email,NEW.phone,NEW.address_line1) IS DISTINCT FROM ROW(OLD.name,OLD.logo_url,OLD.email,OLD.phone,OLD.address_line1) THEN
  IF NOT EXISTS(SELECT 1 FROM atlas_private.people_orders WHERE organization_id=NEW.id AND status='approved') OR NOT EXISTS(SELECT 1 FROM public.organization_subscriptions WHERE organization_id=NEW.id AND status='active' AND current_period_ends_at>now()) THEN RAISE EXCEPTION 'Company branding unlocks after verified payment' USING ERRCODE='42501'; END IF;
  IF NEW.logo_url IS NOT NULL AND (length(NEW.logo_url)>200000 OR NEW.logo_url !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$') THEN RAISE EXCEPTION 'Use a small PNG, JPEG or WebP logo; remote URLs and SVG are not accepted' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER people_branding_guard BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION atlas_private.people_branding_guard();
REVOKE ALL ON FUNCTION atlas_private.people_branding_guard() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.people_commerce(uuid,text,jsonb),public.people_payment_review(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.people_commerce(uuid,text,jsonb),public.people_payment_review(text,jsonb) TO authenticated;
CREATE FUNCTION atlas_private.people_staff_scope_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM atlas_private.workspace_products WHERE organization_id=NEW.organization_id AND product='company') THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text,703));
  IF (SELECT count(*) FROM public.staff_profiles WHERE organization_id=NEW.organization_id AND id<>NEW.id)>=25 THEN RAISE EXCEPTION 'People Orbit includes up to 25 staff records. Request a reviewed larger-team agreement.' USING ERRCODE='54000'; END IF;
 END IF; RETURN NEW;
END; $$;
CREATE TRIGGER people_staff_scope_guard BEFORE INSERT OR UPDATE OF organization_id ON public.staff_profiles FOR EACH ROW EXECUTE FUNCTION atlas_private.people_staff_scope_guard();
REVOKE ALL ON FUNCTION atlas_private.people_staff_scope_guard() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
