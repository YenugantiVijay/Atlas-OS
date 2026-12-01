BEGIN;
-- Plan metadata never grants financial or cross-product permissions.
CREATE OR REPLACE FUNCTION public.atlas_ai_context(p_org_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE tier text; allowed boolean; cap integer; used integer;
 month_start timestamptz:=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
BEGIN
 IF NOT atlas_private.daily_session_current() OR NOT atlas_private.business_access(p_org_id) THEN
  RAISE EXCEPTION 'Assistant access unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.assert_financial_report_access(p_org_id);
 SELECT plan_tier, status='active' AND current_period_ends_at>now() AND plan_tier IN ('professional','enterprise_network')
 INTO tier,allowed FROM public.organization_subscriptions WHERE organization_id=p_org_id;
 allowed:=coalesce(allowed,false); cap:=CASE WHEN tier='professional' THEN 100 ELSE NULL END;
 SELECT count(*) INTO used FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND created_at>=month_start;
 RETURN jsonb_build_object('organizationId',p_org_id,'userId',auth.uid(),'role',public.get_user_org_role(p_org_id),
 'eligible',allowed,'plan',coalesce(tier,'starter'),'monthlyLimit',cap,'monthlyUsed',used,
 'monthlyRemaining',CASE WHEN cap IS NULL THEN NULL ELSE greatest(0,cap-used) END,
 'resetAt',(date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata','advanced',allowed AND tier='enterprise_network',
 'dailyLimit',CASE WHEN tier='enterprise_network' THEN 50 ELSE 20 END,
 'enabled',allowed AND coalesce((SELECT enabled FROM atlas_private.ai_workspace_settings WHERE organization_id=p_org_id),false));
END; $$;

CREATE OR REPLACE FUNCTION public.atlas_ai_reserve(p_org_id uuid,p_request_id uuid,p_model text,p_daily_limit integer DEFAULT 25) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx jsonb; day_start timestamptz:=date_trunc('day',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
BEGIN
 ctx:=public.atlas_ai_context(p_org_id);
 IF NOT coalesce((ctx->>'eligible')::boolean,false) THEN RAISE EXCEPTION 'AI requires an active Stride or Summit subscription' USING ERRCODE='42501'; END IF;
 IF NOT (ctx->>'enabled')::boolean THEN RAISE EXCEPTION 'Assistant disabled' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_model IS NULL OR p_model !~ '^gemini-[a-z0-9.-]{1,70}$' OR p_daily_limit IS NULL OR p_daily_limit NOT BETWEEN 1 AND 50 THEN
  RAISE EXCEPTION 'Invalid assistant request' USING ERRCODE='22023';
 END IF;
 -- All reservations serialize on a single lock: both user and org limits remain atomic across edge instances.
 PERFORM pg_advisory_xact_lock(731021,1);
 DELETE FROM atlas_private.ai_requests WHERE created_at<now()-interval '90 days';
 IF EXISTS(SELECT 1 FROM atlas_private.ai_requests WHERE request_id=p_request_id)
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND created_at>=day_start)>=least(p_daily_limit,(ctx->>'dailyLimit')::integer)
 OR ((ctx->>'monthlyLimit') IS NOT NULL AND (SELECT count(*) FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND created_at>=(date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'))>=(ctx->>'monthlyLimit')::integer)
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE user_id=auth.uid() AND created_at>=day_start)>=(ctx->>'dailyLimit')::integer
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE created_at>=day_start)>=500
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE user_id=auth.uid() AND created_at>now()-interval '1 minute')>=4
 OR (SELECT count(*) FROM atlas_private.ai_requests WHERE organization_id=p_org_id AND status='pending' AND created_at>now()-interval '90 seconds')>=2 THEN
  RAISE EXCEPTION 'Assistant limit reached' USING ERRCODE='54000';
 END IF;
 INSERT INTO atlas_private.ai_requests(request_id,organization_id,user_id,model) VALUES(p_request_id,p_org_id,auth.uid(),p_model);
END; $$;

DO $migration$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.atlas_ai_read(uuid,text,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,' ctx:=public.atlas_ai_context(p_org_id);',E' ctx:=public.atlas_ai_context(p_org_id);\n IF p_tool IN (''findPotentialDuplicatePayments'',''validateInvoiceTaxBreakdown'') AND NOT coalesce((ctx->>''advanced'')::boolean,false) THEN RAISE EXCEPTION ''Advanced AI requires Summit'' USING ERRCODE=''42501''; END IF;');
 IF position('Advanced AI requires Summit' in definition)=0 THEN RAISE EXCEPTION 'AI reader guard could not be installed'; END IF;
 EXECUTE definition;
 SELECT pg_get_functiondef('public.atlas_ai_set_enabled(uuid,boolean)'::regprocedure) INTO definition;
 definition:=replace(definition,' PERFORM public.atlas_ai_context(p_org_id);',E' IF p_enabled AND NOT coalesce((public.atlas_ai_context(p_org_id)->>''eligible'')::boolean,false) THEN RAISE EXCEPTION ''AI requires an active Stride or Summit subscription'' USING ERRCODE=''42501''; END IF;\n PERFORM public.atlas_ai_context(p_org_id);');
 IF position('AI requires an active Stride' in definition)=0 THEN RAISE EXCEPTION 'AI sharing guard could not be installed'; END IF;
 EXECUTE definition;
END; $migration$;
COMMIT;
