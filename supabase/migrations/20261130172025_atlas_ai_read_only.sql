BEGIN;
-- No financial table, grant, existing policy or existing function is modified.
CREATE TABLE atlas_private.ai_workspace_settings (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id), enabled boolean NOT NULL DEFAULT false,
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE atlas_private.ai_requests (
 request_id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES public.organizations(id), user_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','cancelled','timeout','provider','invalid','authorization','database','limit')),
 model text NOT NULL CHECK(model ~ '^gemini-[a-z0-9.-]{1,70}$'),
 tools text[] NOT NULL DEFAULT '{}', tokens integer NOT NULL DEFAULT 0 CHECK(tokens BETWEEN 0 AND 1000000),
 duration_ms integer NOT NULL DEFAULT 0 CHECK(duration_ms BETWEEN 0 AND 120000)
);
CREATE INDEX ai_requests_org_day ON atlas_private.ai_requests(organization_id,created_at);
CREATE INDEX ai_requests_user_time ON atlas_private.ai_requests(user_id,created_at);
ALTER TABLE atlas_private.ai_workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE atlas_private.ai_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON atlas_private.ai_workspace_settings,atlas_private.ai_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.atlas_ai_context(p_org_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE role_name text;
BEGIN
 IF NOT atlas_private.daily_session_current() OR NOT atlas_private.business_access(p_org_id) THEN
  RAISE EXCEPTION 'Assistant access unavailable' USING ERRCODE='42501';
 END IF;
 PERFORM public.assert_financial_report_access(p_org_id);
 role_name:=public.get_user_org_role(p_org_id);
 RETURN jsonb_build_object('organizationId',p_org_id,'userId',auth.uid(),'role',role_name,
  'enabled',coalesce((SELECT enabled FROM atlas_private.ai_workspace_settings WHERE organization_id=p_org_id),false));
END; $$;

CREATE FUNCTION public.atlas_ai_set_enabled(p_org_id uuid,p_enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.atlas_ai_context(p_org_id);
 IF NOT public.user_has_org_role(p_org_id,'owner','admin') OR p_enabled IS NULL THEN
  RAISE EXCEPTION 'Assistant access unavailable' USING ERRCODE='42501';
 END IF;
 INSERT INTO atlas_private.ai_workspace_settings(organization_id,enabled,updated_by) VALUES(p_org_id,p_enabled,auth.uid())
 ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 INSERT INTO public.audit_events(organization_id,actor_id,action,entity_type,details)
 VALUES(p_org_id,auth.uid(),'AI_SHARING_SETTING','AI_SETTINGS',jsonb_build_object('enabled',p_enabled));
END; $$;

CREATE FUNCTION public.atlas_ai_reserve(p_org_id uuid,p_request_id uuid,p_model text,p_daily_limit integer DEFAULT 25) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx jsonb; day_start timestamptz:=date_trunc('day',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
BEGIN
 ctx:=public.atlas_ai_context(p_org_id);
 IF NOT (ctx->>'enabled')::boolean THEN RAISE EXCEPTION 'Assistant disabled' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_model IS NULL OR p_model !~ '^gemini-[a-z0-9.-]{1,70}$' OR p_daily_limit IS NULL OR p_daily_limit NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'Invalid assistant request' USING ERRCODE='22023';
 END IF;
 -- All reservations serialize on a single lock: both user and org limits remain atomic across edge instances.
 PERFORM pg_advisory_xact_lock(731021,1);
 DELETE FROM atlas_private.ai_requests WHERE created_at<now()-interval '30 days';
 IF EXISTS(SELECT 1 FROM atlas_private.ai_requests WHERE request_id=p_request_id)
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND created_at>=day_start)>=p_daily_limit
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE user_id=auth.uid() AND created_at>=day_start)>=20
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE created_at>=day_start)>=500
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE user_id=auth.uid() AND created_at>now()-interval '1 minute')>=4
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND status='pending' AND created_at>now()-interval '90 seconds')>=2 THEN
  RAISE EXCEPTION 'Assistant limit reached' USING ERRCODE='54000';
 END IF;
 INSERT INTO atlas_private.ai_requests(request_id,organization_id,user_id,model) VALUES(p_request_id,p_org_id,auth.uid(),p_model);
END; $$;

CREATE FUNCTION public.atlas_ai_finish(p_org_id uuid,p_request_id uuid,p_status text,p_tools text[],p_tokens integer,p_duration_ms integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.atlas_ai_context(p_org_id);
 IF p_status IS NULL OR p_status NOT IN ('success','cancelled','timeout','provider','invalid','authorization','database','limit')
 OR p_tools IS NULL OR cardinality(p_tools)>8 OR NOT p_tools <@ ARRAY['getOrganizationGstSummary','listOverdueInvoices','getInvoiceDetails','findPotentialDuplicatePayments','getSalesExpenseSummary','validateInvoiceTaxBreakdown','explainImportValidationError']::text[]
 OR p_tokens IS NULL OR p_tokens NOT BETWEEN 0 AND 1000000 OR p_duration_ms IS NULL OR p_duration_ms NOT BETWEEN 0 AND 120000 THEN
 RAISE EXCEPTION 'Invalid assistant metadata' USING ERRCODE='22023'; END IF;
 UPDATE atlas_private.ai_requests SET status=p_status,tools=p_tools,tokens=p_tokens,duration_ms=p_duration_ms,finished_at=now()
 WHERE request_id=p_request_id AND organization_id=p_org_id AND user_id=auth.uid() AND status='pending';
END; $$;

-- SELECT-only reader uses the caller's RLS and grants. No dynamic SQL or model-selected columns.
CREATE FUNCTION public.atlas_ai_read(p_org_id uuid,p_tool text,p_args jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE ctx jsonb; start_day date; end_day date; page_number integer; invoice_id uuid; n integer; result jsonb;
BEGIN
 ctx:=public.atlas_ai_context(p_org_id);
 IF NOT (ctx->>'enabled')::boolean THEN RAISE EXCEPTION 'Assistant disabled' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR length(p_args::text)>500 THEN RAISE EXCEPTION 'Invalid arguments' USING ERRCODE='22023'; END IF;
 IF p_tool IN ('getOrganizationGstSummary','getSalesExpenseSummary','findPotentialDuplicatePayments','listOverdueInvoices') THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_args) k WHERE k NOT IN ('startDate','endDate','page')) THEN RAISE EXCEPTION 'Invalid arguments' USING ERRCODE='22023'; END IF;
  start_day:=(p_args->>'startDate')::date; end_day:=(p_args->>'endDate')::date;
  page_number:=coalesce((p_args->>'page')::integer,0);
  IF start_day IS NULL OR end_day IS NULL OR end_day<start_day OR end_day-start_day>92 OR end_day>current_date+1 OR page_number NOT BETWEEN 0 AND 19 THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
 ELSIF p_tool IN ('getInvoiceDetails','validateInvoiceTaxBreakdown') THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_args) k WHERE k<>'invoiceId') THEN RAISE EXCEPTION 'Invalid arguments' USING ERRCODE='22023'; END IF;
  invoice_id:=(p_args->>'invoiceId')::uuid;
 ELSE RAISE EXCEPTION 'Unsupported assistant tool' USING ERRCODE='22023'; END IF;

 IF p_tool='listOverdueInvoices' THEN
  SELECT jsonb_build_object('count',count(*),'page',page_number,'rows',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
   SELECT id,invoice_number,invoice_date,due_date,total_amount,total_paid,tax_amount FROM public.invoices
   WHERE organization_id=p_org_id AND due_date BETWEEN start_day AND end_day AND due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date
    AND status IN ('ISSUED','PARTIALLY_PAID') AND total_amount>total_paid ORDER BY due_date,id LIMIT 25 OFFSET page_number*25
  ) r),'[]')) INTO result FROM public.invoices WHERE organization_id=p_org_id AND due_date BETWEEN start_day AND end_day
   AND due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date AND status IN ('ISSUED','PARTIALLY_PAID') AND total_amount>total_paid;
  RETURN result;
 ELSIF p_tool='getSalesExpenseSummary' THEN
  SELECT jsonb_build_object('invoiceCount',count(*),'sales',coalesce(sum(total_amount),0),'tax',coalesce(sum(tax_amount),0),
   'expenses',NULL,'limitation','Expense ledger integration unavailable; this is issued invoice sales, not profit, cash receipts or net sales after credits.') INTO result
   FROM public.invoices WHERE organization_id=p_org_id AND invoice_date BETWEEN start_day AND end_day AND status IN ('ISSUED','PARTIALLY_PAID','PAID');
  RETURN result;
 ELSIF p_tool='findPotentialDuplicatePayments' THEN
  SELECT count(*) INTO n FROM public.payments WHERE organization_id=p_org_id AND payment_date BETWEEN start_day AND end_day;
  IF n>1000 THEN RAISE EXCEPTION 'Narrow the date range' USING ERRCODE='54000'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]') INTO result FROM (
   SELECT payment_date,amount,payment_method,count(*) AS occurrences,array_agg(id ORDER BY id) AS ids
   FROM public.payments WHERE organization_id=p_org_id AND payment_date BETWEEN start_day AND end_day
   GROUP BY customer_id,payment_date,amount,payment_method HAVING count(*)>1 ORDER BY payment_date,amount LIMIT 25
  ) r;
  RETURN jsonb_build_object('groups',result,'limitation','Possible repeated payments only; same customer/date/amount/method does not prove an error. At most 25 groups.');
 ELSE
  SELECT count(*) INTO n FROM public.invoices WHERE organization_id=p_org_id AND
   ((invoice_id IS NOT NULL AND id=invoice_id) OR (p_tool='getOrganizationGstSummary' AND invoice_date BETWEEN start_day AND end_day AND status IN ('ISSUED','PARTIALLY_PAID','PAID')));
  IF n>250 THEN RAISE EXCEPTION 'Narrow the date range' USING ERRCODE='54000'; END IF;
  IF EXISTS(SELECT 1 FROM public.invoices i WHERE i.organization_id=p_org_id AND
   ((invoice_id IS NOT NULL AND i.id=invoice_id) OR (p_tool='getOrganizationGstSummary' AND i.invoice_date BETWEEN start_day AND end_day AND i.status IN ('ISSUED','PARTIALLY_PAID','PAID')))
   AND (SELECT count(*) FROM public.invoice_items l WHERE l.invoice_id=i.id)>100) THEN RAISE EXCEPTION 'Too many invoice lines' USING ERRCODE='54000'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]') INTO result FROM (
   SELECT i.id,i.invoice_number,i.invoice_date,i.status,i.subtotal,i.discount_amount,i.tax_amount,i.total_amount,i.total_paid,i.totals_version,
    i.gst_seller_state_code,i.gst_place_of_supply_code,
    coalesce((SELECT jsonb_agg(jsonb_build_object('quantity',l.quantity,'unitPrice',l.unit_price,'discountPercent',l.discount_percent,'taxRate',l.tax_rate,
     'lineSubtotal',l.line_subtotal,'lineTax',l.line_tax,'lineTotal',l.line_total,'documentDiscountShare',l.document_discount_share) ORDER BY l.id)
     FROM public.invoice_items l WHERE l.invoice_id=i.id),'[]') AS items
   FROM public.invoices i WHERE i.organization_id=p_org_id AND
   ((invoice_id IS NOT NULL AND i.id=invoice_id) OR (p_tool='getOrganizationGstSummary' AND i.invoice_date BETWEEN start_day AND end_day AND i.status IN ('ISSUED','PARTIALLY_PAID','PAID')))
   ORDER BY i.invoice_date,i.id
  ) r;
  RETURN jsonb_build_object('invoices',result,'limitation','Stored generic invoice ledger only; no filing, credit-note or specialty-ledger consolidation.');
 END IF;
END; $$;
REVOKE ALL ON FUNCTION public.atlas_ai_context(uuid),public.atlas_ai_set_enabled(uuid,boolean),public.atlas_ai_reserve(uuid,uuid,text,integer),public.atlas_ai_finish(uuid,uuid,text,text[],integer,integer),public.atlas_ai_read(uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.atlas_ai_context(uuid),public.atlas_ai_set_enabled(uuid,boolean),public.atlas_ai_reserve(uuid,uuid,text,integer),public.atlas_ai_finish(uuid,uuid,text,text[],integer,integer),public.atlas_ai_read(uuid,text,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
