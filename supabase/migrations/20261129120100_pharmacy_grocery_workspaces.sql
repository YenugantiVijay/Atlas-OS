BEGIN;
ALTER TABLE atlas_private.workspace_products DROP CONSTRAINT workspace_products_product_check;
ALTER TABLE atlas_private.workspace_products ADD CONSTRAINT workspace_products_product_check CHECK(product IN ('electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution','school','pharmacy','grocery'));
CREATE OR REPLACE FUNCTION atlas_private.product_for_category(category public.business_category_type) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE category::text WHEN 'electrical_retail' THEN 'electrical' WHEN 'electrical_wholesale_distributor' THEN 'electrical' WHEN 'hardware_electrical' THEN 'hardware' WHEN 'hardware_trade' THEN 'hardware' WHEN 'electronics_trade' THEN 'electronics' WHEN 'general_wholesale' THEN 'retail-wholesale' WHEN 'agricultural_inputs' THEN 'agricultural-inputs' WHEN 'ecommerce' THEN 'ecommerce' WHEN 'general_retail' THEN 'small-business' WHEN 'banner_print_studio' THEN 'banner-print-studio' WHEN 'ice_cream_stalls' THEN 'ice-cream-stalls' WHEN 'ice_cream_distribution' THEN 'ice-cream-distribution' WHEN 'school' THEN 'school' WHEN 'pharmacy_trade' THEN 'pharmacy' WHEN 'grocery_trade' THEN 'grocery' END;
$$;
CREATE TABLE atlas_private.retail_product_profiles (
 organization_id uuid NOT NULL, product_id uuid NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK(revision>0), data jsonb NOT NULL,
 updated_by uuid NOT NULL REFERENCES auth.users(id), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,product_id),
 FOREIGN KEY(product_id,organization_id) REFERENCES public.products(id,organization_id)
);
CREATE TABLE atlas_private.retail_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id), product_id uuid,
 action text NOT NULL, data jsonb NOT NULL, actor_id uuid NOT NULL REFERENCES auth.users(id), recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE atlas_private.retail_invoice_reviews (
 organization_id uuid NOT NULL REFERENCES public.organizations(id), request_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES auth.users(id), payload jsonb NOT NULL,
 result jsonb, snapshots jsonb NOT NULL DEFAULT '[]', customer_snapshot jsonb NOT NULL DEFAULT '{}', invoice_id uuid REFERENCES public.invoices(id), recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,request_id), UNIQUE(organization_id,invoice_id)
);
CREATE TABLE atlas_private.retail_return_reviews (
 organization_id uuid NOT NULL REFERENCES public.organizations(id), request_id uuid NOT NULL, invoice_id uuid NOT NULL REFERENCES public.invoices(id), product_id uuid NOT NULL,
 quantity numeric(12,3) NOT NULL CHECK(quantity>0), reason text NOT NULL, credit_paise bigint NOT NULL CHECK(credit_paise>=0), cancelled boolean NOT NULL DEFAULT false,
 actor_id uuid NOT NULL REFERENCES auth.users(id), recorded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,request_id)
);
ALTER TABLE atlas_private.retail_product_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.retail_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.retail_invoice_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.retail_return_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.retail_product_profiles,atlas_private.retail_events,atlas_private.retail_invoice_reviews,atlas_private.retail_return_reviews FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX retail_returns_invoice ON atlas_private.retail_return_reviews(organization_id,invoice_id,product_id) WHERE NOT cancelled;
CREATE INDEX retail_reviews_recent ON atlas_private.retail_invoice_reviews(organization_id,recorded_at DESC);

CREATE FUNCTION atlas_private.retail_tool(p_org uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text; BEGIN
 IF auth.uid() IS NULL OR atlas_private.business_access(p_org) IS NOT TRUE THEN RAISE EXCEPTION 'Retail workspace access required' USING ERRCODE='42501'; END IF;
 SELECT product INTO tool FROM atlas_private.workspace_products WHERE organization_id=p_org;
 IF tool NOT IN ('pharmacy','grocery') OR tool IS NULL THEN RAISE EXCEPTION 'Pharmacy or Grocery product access required' USING ERRCODE='42501'; END IF;
 RETURN tool;
END; $$;
REVOKE ALL ON FUNCTION atlas_private.retail_tool(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION atlas_private.retail_products(p_org uuid,p_search text DEFAULT '',p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); rows jsonb; total bigint; BEGIN
 IF length(coalesce(p_search,''))>100 OR p_offset<0 OR p_offset>10000 THEN RAISE EXCEPTION 'Invalid catalogue search' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO total FROM public.products p LEFT JOIN atlas_private.retail_product_profiles r ON r.organization_id=p.organization_id AND r.product_id=p.id
 WHERE p.organization_id=p_org AND p.is_active AND (coalesce(p_search,'')='' OR concat_ws(' ',p.name,p.sku,p.search_aliases,r.data->>'barcode',r.data->>'medicine_name',r.data->>'batch') ILIKE '%'||p_search||'%');
 SELECT coalesce(jsonb_agg(row ORDER BY expiry NULLS LAST,sku),'[]') INTO rows FROM (
 SELECT p.sku,r.data->>'expiry' expiry,jsonb_build_object('id',p.id,'name',p.name,'sku',p.sku,'uom',p.uom,'price',p.selling_price,'tax_rate',p.tax_rate,'stock',coalesce((SELECT sum(m.quantity_change) FROM public.stock_movements m WHERE m.organization_id=p_org AND m.product_id=p.id),0),'revision',coalesce(r.revision,0),'profile',r.data) row
 FROM public.products p LEFT JOIN atlas_private.retail_product_profiles r ON r.organization_id=p.organization_id AND r.product_id=p.id
 WHERE p.organization_id=p_org AND p.is_active AND (coalesce(p_search,'')='' OR concat_ws(' ',p.name,p.sku,p.search_aliases,r.data->>'barcode',r.data->>'medicine_name',r.data->>'batch') ILIKE '%'||p_search||'%') ORDER BY r.data->>'expiry' NULLS LAST,p.sku LIMIT 25 OFFSET p_offset) q;
 RETURN jsonb_build_object('tool',tool,'rows',rows,'count',total,'today',(now() AT TIME ZONE 'Asia/Kolkata')::date);
END; $$;

CREATE FUNCTION atlas_private.save_retail_product(p_org uuid,p_product uuid,p_revision integer,p_data jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); old atlas_private.retail_product_profiles%ROWTYPE; canonical jsonb; expiry date; mrp bigint; pack numeric; blocked boolean; schedule text; BEGIN
 IF public.can_write_organization_operations(p_org) IS NOT TRUE OR public.user_has_org_role(p_org,'owner','admin','inventory') IS NOT TRUE THEN RAISE EXCEPTION 'Inventory write access required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR p_revision IS NULL OR p_revision<0 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('batch','expiry','mrp_paise','manufacturer','barcode','pack_quantity','medicine_name','strength','form','schedule','storage','perishable','blocked','block_reason')) THEN RAISE EXCEPTION 'Invalid product profile' USING ERRCODE='22023'; END IF;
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
 IF tool='pharmacy' AND (length(btrim(coalesce(p_data->>'batch','')))<1 OR expiry IS NULL OR mrp IS NULL OR length(btrim(coalesce(p_data->>'manufacturer','')))<2 OR schedule IS NULL OR schedule NOT IN ('OTC','H','H1','X')) THEN RAISE EXCEPTION 'Medicine batch, expiry, manufacturer, MRP and schedule required' USING ERRCODE='22023'; END IF;
 IF (p_data->>'perishable')::boolean AND expiry IS NULL THEN RAISE EXCEPTION 'Perishable stock requires an expiry date' USING ERRCODE='22023'; END IF;
 IF blocked AND length(btrim(coalesce(p_data->>'block_reason','')))<5 THEN RAISE EXCEPTION 'Give a quarantine or recall reason' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_data) e WHERE e.key IN ('batch','manufacturer','barcode','medicine_name','strength','form','storage','block_reason') AND (jsonb_typeof(e.value) NOT IN ('string','null') OR length(e.value#>>'{}')>255)) THEN RAISE EXCEPTION 'Invalid profile text' USING ERRCODE='22023'; END IF;
 canonical:=jsonb_build_object('batch',btrim(coalesce(p_data->>'batch','')),'expiry',expiry,'mrp_paise',mrp,'manufacturer',btrim(coalesce(p_data->>'manufacturer','')),'barcode',btrim(coalesce(p_data->>'barcode','')),'pack_quantity',pack,'medicine_name',btrim(coalesce(p_data->>'medicine_name','')),'strength',btrim(coalesce(p_data->>'strength','')),'form',btrim(coalesce(p_data->>'form','')),'schedule',CASE WHEN tool='pharmacy' THEN schedule ELSE NULL END,'storage',btrim(coalesce(p_data->>'storage','')),'perishable',(p_data->>'perishable')::boolean,'blocked',blocked,'block_reason',CASE WHEN blocked THEN btrim(p_data->>'block_reason') ELSE '' END);
 PERFORM 1 FROM public.products WHERE organization_id=p_org AND id=p_product AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active product required in this workspace' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM atlas_private.retail_product_profiles WHERE organization_id=p_org AND product_id=p_product FOR UPDATE;
 IF FOUND AND old.data=canonical AND old.revision IN (p_revision,p_revision+1) THEN RETURN jsonb_build_object('revision',old.revision,'profile',old.data); END IF;
 IF coalesce(old.revision,0)<>p_revision THEN RAISE EXCEPTION 'Product details changed. Refresh before saving.' USING ERRCODE='40001'; END IF;
 IF old.product_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_movements WHERE organization_id=p_org AND product_id=p_product) AND (old.data->'batch' IS DISTINCT FROM canonical->'batch' OR old.data->'expiry' IS DISTINCT FROM canonical->'expiry' OR old.data->'pack_quantity' IS DISTINCT FROM canonical->'pack_quantity') THEN RAISE EXCEPTION 'Use a new SKU for a different batch, expiry or pack after stock is recorded' USING ERRCODE='23514'; END IF;
 INSERT INTO atlas_private.retail_product_profiles VALUES(p_org,p_product,p_revision+1,canonical,auth.uid(),now()) ON CONFLICT(organization_id,product_id) DO UPDATE SET revision=excluded.revision,data=excluded.data,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 INSERT INTO atlas_private.retail_events(organization_id,product_id,action,data,actor_id) VALUES(p_org,p_product,'profile_saved',jsonb_build_object('revision',p_revision+1,'profile',canonical),auth.uid());
 RETURN jsonb_build_object('revision',p_revision+1,'profile',canonical);
END; $$;

-- Preserve the established financial implementation and its MFA/edition checks.
ALTER FUNCTION public.create_invoice_atomic(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) SET SCHEMA atlas_private;
ALTER FUNCTION atlas_private.create_invoice_atomic(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) RENAME TO create_invoice_atomic_before_retail;
REVOKE ALL ON FUNCTION atlas_private.create_invoice_atomic_before_retail(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION atlas_private.create_invoice_atomic_retail_checked(p_org_id uuid,p_customer_id uuid,p_items jsonb,p_invoice_date date DEFAULT CURRENT_DATE,p_due_date date DEFAULT NULL,p_status varchar DEFAULT 'ISSUED',p_notes text DEFAULT NULL,p_sales_order_id uuid DEFAULT NULL,p_idempotency_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text; review atlas_private.retail_invoice_reviews%ROWTYPE; item jsonb; profile jsonb; v_result jsonb; v_snapshots jsonb:='[]'; today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; BEGIN
 SELECT product INTO tool FROM atlas_private.workspace_products WHERE organization_id=p_org_id;
 IF tool NOT IN ('pharmacy','grocery') OR tool IS NULL THEN RETURN atlas_private.create_invoice_atomic_before_retail(p_org_id,p_customer_id,p_items,p_invoice_date,p_due_date,p_status,p_notes,p_sales_order_id,p_idempotency_key); END IF;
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
CREATE FUNCTION public.create_invoice_atomic(p_org_id uuid,p_customer_id uuid,p_items jsonb,p_invoice_date date DEFAULT CURRENT_DATE,p_due_date date DEFAULT NULL,p_status varchar DEFAULT 'ISSUED',p_notes text DEFAULT NULL,p_sales_order_id uuid DEFAULT NULL,p_idempotency_key uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.create_invoice_atomic_retail_checked(p_org_id,p_customer_id,p_items,p_invoice_date,p_due_date,p_status,p_notes,p_sales_order_id,p_idempotency_key); $$;
REVOKE ALL ON FUNCTION atlas_private.create_invoice_atomic_retail_checked(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.create_invoice_atomic_retail_checked(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.create_invoice_atomic(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_invoice_atomic(uuid,uuid,jsonb,date,date,varchar,text,uuid,uuid) TO authenticated;

CREATE FUNCTION atlas_private.retail_issue_invoice(p_org uuid,p_customer uuid,p_items jsonb,p_review jsonb,p_key uuid,p_day date DEFAULT NULL,p_due date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); payload jsonb; existing atlas_private.retail_invoice_reviews%ROWTYPE; result jsonb; item jsonb; rx_needed boolean:=false; today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; field text; notes text; BEGIN
 IF public.can_write_organization_operations(p_org) IS NOT TRUE OR public.user_has_org_role(p_org,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts write access required' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR p_customer IS NULL OR jsonb_typeof(p_review) IS DISTINCT FROM 'object' OR length(p_review::text)>8000 OR p_review->'reviewed' IS DISTINCT FROM 'true'::jsonb OR p_review->>'mode' IS NULL OR p_review->>'mode' NOT IN ('retail','wholesale') OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Review the retail or wholesale supply before issuing' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_review) k WHERE k NOT IN ('mode','seller_license','buyer_license','buyer_license_expiry','delivery_reference','patient_name','patient_address','prescriber_name','prescriber_address','prescription_reference','prescription_date','pharmacist_name','pharmacist_registration','reviewed','notes')) THEN RAISE EXCEPTION 'Unknown supply review field' USING ERRCODE='22023'; END IF;
 FOR field IN SELECT jsonb_object_keys(p_review) LOOP IF field<>'reviewed' AND (jsonb_typeof(p_review->field) IS DISTINCT FROM 'string' OR length(p_review->>field)>500) THEN RAISE EXCEPTION 'Invalid review text' USING ERRCODE='22023'; END IF; END LOOP;
 payload:=jsonb_build_object('customer',p_customer,'items',p_items,'review',p_review,'day',coalesce(p_day,today),'due',coalesce(p_due,p_day,today));
 PERFORM pg_advisory_xact_lock(hashtext('retail_invoice:'||p_org::text),hashtext(p_key::text));
 SELECT * INTO existing FROM atlas_private.retail_invoice_reviews WHERE organization_id=p_org AND request_id=p_key FOR UPDATE;
 IF FOUND THEN IF existing.actor_id<>auth.uid() OR existing.payload<>payload THEN RAISE EXCEPTION 'Supply request key reused with different details' USING ERRCODE='23505'; END IF; IF existing.result IS NOT NULL THEN RETURN existing.result; END IF; END IF;
 IF tool='pharmacy' THEN
  IF length(btrim(coalesce(p_review->>'seller_license','')))<3 THEN RAISE EXCEPTION 'Seller drug licence reference required' USING ERRCODE='22023'; END IF;
  IF p_review->>'mode'='wholesale' THEN
   IF length(btrim(coalesce(p_review->>'buyer_license','')))<3 OR length(btrim(coalesce(p_review->>'delivery_reference','')))<2 OR coalesce(p_review->>'buyer_license_expiry','') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Buyer drug licence, validity and delivery reference required for wholesale' USING ERRCODE='22023'; END IF;
   IF (p_review->>'buyer_license_expiry')::date<today THEN RAISE EXCEPTION 'Buyer licence validity must be reviewed for this supply date' USING ERRCODE='23514'; END IF;
  ELSE
   IF length(btrim(coalesce(p_review->>'pharmacist_name','')))<2 OR length(btrim(coalesce(p_review->>'pharmacist_registration','')))<2 THEN RAISE EXCEPTION 'Dispensing pharmacist details required' USING ERRCODE='22023'; END IF;
   SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) i JOIN atlas_private.retail_product_profiles r ON r.organization_id=p_org AND r.product_id=(i->>'productId')::uuid WHERE r.data->>'schedule' IN ('H','H1')) INTO rx_needed;
   IF rx_needed THEN
    FOREACH field IN ARRAY ARRAY['patient_name','patient_address','prescriber_name','prescriber_address','prescription_reference'] LOOP IF length(btrim(coalesce(p_review->>field,'')))<2 THEN RAISE EXCEPTION 'Patient, prescriber and prescription details required' USING ERRCODE='22023'; END IF; END LOOP;
    IF coalesce(p_review->>'prescription_date','') !~ '^\d{4}-\d{2}-\d{2}$' OR (p_review->>'prescription_date')::date>today THEN RAISE EXCEPTION 'Valid prescription date required' USING ERRCODE='22023'; END IF;
   END IF;
  END IF;
 END IF;
 INSERT INTO atlas_private.retail_invoice_reviews(organization_id,request_id,actor_id,payload,customer_snapshot) SELECT p_org,p_key,auth.uid(),payload,jsonb_build_object('name',c.name,'address',c.billing_address,'gstin',c.gstin) FROM public.customers c WHERE c.organization_id=p_org AND c.id=p_customer AND c.is_active ON CONFLICT DO NOTHING;
 notes:=concat_ws(' · ',nullif(p_review->>'notes',''),CASE WHEN p_review->>'mode'='wholesale' THEN 'Wholesale supply' ELSE 'Retail supply' END,CASE WHEN tool='pharmacy' THEN 'Seller licence: '||(p_review->>'seller_license') END,CASE WHEN tool='pharmacy' AND p_review->>'mode'='wholesale' THEN 'Buyer licence: '||(p_review->>'buyer_license') END,nullif(p_review->>'delivery_reference',''));
 result:=public.create_invoice_atomic(p_org,p_customer,p_items,coalesce(p_day,today),coalesce(p_due,p_day,today),'ISSUED',notes,NULL,p_key);
 RETURN result;
END; $$;

CREATE FUNCTION atlas_private.retail_register(p_org uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); rows jsonb; BEGIN
 IF public.user_has_org_role(p_org,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts access required for supply records' USING ERRCODE='42501'; END IF;
 IF p_offset<0 OR p_offset>10000 THEN RAISE EXCEPTION 'Invalid register page' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(row ORDER BY recorded_at DESC),'[]') INTO rows FROM (SELECT r.recorded_at,jsonb_build_object('request_id',r.request_id,'invoice_id',r.invoice_id,'invoice_number',r.result->>'invoice_number','day',r.payload->>'day','review',r.payload->'review','snapshots',r.snapshots,'invoice',r.result,'customer_name',r.customer_snapshot->>'name','customer_address',r.customer_snapshot->>'address','recorded_at',r.recorded_at) row FROM atlas_private.retail_invoice_reviews r JOIN public.customers c ON c.id=(r.payload->>'customer')::uuid AND c.organization_id=r.organization_id WHERE r.organization_id=p_org AND r.result IS NOT NULL ORDER BY r.recorded_at DESC LIMIT 25 OFFSET p_offset) q;
 RETURN jsonb_build_object('rows',rows,'count',(SELECT count(*) FROM atlas_private.retail_invoice_reviews WHERE organization_id=p_org AND result IS NOT NULL),'return_count',(SELECT count(*) FROM atlas_private.retail_return_reviews WHERE organization_id=p_org),'returns',coalesce((SELECT jsonb_agg(q.row ORDER BY q.recorded_at DESC) FROM (SELECT r.recorded_at,jsonb_build_object('request_id',r.request_id,'invoice_number',i.invoice_number,'product',p.name,'quantity',r.quantity,'credit_paise',r.credit_paise,'reason',r.reason,'cancelled',r.cancelled,'recorded_at',r.recorded_at) row FROM atlas_private.retail_return_reviews r JOIN public.invoices i ON i.organization_id=r.organization_id AND i.id=r.invoice_id JOIN public.products p ON p.organization_id=r.organization_id AND p.id=r.product_id WHERE r.organization_id=p_org ORDER BY r.recorded_at DESC LIMIT 25 OFFSET p_offset) q),'[]'::jsonb));
END; $$;

CREATE FUNCTION atlas_private.retail_return(p_org uuid,p_key uuid,p_invoice uuid,p_product uuid,p_quantity numeric,p_reason text,p_cancel boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); old atlas_private.retail_return_reviews%ROWTYPE; sold numeric; amount numeric; used numeric; credit bigint; BEGIN
 IF public.can_write_organization_operations(p_org) IS NOT TRUE OR public.user_has_org_role(p_org,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts write access required' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Return key and reason required' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('retail_return:'||p_org::text),hashtext(p_key::text));
 IF p_cancel IS NULL THEN RAISE EXCEPTION 'Cancellation flag is required' USING ERRCODE='22023'; END IF;
 IF NOT p_cancel AND EXISTS(SELECT 1 FROM atlas_private.retail_events WHERE organization_id=p_org AND action='return_cancelled' AND data->>'request'=p_key::text) THEN RAISE EXCEPTION 'This return request was cancelled' USING ERRCODE='23505'; END IF;
 SELECT * INTO old FROM atlas_private.retail_return_reviews WHERE organization_id=p_org AND request_id=p_key FOR UPDATE;
 IF p_cancel THEN
  IF old.request_id IS NULL THEN RAISE EXCEPTION 'Return request not found' USING ERRCODE='42501'; END IF;
  IF NOT old.cancelled THEN UPDATE atlas_private.retail_return_reviews SET cancelled=true WHERE organization_id=p_org AND request_id=p_key;INSERT INTO atlas_private.retail_events(organization_id,product_id,action,data,actor_id) VALUES(p_org,old.product_id,'return_cancelled',jsonb_build_object('request',p_key,'reason',p_reason),auth.uid()); END IF;
  RETURN jsonb_build_object('request_id',p_key,'cancelled',true);
 END IF;
 IF tool='pharmacy' AND p_quantity<>trunc(p_quantity) THEN RAISE EXCEPTION 'Pharmacy returns use whole sale units' USING ERRCODE='22023'; END IF;
 IF p_quantity IS NULL OR p_quantity<=0 OR p_quantity>1000000 OR p_quantity<>round(p_quantity,3) THEN RAISE EXCEPTION 'Invalid return quantity' USING ERRCODE='22023'; END IF;
 IF old.request_id IS NOT NULL THEN
  IF old.invoice_id IS DISTINCT FROM p_invoice OR old.product_id IS DISTINCT FROM p_product OR old.quantity<>p_quantity OR old.reason<>p_reason OR old.actor_id<>auth.uid() THEN RAISE EXCEPTION 'Return key reused with different details' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('request_id',p_key,'credit_paise',old.credit_paise,'cancelled',old.cancelled);
 END IF;
 PERFORM 1 FROM public.invoices WHERE organization_id=p_org AND id=p_invoice AND status='ISSUED' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Issued invoice required in this workspace' USING ERRCODE='42501'; END IF;
 SELECT sum(quantity),sum(line_total) INTO sold,amount FROM public.invoice_items WHERE invoice_id=p_invoice AND product_id=p_product;
 IF sold IS NULL THEN RAISE EXCEPTION 'Product is not on this invoice' USING ERRCODE='22023'; END IF;
 SELECT coalesce(sum(quantity),0) INTO used FROM atlas_private.retail_return_reviews WHERE organization_id=p_org AND invoice_id=p_invoice AND product_id=p_product AND NOT cancelled;
 IF used+p_quantity>sold THEN RAISE EXCEPTION 'Return requests exceed the invoiced quantity' USING ERRCODE='23514'; END IF;
 credit:=(round(amount*100*(used+p_quantity)/sold)-round(amount*100*used/sold))::bigint;
 INSERT INTO atlas_private.retail_return_reviews VALUES(p_org,p_key,p_invoice,p_product,p_quantity,p_reason,credit,false,auth.uid(),now());
 RETURN jsonb_build_object('request_id',p_key,'credit_paise',credit,'cancelled',false);
END; $$;

CREATE FUNCTION atlas_private.pharmacy_stock_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE profile jsonb; BEGIN
 IF NOT EXISTS(SELECT 1 FROM atlas_private.workspace_products WHERE organization_id=NEW.organization_id AND product='pharmacy') THEN RETURN NEW; END IF;
 SELECT data INTO profile FROM atlas_private.retail_product_profiles WHERE organization_id=NEW.organization_id AND product_id=NEW.product_id;
 IF profile IS NULL THEN RAISE EXCEPTION 'Save the Pharmacy batch profile before recording stock' USING ERRCODE='23514'; END IF;
 IF NEW.movement_type='SALES_DISPATCH' AND coalesce(NEW.reference_type,'')<>'INVOICE' THEN RAISE EXCEPTION 'Use reviewed Pharmacy billing for retail or wholesale dispatch' USING ERRCODE='23514'; END IF;
 IF NEW.movement_type='SALES_DISPATCH' AND ((profile->>'blocked')::boolean OR (profile->>'expiry')::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date) THEN RAISE EXCEPTION 'Expired or quarantined medicine cannot be dispatched' USING ERRCODE='23514'; END IF;
 IF NEW.received_batch IS NOT NULL AND (upper(btrim(NEW.received_batch->>'number')) IS DISTINCT FROM upper(profile->>'batch') OR nullif(NEW.received_batch->>'expiryDate','')::date IS DISTINCT FROM (profile->>'expiry')::date) THEN RAISE EXCEPTION 'Receipt batch and expiry must match the Pharmacy batch SKU' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION atlas_private.pharmacy_stock_guard() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER pharmacy_stock_guard BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION atlas_private.pharmacy_stock_guard();

CREATE FUNCTION atlas_private.retail_resolve_invoice(p_org uuid,p_key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); existing atlas_private.retail_invoice_reviews%ROWTYPE; BEGIN
 IF p_key IS NULL OR public.user_has_org_role(p_org,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts access and request key required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('retail_invoice:'||p_org::text),hashtext(p_key::text));
 SELECT * INTO existing FROM atlas_private.retail_invoice_reviews WHERE organization_id=p_org AND request_id=p_key FOR UPDATE;
 IF FOUND THEN
  IF existing.actor_id<>auth.uid() THEN RAISE EXCEPTION 'Request belongs to another account' USING ERRCODE='42501'; END IF;
  IF existing.invoice_id IS NOT NULL AND existing.result IS NOT NULL THEN RETURN jsonb_build_object('state','completed','invoice',existing.result); END IF;
  IF existing.payload->'cancelled'='true'::jsonb THEN RETURN jsonb_build_object('state','cancelled'); END IF;
  RAISE EXCEPTION 'Supply outcome still needs review; request remains preserved' USING ERRCODE='40001';
 END IF;
 IF public.can_write_organization_operations(p_org) IS NOT TRUE THEN RAISE EXCEPTION 'Writable workspace required to cancel an unsaved request' USING ERRCODE='42501'; END IF;
 INSERT INTO atlas_private.retail_invoice_reviews(organization_id,request_id,actor_id,payload) VALUES(p_org,p_key,auth.uid(),jsonb_build_object('cancelled',true));
 RETURN jsonb_build_object('state','cancelled');
END; $$;
CREATE FUNCTION public.retail_resolve_invoice(p_org uuid,p_key uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_resolve_invoice(p_org,p_key); $$;
REVOKE ALL ON FUNCTION public.retail_resolve_invoice(uuid,uuid),atlas_private.retail_resolve_invoice(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.retail_resolve_invoice(uuid,uuid),atlas_private.retail_resolve_invoice(uuid,uuid) TO authenticated;

CREATE FUNCTION atlas_private.retail_resolve_return(p_org uuid,p_key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tool text:=atlas_private.retail_tool(p_org); existing atlas_private.retail_return_reviews%ROWTYPE; BEGIN
 IF p_key IS NULL OR public.user_has_org_role(p_org,'owner','admin','accounts') IS NOT TRUE THEN RAISE EXCEPTION 'Accounts access required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('retail_return:'||p_org::text),hashtext(p_key::text));
 SELECT * INTO existing FROM atlas_private.retail_return_reviews WHERE organization_id=p_org AND request_id=p_key FOR UPDATE;
 IF FOUND THEN
  IF existing.actor_id<>auth.uid() THEN RAISE EXCEPTION 'Request belongs to another account' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('state','completed','request_id',p_key,'credit_paise',existing.credit_paise,'cancelled',existing.cancelled);
 END IF;
 IF public.can_write_organization_operations(p_org) IS NOT TRUE THEN RAISE EXCEPTION 'Writable workspace required to cancel an unsaved request' USING ERRCODE='42501'; END IF;
 INSERT INTO atlas_private.retail_events(organization_id,action,data,actor_id) SELECT p_org,'return_cancelled',jsonb_build_object('request',p_key,'reason','Unconfirmed request cancelled'),auth.uid() WHERE NOT EXISTS(SELECT 1 FROM atlas_private.retail_events WHERE organization_id=p_org AND action='return_cancelled' AND data->>'request'=p_key::text);
 RETURN jsonb_build_object('state','cancelled');
END; $$;
CREATE FUNCTION public.retail_resolve_return(p_org uuid,p_key uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_resolve_return(p_org,p_key); $$;
REVOKE ALL ON FUNCTION public.retail_resolve_return(uuid,uuid),atlas_private.retail_resolve_return(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.retail_resolve_return(uuid,uuid),atlas_private.retail_resolve_return(uuid,uuid) TO authenticated;

-- Exposed APIs remain invokers; all private tables are RPC-only and fail closed.
CREATE FUNCTION public.retail_products(p_org uuid,p_search text DEFAULT '',p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_products(p_org,p_search,p_offset); $$;
CREATE FUNCTION public.save_retail_product(p_org uuid,p_product uuid,p_revision integer,p_data jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.save_retail_product(p_org,p_product,p_revision,p_data); $$;
CREATE FUNCTION public.retail_issue_invoice(p_org uuid,p_customer uuid,p_items jsonb,p_review jsonb,p_key uuid,p_day date DEFAULT NULL,p_due date DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_issue_invoice(p_org,p_customer,p_items,p_review,p_key,p_day,p_due); $$;
CREATE FUNCTION public.retail_register(p_org uuid,p_offset integer DEFAULT 0) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_register(p_org,p_offset); $$;
CREATE FUNCTION public.retail_return(p_org uuid,p_key uuid,p_invoice uuid,p_product uuid,p_quantity numeric,p_reason text,p_cancel boolean DEFAULT false) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.retail_return(p_org,p_key,p_invoice,p_product,p_quantity,p_reason,p_cancel); $$;
DO $$ DECLARE f record; BEGIN FOR f IN SELECT n.nspname,p.oid::regprocedure identity FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','atlas_private') AND p.proname IN ('retail_products','save_retail_product','retail_issue_invoice','retail_register','retail_return') LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.identity); EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.identity); END LOOP; END $$;
COMMIT;
