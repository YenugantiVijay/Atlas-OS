BEGIN;
-- Narrow capabilities supplement membership roles; salary access remains owner/admin only.
CREATE TABLE atlas_private.people_grants(organization_id uuid NOT NULL REFERENCES public.organizations(id),user_id uuid NOT NULL,capability text NOT NULL CHECK(capability IN ('hr','team_lead')),active boolean NOT NULL DEFAULT true,PRIMARY KEY(organization_id,user_id,capability),FOREIGN KEY(organization_id,user_id) REFERENCES public.memberships(organization_id,user_id));
CREATE TABLE atlas_private.staff_teams(organization_id uuid NOT NULL,lead_id uuid NOT NULL,staff_id uuid NOT NULL,PRIMARY KEY(organization_id,lead_id,staff_id),FOREIGN KEY(organization_id,lead_id) REFERENCES public.memberships(organization_id,user_id),FOREIGN KEY(organization_id,staff_id) REFERENCES public.staff_profiles(organization_id,id));
CREATE TABLE atlas_private.people_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,organization_id uuid NOT NULL,actor uuid NOT NULL,action text NOT NULL,subject uuid,note text,recorded_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX people_audit_org ON atlas_private.people_audit(organization_id,id DESC);
CREATE FUNCTION atlas_private.people_capability(p_org uuid,p_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND public.can_read_organization_data(p_org) AND (public.user_has_org_role(p_org,'owner','admin') OR EXISTS(SELECT 1 FROM atlas_private.people_grants g JOIN public.memberships m ON (m.organization_id,m.user_id)=(g.organization_id,g.user_id) WHERE g.organization_id=p_org AND g.user_id=auth.uid() AND m.is_active AND g.active AND g.capability=p_cap) OR (p_cap='hr' AND public.can_manage_staff_attendance(p_org)));
$$;
CREATE FUNCTION atlas_private.people_scope(p_org uuid,p_staff uuid,p_view text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN p_view='hr' THEN atlas_private.people_capability(p_org,'hr') WHEN p_view='team_lead' THEN atlas_private.people_capability(p_org,'team_lead') AND EXISTS(SELECT 1 FROM atlas_private.staff_teams t WHERE t.organization_id=p_org AND t.lead_id=auth.uid() AND t.staff_id=p_staff) WHEN p_view='employee' THEN EXISTS(SELECT 1 FROM public.staff_employee_accounts a WHERE a.organization_id=p_org AND a.staff_id=p_staff AND a.user_id=auth.uid() AND a.is_active) ELSE false END;
$$;
CREATE FUNCTION atlas_private.people_read(p_org uuid,p_view text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; ids uuid[]; today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
 IF auth.uid() IS NULL OR public.can_read_organization_data(p_org) IS NOT TRUE OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Workspace access required' USING ERRCODE='42501'; END IF;
 IF p_view='access' THEN
 IF NOT public.user_has_org_role(p_org,'owner') THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT m.user_id,m.role,m.is_active,u.email,coalesce((SELECT jsonb_agg(g.capability) FROM atlas_private.people_grants g WHERE g.organization_id=p_org AND g.user_id=m.user_id AND g.active),'[]') capabilities,coalesce((SELECT jsonb_agg(t.staff_id) FROM atlas_private.staff_teams t WHERE t.organization_id=p_org AND t.lead_id=m.user_id),'[]') staff_ids FROM public.memberships m JOIN auth.users u ON u.id=m.user_id WHERE m.organization_id=p_org ORDER BY m.user_id LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM public.memberships WHERE organization_id=p_org));
 END IF;
 IF p_view NOT IN ('hr','team_lead','employee') OR p_view IS NULL OR (p_view<>'employee' AND NOT atlas_private.people_capability(p_org,p_view)) THEN RAISE EXCEPTION 'Portal not assigned' USING ERRCODE='42501'; END IF;
 SELECT coalesce(array_agg(s.id),'{}') INTO ids FROM public.staff_profiles s WHERE s.organization_id=p_org AND atlas_private.people_scope(p_org,s.id,p_view);
 SELECT jsonb_build_object('hr',atlas_private.people_capability(p_org,'hr'),'team_lead',atlas_private.people_capability(p_org,'team_lead'),'payroll',public.user_has_org_role(p_org,'owner','admin'),'owner',public.user_has_org_role(p_org,'owner'),'count',cardinality(ids),'present',(SELECT count(*) FROM public.staff_clock_sessions c WHERE c.organization_id=p_org AND c.staff_id=ANY(ids) AND c.work_date=today),'pending_leave',(SELECT count(*) FROM atlas_school.staff_leave l WHERE l.organization_id=p_org AND l.staff_id=ANY(ids) AND l.status='pending'),
 'rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT s.id,s.display_name,s.joining_on,c.checked_in_at,c.checked_out_at,c.break_started_at,c.work_summary FROM public.staff_profiles s LEFT JOIN public.staff_clock_sessions c ON c.organization_id=s.organization_id AND c.staff_id=s.id AND c.work_date=today WHERE s.organization_id=p_org AND s.id=ANY(ids) ORDER BY s.display_name,s.id LIMIT 25 OFFSET p_page*25)x),
 'leave',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT l.id,l.staff_id,s.display_name,l.starts_on,l.ends_on,l.reason,l.status,l.review_note FROM atlas_school.staff_leave l JOIN public.staff_profiles s ON (s.organization_id,s.id)=(l.organization_id,l.staff_id) WHERE l.organization_id=p_org AND l.staff_id=ANY(ids) ORDER BY l.requested_at DESC,l.id LIMIT 25 OFFSET p_page*25)x),'reports',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT c.id,c.staff_id,s.display_name,c.work_date,c.checked_in_at,c.checked_out_at,c.work_summary FROM public.staff_clock_sessions c JOIN public.staff_profiles s ON (s.organization_id,s.id)=(c.organization_id,c.staff_id) WHERE c.organization_id=p_org AND c.staff_id=ANY(ids) AND c.work_date>=today-30 ORDER BY c.work_date DESC,c.id LIMIT 25 OFFSET p_page*25)x),'report_count',(SELECT count(*) FROM public.staff_clock_sessions c WHERE c.organization_id=p_org AND c.staff_id=ANY(ids) AND c.work_date>=today-30),'leave_count',(SELECT count(*) FROM atlas_school.staff_leave l WHERE l.organization_id=p_org AND l.staff_id=ANY(ids))) INTO result;
 RETURN result;
END; $$;
CREATE FUNCTION atlas_private.people_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid:=(p_data->>'id')::uuid; person uuid; member uuid; cap text; v_active boolean; starts date; ends date; item atlas_school.staff_leave%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR public.can_write_organization_operations(p_org) IS NOT TRUE OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION 'Active workspace required' USING ERRCODE='42501'; END IF;
 IF p_action IN ('grant','assign','unassign') THEN
 IF NOT public.user_has_org_role(p_org,'owner') THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE='42501'; END IF;
 member:=(p_data->>'user_id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.memberships m WHERE m.organization_id=p_org AND m.user_id=member AND m.is_active) THEN RAISE EXCEPTION 'Choose an active workspace member' USING ERRCODE='22023'; END IF;
 IF p_action='grant' THEN
 cap:=p_data->>'capability'; v_active:=(p_data->>'active')::boolean;
 IF cap IS NULL OR cap NOT IN ('hr','team_lead') OR v_active IS NULL THEN RAISE EXCEPTION 'Choose a capability and access state' USING ERRCODE='22023'; END IF;
 INSERT INTO atlas_private.people_grants VALUES(p_org,member,cap,v_active) ON CONFLICT(organization_id,user_id,capability) DO UPDATE SET active=excluded.active;
 INSERT INTO atlas_private.staff_portal_members VALUES(p_org,member) ON CONFLICT DO NOTHING;
 ELSE
 person:=(p_data->>'staff_id')::uuid;
 IF p_action='assign' THEN INSERT INTO atlas_private.staff_teams VALUES(p_org,member,person) ON CONFLICT DO NOTHING;
 ELSE DELETE FROM atlas_private.staff_teams WHERE organization_id=p_org AND lead_id=member AND staff_id=person; END IF;
 END IF; target:=member;
 ELSIF p_action='leave_request' THEN
 SELECT a.staff_id INTO person FROM public.staff_employee_accounts a WHERE a.organization_id=p_org AND a.user_id=auth.uid() AND a.is_active;
 starts:=(p_data->>'starts_on')::date; ends:=(p_data->>'ends_on')::date;
 IF person IS NULL THEN RAISE EXCEPTION 'Employee account link required' USING ERRCODE='42501'; END IF;
 IF target IS NULL OR starts IS NULL OR ends IS NULL OR NOT isfinite(starts) OR NOT isfinite(ends) OR ends<starts OR ends-starts>365 OR char_length(btrim(coalesce(p_data->>'reason',''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter dates and a reason (5 to 500 characters)' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text||person::text,0));
 SELECT * INTO item FROM atlas_school.staff_leave WHERE organization_id=p_org AND id=target;
 IF FOUND THEN
 IF (item.staff_id,item.starts_on,item.ends_on,item.reason) IS DISTINCT FROM (person,starts,ends,btrim(p_data->>'reason')) THEN RAISE EXCEPTION 'Request already has different details' USING ERRCODE='23505'; END IF; RETURN target; END IF;
 IF EXISTS(SELECT 1 FROM atlas_school.staff_leave l WHERE l.organization_id=p_org AND l.staff_id=person AND l.status IN ('pending','approved') AND l.starts_on<=ends AND l.ends_on>=starts) THEN RAISE EXCEPTION 'Dates overlap an existing request' USING ERRCODE='23514'; END IF;
 INSERT INTO atlas_school.staff_leave(id,organization_id,staff_id,requested_by,starts_on,ends_on,reason) VALUES(target,p_org,person,auth.uid(),starts,ends,btrim(p_data->>'reason'));
 ELSIF p_action IN ('leave_review','leave_cancel') THEN
 SELECT * INTO item FROM atlas_school.staff_leave WHERE organization_id=p_org AND id=target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='leave_cancel' THEN
 IF item.requested_by<>auth.uid() OR item.status<>'pending' THEN RAISE EXCEPTION 'Only your pending request can be cancelled' USING ERRCODE='42501'; END IF;
 UPDATE atlas_school.staff_leave SET status='cancelled' WHERE id=target;
 ELSE
 IF item.requested_by=auth.uid() OR atlas_private.people_scope(p_org,item.staff_id,'employee') OR NOT (atlas_private.people_scope(p_org,item.staff_id,'hr') OR atlas_private.people_scope(p_org,item.staff_id,'team_lead')) THEN RAISE EXCEPTION 'Independent authorized reviewer required' USING ERRCODE='42501'; END IF;
 IF item.status<>'pending' OR coalesce(p_data->>'status','') NOT IN ('approved','rejected') OR char_length(btrim(coalesce(p_data->>'note',''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Review a pending request with a note' USING ERRCODE='22023'; END IF;
 UPDATE atlas_school.staff_leave SET status=p_data->>'status',review_note=btrim(p_data->>'note'),reviewed_by=auth.uid(),reviewed_at=now() WHERE id=target;
 END IF;
 ELSE RAISE EXCEPTION 'Unknown people action' USING ERRCODE='22023'; END IF;
 INSERT INTO atlas_private.people_audit(organization_id,actor,action,subject) VALUES(p_org,auth.uid(),p_action,target); RETURN target;
END; $$;
-- Numbers are encrypted server-side; only a masked account identifier is returned in lists.
CREATE TABLE atlas_private.bank_keys(organization_id uuid PRIMARY KEY REFERENCES public.organizations(id),secret text NOT NULL);
CREATE TABLE atlas_private.bank_records(id uuid PRIMARY KEY,organization_id uuid NOT NULL REFERENCES public.organizations(id),staff_id uuid,label text NOT NULL,holder text NOT NULL,bank_name text NOT NULL,ifsc text NOT NULL,cipher bytea NOT NULL,last_four text NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','archived')),created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),reviewed_by uuid,review_note text,FOREIGN KEY(organization_id,staff_id) REFERENCES public.staff_profiles(organization_id,id));
CREATE INDEX bank_records_org ON atlas_private.bank_records(organization_id,staff_id,id);
DO $block$ DECLARE ns text; BEGIN
 SELECT n.nspname INTO ns FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto';
 EXECUTE format('CREATE FUNCTION atlas_private.bank_encrypt(text,text) RETURNS bytea LANGUAGE sql SET search_path='''' AS ''SELECT %I.pgp_sym_encrypt($1,$2,''''cipher-algo=aes256'''')''',ns);
 EXECUTE format('CREATE FUNCTION atlas_private.bank_decrypt(bytea,text) RETURNS text LANGUAGE sql SET search_path='''' AS ''SELECT %I.pgp_sym_decrypt($1,$2)''',ns);
 EXECUTE format('CREATE FUNCTION atlas_private.bank_new_key() RETURNS text LANGUAGE sql SET search_path='''' AS ''SELECT encode(%I.gen_random_bytes(32),''''hex'''')''',ns);
END $block$;
CREATE FUNCTION atlas_private.bank_records_read(p_org uuid,p_area text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE person uuid; BEGIN
 IF auth.uid() IS NULL OR public.can_read_organization_data(p_org) IS NOT TRUE OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Workspace access required' USING ERRCODE='42501'; END IF;
 IF p_area='my' THEN SELECT a.staff_id INTO person FROM public.staff_employee_accounts a WHERE a.organization_id=p_org AND a.user_id=auth.uid() AND a.is_active;
 ELSIF p_area='business' THEN IF NOT public.user_has_org_role(p_org,'owner','admin','accounts') THEN RAISE EXCEPTION 'Finance access required' USING ERRCODE='42501'; END IF;
 ELSIF p_area='staff' THEN IF NOT public.user_has_org_role(p_org,'owner','admin') THEN RAISE EXCEPTION 'Payroll access required' USING ERRCODE='42501'; END IF;
 ELSE RAISE EXCEPTION 'Unknown bank record area' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('can_review',public.user_has_org_role(p_org,'owner','admin'),'rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT b.id,b.staff_id,s.display_name,b.label,b.holder,b.bank_name,b.ifsc,b.last_four,b.status,b.review_note FROM atlas_private.bank_records b LEFT JOIN public.staff_profiles s ON (s.organization_id,s.id)=(b.organization_id,b.staff_id) WHERE b.organization_id=p_org AND CASE p_area WHEN 'my' THEN b.staff_id=person WHEN 'business' THEN b.staff_id IS NULL ELSE b.staff_id IS NOT NULL END ORDER BY b.created_at DESC,b.id LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM atlas_private.bank_records b WHERE b.organization_id=p_org AND CASE p_area WHEN 'my' THEN b.staff_id=person WHEN 'business' THEN b.staff_id IS NULL ELSE b.staff_id IS NOT NULL END));
END; $$;
CREATE FUNCTION atlas_private.bank_records_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid:=(p_data->>'id')::uuid; person uuid:=(p_data->>'staff_id')::uuid; item atlas_private.bank_records%ROWTYPE; key_text text; number_text text:=p_data->>'account_number'; BEGIN
 IF auth.uid() IS NULL OR public.can_write_organization_operations(p_org) IS NOT TRUE OR octet_length(p_data::text)>10000 THEN RAISE EXCEPTION 'Active workspace required' USING ERRCODE='42501'; END IF;
 IF p_action='add' THEN
 IF person IS NULL THEN
 IF NOT public.user_has_org_role(p_org,'owner','admin','accounts') THEN RAISE EXCEPTION 'Finance access required' USING ERRCODE='42501'; END IF;
 ELSIF NOT public.user_has_org_role(p_org,'owner','admin') AND NOT atlas_private.people_scope(p_org,person,'employee') THEN RAISE EXCEPTION 'Only your own account can be submitted' USING ERRCODE='42501'; END IF;
 IF target IS NULL OR number_text IS NULL OR number_text !~ '^[0-9]{6,20}$' OR coalesce(p_data->>'ifsc','') !~ '^[A-Z]{4}0[A-Z0-9]{6}$' OR char_length(btrim(coalesce(p_data->>'holder',''))) NOT BETWEEN 2 AND 100 OR char_length(btrim(coalesce(p_data->>'bank_name',''))) NOT BETWEEN 2 AND 100 OR char_length(btrim(coalesce(p_data->>'label',''))) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Enter valid bank details and IFSC' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS supplied(key) WHERE supplied.key NOT IN ('id','staff_id','label','holder','bank_name','ifsc','account_number')) THEN RAISE EXCEPTION 'Unsupported bank data' USING ERRCODE='22023'; END IF;
 INSERT INTO atlas_private.bank_keys VALUES(p_org,atlas_private.bank_new_key()) ON CONFLICT DO NOTHING;
 SELECT k.secret INTO key_text FROM atlas_private.bank_keys k WHERE k.organization_id=p_org;
 SELECT * INTO item FROM atlas_private.bank_records b WHERE b.id=target;
 IF FOUND THEN
 IF (item.organization_id,item.staff_id,item.label,item.holder,item.bank_name,item.ifsc,item.created_by) IS DISTINCT FROM (p_org,person,btrim(p_data->>'label'),btrim(p_data->>'holder'),btrim(p_data->>'bank_name'),p_data->>'ifsc',auth.uid()) OR atlas_private.bank_decrypt(item.cipher,key_text) IS DISTINCT FROM number_text THEN RAISE EXCEPTION 'Request already has different details' USING ERRCODE='23505'; END IF; RETURN target; END IF;
 INSERT INTO atlas_private.bank_records(id,organization_id,staff_id,label,holder,bank_name,ifsc,cipher,last_four,created_by) VALUES(target,p_org,person,btrim(p_data->>'label'),btrim(p_data->>'holder'),btrim(p_data->>'bank_name'),p_data->>'ifsc',atlas_private.bank_encrypt(number_text,key_text),right(number_text,4),auth.uid());
 ELSIF p_action IN ('review','archive') THEN
 IF NOT public.user_has_org_role(p_org,'owner','admin') THEN RAISE EXCEPTION 'Owner or administrator review required' USING ERRCODE='42501'; END IF;
 IF char_length(btrim(coalesce(p_data->>'note',''))) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Review note required' USING ERRCODE='22023'; END IF;
 SELECT * INTO item FROM atlas_private.bank_records WHERE organization_id=p_org AND id=target FOR UPDATE;
 IF NOT FOUND OR item.status='archived' THEN RAISE EXCEPTION 'Active bank record unavailable' USING ERRCODE='22023'; END IF;
 UPDATE atlas_private.bank_records SET status=CASE p_action WHEN 'review' THEN 'reviewed' ELSE 'archived' END,reviewed_by=auth.uid(),review_note=btrim(p_data->>'note') WHERE id=target;
 ELSE RAISE EXCEPTION 'Unknown bank record action' USING ERRCODE='22023'; END IF;
 INSERT INTO atlas_private.people_audit(organization_id,actor,action,subject) VALUES(p_org,auth.uid(),'bank_'||p_action,target); RETURN target;
END; $$;
-- Draft -> approved -> recorded payment. Existing payday ledger remains authoritative for advance recovery.
CREATE TABLE atlas_private.payroll_runs(id uuid PRIMARY KEY,organization_id uuid NOT NULL,staff_id uuid NOT NULL,period date NOT NULL,status text NOT NULL CHECK(status IN ('draft','approved','paid','cancelled','reversed')),revision integer NOT NULL DEFAULT 1,inputs jsonb NOT NULL,preview jsonb NOT NULL,prepared_by uuid NOT NULL,approved_by uuid,approved_at timestamptz,paid_on date,payment_reference text,bank_snapshot jsonb,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(organization_id,staff_id) REFERENCES public.staff_profiles(organization_id,id));
CREATE UNIQUE INDEX payroll_active_period ON atlas_private.payroll_runs(organization_id,staff_id,period) WHERE status IN ('draft','approved','paid');
CREATE FUNCTION atlas_private.payroll_calculate(p_org uuid,p_staff uuid,p_period date,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE base jsonb; gross bigint:=(p_data->>'gross')::bigint; wage bigint:=(p_data->>'wage_basis')::bigint; other_amount bigint:=0; advance_amount bigint:=0; capacity bigint; line jsonb; chosen bigint; lines jsonb:='[]'; k text; BEGIN
 IF auth.uid() IS NULL OR public.can_read_organization_data(p_org) IS NOT TRUE OR NOT public.user_has_org_role(p_org,'owner','admin') THEN RAISE EXCEPTION 'Payroll access required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) AS supplied(key) WHERE supplied.key NOT IN ('gross','wage_basis','pf','esi','tds','pt','other','method','business_bank_id','employee_bank_id')) THEN RAISE EXCEPTION 'Unsupported payroll input' USING ERRCODE='22023'; END IF;
 base:=public.preview_staff_payday(p_org,p_staff,p_period);
 IF (base->>'latest_period')::date>=p_period THEN RAISE EXCEPTION 'This or a later wage month is already recorded' USING ERRCODE='23505'; END IF;
 IF gross IS NULL OR gross NOT BETWEEN 1 AND 99999999999 OR wage IS NULL OR wage NOT BETWEEN 0 AND gross OR coalesce(p_data->>'method','') NOT IN ('bank','upi','cash') THEN RAISE EXCEPTION 'Valid gross, wage basis and method required' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY ARRAY['pf','esi','tds','pt','other'] LOOP
 IF coalesce(p_data->>k,'0') !~ '^[0-9]{1,11}$' THEN RAISE EXCEPTION 'Deductions must be nonnegative integer paise' USING ERRCODE='22023'; END IF;
 other_amount:=other_amount+coalesce((p_data->>k)::bigint,0); END LOOP;
 IF other_amount>wage/2 THEN RAISE EXCEPTION 'Deductions exceed half the wage basis; review the wage calculation' USING ERRCODE='23514'; END IF;
 capacity:=wage/2-other_amount;
 FOR line IN SELECT value FROM jsonb_array_elements(base->'lines') LOOP chosen:=least((line->>'scheduled_paise')::bigint,capacity); IF chosen>0 THEN lines:=lines||jsonb_build_object('id',line->>'id','amount_paise',chosen); capacity:=capacity-chosen; advance_amount:=advance_amount+chosen; END IF; END LOOP;
 RETURN jsonb_build_object('gross',gross,'wage_basis',wage,'other',other_amount,'advance',advance_amount,'net',gross-other_amount-advance_amount,'lines',lines,'snapshot',base->>'snapshot','rate',base->'rate');
END; $$;
CREATE FUNCTION atlas_private.payroll_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target uuid:=(p_data->>'id')::uuid; person uuid:=(p_data->>'staff_id')::uuid; pay_period date:=(p_data->>'period')::date; item atlas_private.payroll_runs%ROWTYPE; calc jsonb; input jsonb:=p_data->'inputs'; b atlas_private.bank_records%ROWTYPE; e atlas_private.bank_records%ROWTYPE; note_text text:=btrim(coalesce(p_data->>'note','')); BEGIN
 IF auth.uid() IS NULL OR public.can_write_organization_operations(p_org) IS NOT TRUE OR NOT public.user_has_org_role(p_org,'owner','admin') OR octet_length(p_data::text)>10000 OR target IS NULL THEN RAISE EXCEPTION 'Active payroll access required' USING ERRCODE='42501'; END IF;
 IF p_action='save' THEN
 PERFORM atlas_private.lock_staff_pay_account(p_org,person);
 calc:=atlas_private.payroll_calculate(p_org,person,pay_period,input);
 SELECT * INTO item FROM atlas_private.payroll_runs WHERE id=target FOR UPDATE;
 IF FOUND THEN
 IF item.organization_id<>p_org OR item.staff_id<>person OR item.period<>pay_period OR item.status<>'draft' THEN RAISE EXCEPTION 'Draft unavailable' USING ERRCODE='42501'; END IF;
 IF item.inputs=input AND item.preview=calc THEN RETURN target; END IF;
 IF (p_data->>'revision') IS NULL OR item.revision<>(p_data->>'revision')::integer THEN RAISE EXCEPTION 'Draft changed; refresh' USING ERRCODE='40001'; END IF;
 UPDATE atlas_private.payroll_runs SET inputs=input,preview=calc,revision=revision+1 WHERE id=target;
 ELSE INSERT INTO atlas_private.payroll_runs(id,organization_id,staff_id,period,status,inputs,preview,prepared_by) VALUES(target,p_org,person,pay_period,'draft',input,calc,auth.uid()); END IF;
 ELSE
 SELECT staff_id INTO person FROM atlas_private.payroll_runs WHERE id=target AND organization_id=p_org;
 IF person IS NULL THEN RAISE EXCEPTION 'Payroll run unavailable' USING ERRCODE='42501'; END IF;
 PERFORM atlas_private.lock_staff_pay_account(p_org,person);
 SELECT * INTO item FROM atlas_private.payroll_runs WHERE id=target AND organization_id=p_org FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payroll run unavailable' USING ERRCODE='42501'; END IF;
 PERFORM atlas_private.lock_staff_pay_account(p_org,item.staff_id);
 IF p_action='record_payment' AND item.status='paid' AND item.paid_on=(p_data->>'paid_on')::date AND item.payment_reference=p_data->>'reference' THEN RETURN target; END IF;
 IF (p_data->>'revision') IS NULL OR item.revision<>(p_data->>'revision')::integer THEN RAISE EXCEPTION 'Payroll run changed; refresh' USING ERRCODE='40001'; END IF;
 IF p_action IN ('approve','record_payment') THEN
 IF (p_data->>'confirmed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirm reviewed payroll details' USING ERRCODE='22023'; END IF;
 calc:=atlas_private.payroll_calculate(p_org,item.staff_id,item.period,item.inputs);
 IF calc<>item.preview THEN RAISE EXCEPTION 'Pay or advance balances changed; reopen and review' USING ERRCODE='40001'; END IF;
 IF item.inputs->>'method'='bank' THEN
 SELECT * INTO b FROM atlas_private.bank_records WHERE id=(item.inputs->>'business_bank_id')::uuid AND organization_id=p_org AND staff_id IS NULL AND status='reviewed' FOR SHARE;
 SELECT * INTO e FROM atlas_private.bank_records WHERE id=(item.inputs->>'employee_bank_id')::uuid AND organization_id=p_org AND staff_id=item.staff_id AND status='reviewed' FOR SHARE;
 IF b.id IS NULL OR e.id IS NULL THEN RAISE EXCEPTION 'Reviewed business and employee bank records required' USING ERRCODE='23514'; END IF; END IF;
 IF p_action='approve' THEN
 IF item.status<>'draft' OR char_length(note_text) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Review note and draft required' USING ERRCODE='22023'; END IF;
 UPDATE atlas_private.payroll_runs SET status='approved',approved_by=auth.uid(),approved_at=now(),revision=revision+1,bank_snapshot=jsonb_build_object('business_last_four',b.last_four,'employee_last_four',e.last_four,'note',note_text) WHERE id=target;
 ELSE
 IF item.status<>'approved' OR (p_data->>'paid_on') IS NULL OR NOT isfinite((p_data->>'paid_on')::date) OR (p_data->>'paid_on')::date NOT BETWEEN item.period AND (now() AT TIME ZONE 'Asia/Kolkata')::date OR char_length(btrim(coalesce(p_data->>'reference',''))) NOT BETWEEN 3 AND 100 THEN RAISE EXCEPTION 'Approved payroll, actual payment date and reference required' USING ERRCODE='22023'; END IF;
 PERFORM atlas_private.post_staff_payday(p_org,item.staff_id,target,item.period,(calc->>'gross')::bigint,(calc->>'wage_basis')::bigint,(calc->>'other')::bigint,NULL,item.inputs->>'method',calc->>'snapshot',calc->'lines');
 UPDATE atlas_private.payroll_runs SET status='paid',paid_on=(p_data->>'paid_on')::date,payment_reference=btrim(p_data->>'reference'),revision=revision+1 WHERE id=target;
 END IF;
 ELSIF p_action IN ('reopen','cancel','reverse') THEN
 IF char_length(note_text) NOT BETWEEN 5 AND 300 THEN RAISE EXCEPTION 'Reason required (5 to 300 characters)' USING ERRCODE='22023'; END IF;
 IF p_action='reverse' THEN
 IF item.status<>'paid' THEN RAISE EXCEPTION 'Paid run required' USING ERRCODE='22023'; END IF;
 PERFORM atlas_private.reverse_staff_payday(p_org,item.staff_id,target,(p_data->>'reversal_id')::uuid,note_text);
 UPDATE atlas_private.payroll_runs SET status='reversed',revision=revision+1 WHERE id=target AND status<>'reversed';
 ELSE
 IF item.status NOT IN ('draft','approved') THEN RAISE EXCEPTION 'Unpaid run required' USING ERRCODE='22023'; END IF;
 UPDATE atlas_private.payroll_runs SET status=CASE p_action WHEN 'cancel' THEN 'cancelled' ELSE 'draft' END,approved_by=NULL,approved_at=NULL,revision=revision+1 WHERE id=target;
 END IF;
 ELSE RAISE EXCEPTION 'Unknown payroll action' USING ERRCODE='22023'; END IF;
 END IF;
 INSERT INTO atlas_private.people_audit(organization_id,actor,action,subject,note) VALUES(p_org,auth.uid(),'payroll_'||p_action,target,nullif(note_text,'')); RETURN target;
END; $$;
CREATE FUNCTION atlas_private.payroll_read(p_org uuid,p_area text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE person uuid; BEGIN
 IF auth.uid() IS NULL OR public.can_read_organization_data(p_org) IS NOT TRUE OR p_page IS NULL OR p_page NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Workspace access required' USING ERRCODE='42501'; END IF;
 IF p_area='my' THEN
 SELECT a.staff_id INTO person FROM public.staff_employee_accounts a WHERE a.organization_id=p_org AND a.user_id=auth.uid() AND a.is_active;
 RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT p.id,p.period,p.gross_paise,p.other_deductions_paise,p.advance_deductions_paise,p.net_paise,p.method,p.reversed_at,r.paid_on,r.payment_reference,s.display_name,o.name organization_name FROM public.staff_paydays p JOIN public.staff_profiles s ON (s.organization_id,s.id)=(p.organization_id,p.staff_id) JOIN public.organizations o ON o.id=p.organization_id LEFT JOIN atlas_private.payroll_runs r ON r.id=p.id WHERE p.organization_id=p_org AND p.staff_id=person ORDER BY p.period DESC,p.recorded_at DESC,p.id LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM public.staff_paydays WHERE organization_id=p_org AND staff_id=person));
 END IF;
 IF NOT public.user_has_org_role(p_org,'owner','admin') THEN RAISE EXCEPTION 'Payroll access required' USING ERRCODE='42501'; END IF;
 IF p_area='staff' THEN RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT id,display_name,joining_on FROM public.staff_profiles WHERE organization_id=p_org ORDER BY display_name,id LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM public.staff_profiles WHERE organization_id=p_org)); END IF;
 IF p_area='audit' THEN RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT * FROM atlas_private.people_audit WHERE organization_id=p_org ORDER BY id DESC LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM atlas_private.people_audit WHERE organization_id=p_org)); END IF;
 IF p_area<>'runs' OR p_area IS NULL THEN RAISE EXCEPTION 'Unknown payroll area' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('rows',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT r.*,s.display_name,p.reversed_at FROM atlas_private.payroll_runs r JOIN public.staff_profiles s ON (s.organization_id,s.id)=(r.organization_id,r.staff_id) LEFT JOIN public.staff_paydays p ON p.id=r.id AND p.organization_id=r.organization_id AND p.staff_id=r.staff_id WHERE r.organization_id=p_org ORDER BY r.created_at DESC,r.id LIMIT 25 OFFSET p_page*25)x),'count',(SELECT count(*) FROM atlas_private.payroll_runs WHERE organization_id=p_org));
END; $$;

ALTER TABLE atlas_private.people_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.people_grants FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE atlas_private.staff_teams ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.staff_teams FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE atlas_private.people_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.people_audit FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE atlas_private.bank_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.bank_keys FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE atlas_private.bank_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.bank_records FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE atlas_private.payroll_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.payroll_runs FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.people_read(p_org uuid,p_view text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.people_read(p_org,p_view,p_page); $$;
REVOKE ALL ON FUNCTION public.people_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.people_read(uuid,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.people_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.people_read(uuid,text,integer) TO authenticated;

CREATE FUNCTION public.people_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.people_command(p_org,p_action,p_data); $$;
REVOKE ALL ON FUNCTION public.people_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.people_command(uuid,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.people_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.people_command(uuid,text,jsonb) TO authenticated;

CREATE FUNCTION public.bank_records_read(p_org uuid,p_area text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.bank_records_read(p_org,p_area,p_page); $$;
REVOKE ALL ON FUNCTION public.bank_records_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.bank_records_read(uuid,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.bank_records_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.bank_records_read(uuid,text,integer) TO authenticated;

CREATE FUNCTION public.bank_records_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.bank_records_command(p_org,p_action,p_data); $$;
REVOKE ALL ON FUNCTION public.bank_records_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.bank_records_command(uuid,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.bank_records_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.bank_records_command(uuid,text,jsonb) TO authenticated;

CREATE FUNCTION public.payroll_read(p_org uuid,p_area text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.payroll_read(p_org,p_area,p_page); $$;
REVOKE ALL ON FUNCTION public.payroll_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payroll_read(uuid,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.payroll_read(uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.payroll_read(uuid,text,integer) TO authenticated;

CREATE FUNCTION public.payroll_command(p_org uuid,p_action text,p_data jsonb) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.payroll_command(p_org,p_action,p_data); $$;
REVOKE ALL ON FUNCTION public.payroll_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.payroll_command(uuid,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.payroll_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.payroll_command(uuid,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION atlas_private.people_capability(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION atlas_private.people_scope(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION atlas_private.bank_encrypt(text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION atlas_private.bank_decrypt(bytea,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION atlas_private.bank_new_key() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION atlas_private.payroll_calculate(uuid,uuid,date,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION atlas_private.atlas_portal_access(p_org uuid,p_product text DEFAULT NULL,p_portal text DEFAULT 'workspace') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE product text; school_role text; portals jsonb:='[]';
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_read_organization_data(p_org) THEN RAISE EXCEPTION 'Workspace access required' USING ERRCODE='42501'; END IF;
 SELECT p.product INTO product FROM atlas_private.workspace_products p WHERE p.organization_id=p_org;
 IF product IS NULL THEN RAISE EXCEPTION 'The workspace product has not been bound. Contact support.' USING ERRCODE='42501'; END IF;
 IF product='school' THEN
   school_role:=atlas_school.actor_role(p_org);
   IF school_role IN ('owner','principal','school_admin') THEN portals:=portals||'"school_admin"'::jsonb; END IF;
   IF school_role IN ('owner','principal','school_admin','admissions') THEN portals:=portals||'"admissions"'::jsonb; END IF;
   IF school_role IN ('owner','principal','school_admin','teacher') THEN portals:=portals||'"teacher"'::jsonb; END IF;
   IF school_role IN ('owner','principal','school_admin','accountant') THEN portals:=portals||'"school_accounts"'::jsonb; END IF;
   IF school_role IN ('owner','principal','school_admin','teacher','accountant','admissions') THEN portals:=portals||'"workspace"'::jsonb; END IF;
   IF EXISTS(SELECT 1 FROM atlas_school.portal_links l WHERE l.organization_id=p_org AND l.user_id=auth.uid() AND l.portal='parent') THEN portals:=portals||'"parent"'::jsonb; END IF;
   IF EXISTS(SELECT 1 FROM atlas_school.portal_links l WHERE l.organization_id=p_org AND l.user_id=auth.uid() AND l.portal='student') THEN portals:=portals||'"student"'::jsonb; END IF;
 ELSE
   IF public.user_has_org_role(p_org,'owner','admin') THEN portals:=portals||'"owner"'::jsonb; END IF;
   IF (public.user_has_org_role(p_org,'owner','admin','sales','inventory','accounts') OR (public.user_has_org_role(p_org,'viewer') AND NOT EXISTS(SELECT 1 FROM atlas_private.staff_portal_members a WHERE a.organization_id=p_org AND a.user_id=auth.uid()))) THEN portals:=portals||'"workspace"'::jsonb; END IF;
 END IF;
 IF public.can_manage_staff_attendance(p_org) THEN portals:=portals||'"manager"'::jsonb; END IF;
 IF EXISTS(SELECT 1 FROM public.staff_employee_accounts a WHERE a.organization_id=p_org AND a.user_id=auth.uid() AND a.is_active) THEN portals:=portals||'"employee"'::jsonb; END IF;
 IF atlas_private.people_capability(p_org,'hr') THEN portals:=portals||'"hr"'::jsonb; END IF;
 IF atlas_private.people_capability(p_org,'team_lead') THEN portals:=portals||'"team_lead"'::jsonb; END IF;
 RETURN jsonb_build_object('product',product,'portals',portals,'allowed',(p_product IS NULL OR p_product=product) AND portals ? p_portal);
END;
$$;

CREATE FUNCTION atlas_private.bank_records_reveal(p_org uuid,p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE item atlas_private.bank_records%ROWTYPE; secret_text text;
BEGIN
 IF auth.uid() IS NULL OR public.can_write_organization_operations(p_org) IS NOT TRUE THEN RAISE EXCEPTION 'Active workspace required' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM atlas_private.bank_records WHERE organization_id=p_org AND id=p_id AND status<>'archived';
 IF NOT FOUND OR NOT (public.user_has_org_role(p_org,'owner','admin') OR (item.staff_id IS NULL AND public.user_has_org_role(p_org,'accounts')) OR (item.staff_id IS NOT NULL AND atlas_private.people_scope(p_org,item.staff_id,'employee'))) THEN RAISE EXCEPTION 'Bank record unavailable for this account' USING ERRCODE='42501'; END IF;
 SELECT k.secret INTO secret_text FROM atlas_private.bank_keys k WHERE k.organization_id=p_org;
 INSERT INTO atlas_private.people_audit(organization_id,actor,action,subject) VALUES(p_org,auth.uid(),'bank_reveal',p_id);
 RETURN atlas_private.bank_decrypt(item.cipher,secret_text);
END; $$;
CREATE FUNCTION public.bank_records_reveal(p_org uuid,p_id uuid) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.bank_records_reveal(p_org,p_id); $$;
REVOKE ALL ON FUNCTION atlas_private.bank_records_reveal(uuid,uuid),public.bank_records_reveal(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.bank_records_reveal(uuid,uuid),public.bank_records_reveal(uuid,uuid) TO authenticated;

-- Keep new payroll status consistent when an authorized legacy payday screen reverses a record.
CREATE FUNCTION atlas_private.sync_payroll_reversal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.reversed_at IS NULL AND NEW.reversed_at IS NOT NULL THEN
 UPDATE atlas_private.payroll_runs SET status='reversed',revision=revision+1 WHERE id=NEW.id AND organization_id=NEW.organization_id AND staff_id=NEW.staff_id AND status='paid';
 END IF; RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION atlas_private.sync_payroll_reversal() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER sync_payroll_reversal AFTER UPDATE OF reversed_at ON public.staff_paydays FOR EACH ROW EXECUTE FUNCTION atlas_private.sync_payroll_reversal();
COMMIT;
