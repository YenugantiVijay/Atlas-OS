BEGIN;
ALTER TABLE atlas_private.workspace_products DROP CONSTRAINT workspace_products_product_check;
ALTER TABLE atlas_private.workspace_products ADD CONSTRAINT workspace_products_product_check CHECK(product IN ('electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution','school','pharmacy','grocery','stationery','computer-hardware','furniture','fmcg','company','flowers','nursery'));
CREATE OR REPLACE FUNCTION atlas_private.product_for_category(category public.business_category_type) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE category::text WHEN 'nursery_trade' THEN 'nursery' WHEN 'flower_trade' THEN 'flowers' WHEN 'electrical_retail' THEN 'electrical' WHEN 'electrical_wholesale_distributor' THEN 'electrical' WHEN 'hardware_electrical' THEN 'hardware' WHEN 'hardware_trade' THEN 'hardware' WHEN 'electronics_trade' THEN 'electronics' WHEN 'general_wholesale' THEN 'retail-wholesale' WHEN 'agricultural_inputs' THEN 'agricultural-inputs' WHEN 'ecommerce' THEN 'ecommerce' WHEN 'general_retail' THEN 'small-business' WHEN 'banner_print_studio' THEN 'banner-print-studio' WHEN 'ice_cream_stalls' THEN 'ice-cream-stalls' WHEN 'ice_cream_distribution' THEN 'ice-cream-distribution' WHEN 'school' THEN 'school' WHEN 'pharmacy_trade' THEN 'pharmacy' WHEN 'grocery_trade' THEN 'grocery' WHEN 'stationery_trade' THEN 'stationery' WHEN 'computer_hardware_trade' THEN 'computer-hardware' WHEN 'furniture_trade' THEN 'furniture' WHEN 'fmcg_trade' THEN 'fmcg' WHEN 'company_workforce' THEN 'company' END;
$$;
CREATE OR REPLACE FUNCTION atlas_private.retail_tool(p_org uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text; BEGIN
 IF auth.uid() IS NULL OR atlas_private.business_access(p_org) IS NOT TRUE THEN RAISE EXCEPTION 'Retail workspace access required' USING ERRCODE='42501'; END IF;
 SELECT product INTO tool FROM atlas_private.workspace_products WHERE organization_id=p_org;
 IF tool NOT IN ('pharmacy','grocery','flowers','nursery') OR tool IS NULL THEN RAISE EXCEPTION 'Retail or nursery product access required' USING ERRCODE='42501'; END IF;
 RETURN tool;
END; $$;
CREATE OR REPLACE FUNCTION atlas_private.save_retail_product(p_org uuid,p_product uuid,p_revision integer,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); old atlas_private.retail_product_profiles%ROWTYPE; canonical jsonb; expiry date; mrp bigint; pack numeric; blocked boolean; schedule text; BEGIN
 IF public.can_write_organization_operations(p_org) IS NOT TRUE OR public.user_has_org_role(p_org,'owner','admin','inventory') IS NOT TRUE THEN RAISE EXCEPTION 'Inventory write access required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR p_revision IS NULL OR p_revision<0 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('batch','expiry','mrp_paise','manufacturer','barcode','pack_quantity','medicine_name','strength','form','schedule','storage','perishable','blocked','block_reason','stock_kind','botanical_name','variety','pot_size','growth_stage','care_notes')) THEN RAISE EXCEPTION 'Invalid product profile' USING ERRCODE='22023'; END IF;
 IF tool<>'nursery' AND p_data ?| ARRAY['stock_kind','botanical_name','variety','pot_size','growth_stage','care_notes'] THEN RAISE EXCEPTION 'Nursery profile fields require a nursery workspace' USING ERRCODE='22023'; END IF;
 IF length(p_data::text)>5000 OR coalesce(p_data->>'pack_quantity','') !~ '^[0-9]+(\.[0-9]{1,3})?$' OR jsonb_typeof(p_data->'blocked') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_data->'perishable') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Pack quantity and explicit stock flags required' USING ERRCODE='22023'; END IF;
 pack:=(p_data->>'pack_quantity')::numeric; blocked:=(p_data->>'blocked')::boolean; schedule:=nullif(p_data->>'schedule','');
 IF pack<=0 OR pack>1000000 OR (tool='pharmacy' AND pack<>trunc(pack)) THEN RAISE EXCEPTION 'Invalid pack quantity' USING ERRCODE='22023'; END IF;
 IF nullif(p_data->>'expiry','') IS NOT NULL THEN
  IF p_data->>'expiry' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Invalid expiry date' USING ERRCODE='22023'; END IF; expiry:=(p_data->>'expiry')::date;
 END IF;
 IF nullif(p_data->>'mrp_paise','') IS NOT NULL THEN
  IF jsonb_typeof(p_data->'mrp_paise') IS DISTINCT FROM 'number' OR p_data->>'mrp_paise' !~ '^[0-9]+$' THEN RAISE EXCEPTION 'MRP must be integer paise' USING ERRCODE='22023'; END IF;mrp:=(p_data->>'mrp_paise')::bigint;
  IF mrp>100000000000 THEN RAISE EXCEPTION 'MRP is too large' USING ERRCODE='22023'; END IF;
 END IF;
 IF tool='flowers' AND (length(btrim(coalesce(p_data->>'batch','')))<1 OR expiry IS NULL OR (p_data->>'perishable')::boolean IS NOT TRUE) THEN RAISE EXCEPTION 'Flower lot, sale cutoff date and perishable control are required' USING ERRCODE='22023'; END IF;
 IF tool='pharmacy' AND (length(btrim(coalesce(p_data->>'batch','')))<1 OR expiry IS NULL OR mrp IS NULL OR length(btrim(coalesce(p_data->>'manufacturer','')))<2 OR schedule IS NULL OR schedule NOT IN ('OTC','H','H1','X')) THEN RAISE EXCEPTION 'Medicine batch, expiry, manufacturer, MRP and schedule required' USING ERRCODE='22023'; END IF;
 IF (p_data->>'perishable')::boolean AND expiry IS NULL THEN RAISE EXCEPTION 'Perishable stock requires an expiry date' USING ERRCODE='22023'; END IF;
 IF blocked AND length(btrim(coalesce(p_data->>'block_reason','')))<5 THEN RAISE EXCEPTION 'Give a quarantine or recall reason' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_data) e WHERE e.key IN ('batch','manufacturer','barcode','medicine_name','strength','form','storage','block_reason') AND (jsonb_typeof(e.value) NOT IN ('string','null') OR length(e.value#>>'{}')>255)) THEN RAISE EXCEPTION 'Invalid profile text' USING ERRCODE='22023'; END IF;
 canonical:=jsonb_build_object('batch',btrim(coalesce(p_data->>'batch','')),'expiry',expiry,'mrp_paise',mrp,'manufacturer',btrim(coalesce(p_data->>'manufacturer','')),'barcode',btrim(coalesce(p_data->>'barcode','')),'pack_quantity',pack,'medicine_name',btrim(coalesce(p_data->>'medicine_name','')),'strength',btrim(coalesce(p_data->>'strength','')),'form',btrim(coalesce(p_data->>'form','')),'schedule',CASE WHEN tool='pharmacy' THEN schedule ELSE NULL END,'storage',btrim(coalesce(p_data->>'storage','')),'perishable',(p_data->>'perishable')::boolean,'blocked',blocked,'block_reason',CASE WHEN blocked THEN btrim(p_data->>'block_reason') ELSE '' END);
 IF tool='nursery' THEN
  IF coalesce(p_data->>'stock_kind','') NOT IN ('plant','seed','growing_medium','garden_supply') THEN RAISE EXCEPTION 'Choose the nursery stock type' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(p_data) e WHERE e.key IN ('stock_kind','botanical_name','variety','pot_size','growth_stage','care_notes') AND (jsonb_typeof(e.value)<>'string' OR length(e.value#>>'{}')>255)) THEN RAISE EXCEPTION 'Invalid nursery profile text' USING ERRCODE='22023'; END IF;
  IF p_data->>'stock_kind'='plant' AND (length(btrim(coalesce(p_data->>'botanical_name','')))<2 OR length(btrim(coalesce(p_data->>'pot_size','')))<1 OR coalesce(p_data->>'growth_stage','') NOT IN ('seedling','growing','ready','mature')) THEN RAISE EXCEPTION 'Living plants require species/common name, pot specification and manual growth stage' USING ERRCODE='22023'; END IF;
  IF (p_data->>'perishable')::boolean AND length(btrim(coalesce(p_data->>'batch','')))<1 THEN RAISE EXCEPTION 'Expiry-controlled nursery supplies require a lot reference' USING ERRCODE='22023'; END IF;
  canonical:=canonical||jsonb_build_object('stock_kind',btrim(coalesce(p_data->>'stock_kind','')),'botanical_name',btrim(coalesce(p_data->>'botanical_name','')),'variety',btrim(coalesce(p_data->>'variety','')),'pot_size',btrim(coalesce(p_data->>'pot_size','')),'growth_stage',btrim(coalesce(p_data->>'growth_stage','')),'care_notes',btrim(coalesce(p_data->>'care_notes','')));
 END IF;
 PERFORM 1 FROM public.products WHERE organization_id=p_org AND id=p_product AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active product required in this workspace' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM atlas_private.retail_product_profiles WHERE organization_id=p_org AND product_id=p_product FOR UPDATE;
 IF FOUND AND old.data=canonical AND old.revision IN (p_revision,p_revision+1) THEN RETURN jsonb_build_object('revision',old.revision,'profile',old.data); END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RAISE EXCEPTION 'Product details changed. Refresh before saving.' USING ERRCODE='40001'; END IF;
 IF tool='nursery' AND old.product_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_movements WHERE organization_id=p_org AND product_id=p_product) AND EXISTS(SELECT 1 FROM unnest(ARRAY['stock_kind','botanical_name','variety','pot_size']) k WHERE old.data->k IS DISTINCT FROM canonical->k) THEN RAISE EXCEPTION 'Use a separate SKU for a different plant identity or pot specification after stock is recorded' USING ERRCODE='23514'; END IF;
 IF old.product_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_movements WHERE organization_id=p_org AND product_id=p_product) AND (old.data->'batch' IS DISTINCT FROM canonical->'batch' OR old.data->'expiry' IS DISTINCT FROM canonical->'expiry' OR old.data->'pack_quantity' IS DISTINCT FROM canonical->'pack_quantity') THEN RAISE EXCEPTION 'Use a new SKU for a different batch, expiry or pack after stock is recorded' USING ERRCODE='23514'; END IF;
 INSERT INTO atlas_private.retail_product_profiles VALUES(p_org,p_product,p_revision+1,canonical,auth.uid(),now()) ON CONFLICT(organization_id,product_id) DO UPDATE SET revision=excluded.revision,data=excluded.data,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 INSERT INTO atlas_private.retail_events(organization_id,product_id,action,data,actor_id) VALUES(p_org,p_product,'profile_saved',jsonb_build_object('revision',p_revision+1,'profile',canonical),auth.uid());
 RETURN jsonb_build_object('revision',p_revision+1,'profile',canonical);
END; $$;
CREATE OR REPLACE FUNCTION atlas_private.create_invoice_atomic_retail_checked(p_org_id uuid,p_customer_id uuid,p_items jsonb,p_invoice_date date DEFAULT CURRENT_DATE,p_due_date date DEFAULT NULL,p_status varchar DEFAULT 'ISSUED',p_notes text DEFAULT NULL,p_sales_order_id uuid DEFAULT NULL,p_idempotency_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text; review atlas_private.retail_invoice_reviews%ROWTYPE; item jsonb; profile jsonb; v_result jsonb; v_snapshots jsonb:='[]'; today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; BEGIN
 SELECT product INTO tool FROM atlas_private.workspace_products WHERE organization_id=p_org_id;
 IF tool NOT IN ('pharmacy','grocery','flowers','nursery') OR tool IS NULL THEN RETURN atlas_private.create_invoice_atomic_before_retail(p_org_id,p_customer_id,p_items,p_invoice_date,p_due_date,p_status,p_notes,p_sales_order_id,p_idempotency_key); END IF;
 PERFORM atlas_private.retail_tool(p_org_id);
 IF public.user_has_org_role(p_org_id,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts access required' USING ERRCODE='42501'; END IF;
 IF upper(p_status)='ISSUED' THEN
  SELECT * INTO review FROM atlas_private.retail_invoice_reviews WHERE organization_id=p_org_id AND request_id=p_idempotency_key FOR UPDATE;
  IF review.request_id IS NOT NULL AND (review.actor_id<>auth.uid() OR review.payload->'items' IS DISTINCT FROM p_items OR review.payload->>'customer'<>p_customer_id::text) THEN RAISE EXCEPTION 'Billing request details differ' USING ERRCODE='23505'; END IF;
  IF review.result IS NOT NULL THEN RETURN review.result; END IF;
  IF tool='pharmacy' AND (review.request_id IS NULL OR p_sales_order_id IS NOT NULL) THEN RAISE EXCEPTION 'Use Pharmacy billing to review the batch and prescription or wholesale licence before issuing' USING ERRCODE='23514'; END IF;
  IF p_invoice_date IS NULL OR p_invoice_date>today OR (tool='pharmacy' AND p_invoice_date<>today) THEN RAISE EXCEPTION 'Use today for a Pharmacy supply; future-dated supplies are unavailable' USING ERRCODE='22023'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Billing requires 1 to 50 lines' USING ERRCODE='22023'; END IF;
  -- Match the ledger lock order before inspecting product profiles.
  PERFORM 1 FROM public.products WHERE organization_id=p_org_id AND id IN (SELECT (value->>'productId')::uuid FROM jsonb_array_elements(p_items)) ORDER BY id FOR UPDATE;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   SELECT data INTO profile FROM atlas_private.retail_product_profiles WHERE organization_id=p_org_id AND product_id=(item->>'productId')::uuid;
   IF profile IS NULL THEN RAISE EXCEPTION 'Complete the product batch/pack profile before billing' USING ERRCODE='23514'; END IF;
   IF tool IN ('flowers','nursery') AND (item->>'quantity')::numeric<>trunc((item->>'quantity')::numeric) AND EXISTS(SELECT 1 FROM public.products p WHERE p.organization_id=p_org_id AND p.id=(item->>'productId')::uuid AND p.uom IN ('Nos','Bundles','Packs','Boxes','Sets')) THEN RAISE EXCEPTION 'Counted plants, flowers and packs require whole selling units; use a measured base unit for loose supplies' USING ERRCODE='22023'; END IF;
   IF tool='flowers' AND (nullif(profile->>'batch','') IS NULL OR nullif(profile->>'expiry','') IS NULL OR (profile->>'perishable')::boolean IS NOT TRUE) THEN RAISE EXCEPTION 'Flower freshness profile required before billing' USING ERRCODE='23514'; END IF;
   IF (profile->>'blocked')::boolean OR (nullif(profile->>'expiry','')::date<=today) THEN RAISE EXCEPTION 'Expired or quarantined stock cannot be supplied' USING ERRCODE='23514'; END IF;
   IF tool='pharmacy' THEN
    IF profile->>'schedule'='X' THEN RAISE EXCEPTION 'Schedule X supplies are not enabled in this release' USING ERRCODE='23514'; END IF;
    IF (item->>'quantity')::numeric<>trunc((item->>'quantity')::numeric) THEN RAISE EXCEPTION 'Pharmacy supplies use whole sale units; configure the unit and pack first' USING ERRCODE='22023'; END IF;
    IF review.payload->'review'->>'mode'='retail' AND profile->>'schedule' IN ('H','H1') THEN
     IF EXISTS(SELECT 1 FROM unnest(ARRAY['patient_name','patient_address','prescriber_name','prescriber_address','prescription_reference']) f WHERE length(btrim(coalesce(review.payload->'review'->>f,'')))<2) OR coalesce(review.payload->'review'->>'prescription_date','') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Prescription review required for this medicine' USING ERRCODE='23514'; END IF;
     IF (review.payload->'review'->>'prescription_date')::date>today THEN RAISE EXCEPTION 'Future prescription dates are unavailable' USING ERRCODE='23514'; END IF;
    END IF;
   END IF;
   v_snapshots:=v_snapshots||jsonb_build_array(jsonb_build_object('product_id',item->>'productId','profile',profile));
  END LOOP;
 END IF;
 v_result:=atlas_private.create_invoice_atomic_before_retail(p_org_id,p_customer_id,p_items,p_invoice_date,p_due_date,p_status,p_notes,p_sales_order_id,p_idempotency_key);
 IF upper(p_status)='ISSUED' THEN
  FOR item IN SELECT value FROM jsonb_array_elements(v_result->'items') LOOP
   SELECT data INTO profile FROM atlas_private.retail_product_profiles WHERE organization_id=p_org_id AND product_id=(item->>'product_id')::uuid;
   IF nullif(profile->>'mrp_paise','') IS NOT NULL AND round((item->>'line_total')::numeric*100)>round((item->>'quantity')::numeric*(profile->>'mrp_paise')::numeric) THEN RAISE EXCEPTION 'Tax-inclusive sale total exceeds the configured MRP' USING ERRCODE='23514'; END IF;
  END LOOP;
  IF review.request_id IS NOT NULL THEN UPDATE atlas_private.retail_invoice_reviews SET result=v_result,snapshots=v_snapshots,invoice_id=(v_result->>'id')::uuid WHERE organization_id=p_org_id AND request_id=p_idempotency_key; END IF;
 END IF;
 RETURN v_result;
END; $$;
ALTER TABLE atlas_private.customer_enquiries DROP CONSTRAINT customer_enquiries_product_check;
ALTER TABLE atlas_private.customer_enquiries ADD CONSTRAINT customer_enquiries_product_check CHECK(product IN ('nursery','flowers','company','stationery','computer-hardware','furniture','fmcg','pharmacy','grocery','school','electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution'));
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
  IF p_data-ARRAY['product','event']<>'{}'::jsonb OR NOT EXISTS(SELECT 1 FROM unnest(ARRAY['nursery','flowers','company','stationery','computer-hardware','furniture','fmcg','pharmacy','grocery','school','electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution']) p WHERE p=product_id) THEN RAISE EXCEPTION 'Invalid activity fields' USING ERRCODE='22023'; END IF;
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
CREATE OR REPLACE FUNCTION atlas_private.retail_products(p_org uuid,p_search text DEFAULT '',p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); rows jsonb; total bigint; BEGIN
 IF length(coalesce(p_search,''))>100 OR p_offset<0 OR p_offset>10000 THEN RAISE EXCEPTION 'Invalid catalogue search' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO total FROM public.products p LEFT JOIN atlas_private.retail_product_profiles r ON r.organization_id=p.organization_id AND r.product_id=p.id
 WHERE p.organization_id=p_org AND p.is_active AND (coalesce(p_search,'')='' OR concat_ws(' ',p.name,p.sku,p.search_aliases,r.data->>'barcode',r.data->>'medicine_name',r.data->>'batch',r.data->>'botanical_name',r.data->>'variety',r.data->>'pot_size',r.data->>'growth_stage') ILIKE '%'||p_search||'%');
 SELECT coalesce(jsonb_agg(row ORDER BY expiry NULLS LAST,sku),'[]') INTO rows FROM (
 SELECT p.sku,r.data->>'expiry' expiry,jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'uom',p.uom,'price',p.selling_price,'tax_rate',p.tax_rate,'stock',coalesce((SELECT sum(m.quantity_change) FROM public.stock_movements m WHERE m.organization_id=p_org AND m.product_id=p.id),0),'revision',coalesce(r.revision,0),'profile',r.data) row
 FROM public.products p LEFT JOIN atlas_private.retail_product_profiles r ON r.organization_id=p.organization_id AND r.product_id=p.id
 WHERE p.organization_id=p_org AND p.is_active AND (coalesce(p_search,'')='' OR concat_ws(' ',p.name,p.sku,p.search_aliases,r.data->>'barcode',r.data->>'medicine_name',r.data->>'batch',r.data->>'botanical_name',r.data->>'variety',r.data->>'pot_size',r.data->>'growth_stage') ILIKE '%'||p_search||'%') ORDER BY r.data->>'expiry' NULLS LAST,p.sku LIMIT 25 OFFSET p_offset) q;
 RETURN jsonb_build_object('tool',tool,'rows',rows,'count',total,'today',(now() AT TIME ZONE 'Asia/Kolkata')::date);
END; $$;
NOTIFY pgrst,'reload schema';
COMMIT;
