BEGIN;
ALTER TABLE atlas_private.workspace_products DROP CONSTRAINT workspace_products_product_check;
ALTER TABLE atlas_private.workspace_products ADD CONSTRAINT workspace_products_product_check CHECK(product IN ('electrical','electronics','hardware','retail-wholesale','agricultural-inputs','ecommerce','small-business','banner-print-studio','ice-cream-stalls','ice-cream-distribution','school','pharmacy','grocery','stationery','computer-hardware','furniture','fmcg','company'));
CREATE OR REPLACE FUNCTION atlas_private.product_for_category(category public.business_category_type) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE category::text WHEN 'electrical_retail' THEN 'electrical' WHEN 'electrical_wholesale_distributor' THEN 'electrical' WHEN 'hardware_electrical' THEN 'hardware' WHEN 'hardware_trade' THEN 'hardware' WHEN 'electronics_trade' THEN 'electronics' WHEN 'general_wholesale' THEN 'retail-wholesale' WHEN 'agricultural_inputs' THEN 'agricultural-inputs' WHEN 'ecommerce' THEN 'ecommerce' WHEN 'general_retail' THEN 'small-business' WHEN 'banner_print_studio' THEN 'banner-print-studio' WHEN 'ice_cream_stalls' THEN 'ice-cream-stalls' WHEN 'ice_cream_distribution' THEN 'ice-cream-distribution' WHEN 'school' THEN 'school' WHEN 'pharmacy_trade' THEN 'pharmacy' WHEN 'grocery_trade' THEN 'grocery' WHEN 'stationery_trade' THEN 'stationery' WHEN 'computer_hardware_trade' THEN 'computer-hardware' WHEN 'furniture_trade' THEN 'furniture' WHEN 'fmcg_trade' THEN 'fmcg' WHEN 'company_workforce' THEN 'company' END;
$$;


-- Existing ERP people modules stay available; a company subscription has its own product binding.
CREATE OR REPLACE FUNCTION atlas_private.business_access(p_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.can_read_organization_data(p_org)
 AND EXISTS(SELECT 1 FROM atlas_private.workspace_products p WHERE p.organization_id=p_org AND p.product NOT IN ('school','company'))
 AND NOT (public.user_has_org_role(p_org,'viewer') AND EXISTS(SELECT 1 FROM atlas_private.staff_portal_members a WHERE a.organization_id=p_org AND a.user_id=auth.uid()));
$$;
-- Definer RPCs can bypass table policies. Deny company workspaces at those commercial entry points too,
-- even when the caller omits or spoofs the product header. Existing ERP authorization is preserved.
CREATE FUNCTION atlas_private.require_commercial_product(p_org uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM atlas_private.workspace_products WHERE organization_id=p_org AND product='company') THEN RAISE EXCEPTION 'Atlas People does not include trading, stock or school products. Use a separately subscribed workspace.' USING ERRCODE='42501'; END IF;
END; $$;
REVOKE ALL ON FUNCTION atlas_private.require_commercial_product(uuid) FROM PUBLIC,anon,authenticated,service_role;
DO $guard$ DECLARE fn record; definition text; guarded text; arg text;
BEGIN
 FOR fn IN SELECT p.oid,p.proname,p.proargnames FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
 WHERE n.nspname IN ('public','atlas_private') AND p.prosecdef AND l.lanname='plpgsql'
 AND p.proargnames && ARRAY['p_org','p_org_id']
 AND p.proname ~ '(invoice|payment|sales_order|quotation|goods|stock|supplier|purchase|dashboard|receivables|financial|customer|counter|receipt)'
 AND p.proname !~ 'staff'
 LOOP
  arg:=CASE WHEN 'p_org_id'=ANY(fn.proargnames) THEN 'p_org_id' ELSE 'p_org' END;
  definition:=pg_get_functiondef(fn.oid);
  guarded:=regexp_replace(definition,'\mBEGIN\M',E'BEGIN\n  PERFORM atlas_private.require_commercial_product('||arg||E');\n','i');
  IF guarded=definition THEN RAISE EXCEPTION 'Commercial guard could not be installed in %',fn.proname; END IF;
  EXECUTE guarded;
 END LOOP;
END; $guard$;
CREATE OR REPLACE FUNCTION atlas_private.atlas_portal_access(p_org uuid,p_product text DEFAULT NULL,p_portal text DEFAULT 'workspace') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE product text; school_role text; portals jsonb:='[]';
BEGIN
 IF auth.uid() IS NULL OR NOT public.can_read_organization_data(p_org) THEN RAISE EXCEPTION 'Workspace access required' USING ERRCODE='42501'; END IF;
 SELECT p.product INTO product FROM atlas_private.workspace_products p WHERE p.organization_id=p_org;
 IF product IS NULL THEN RAISE EXCEPTION 'The workspace product has not been bound. Contact support.' USING ERRCODE='42501'; END IF;
 IF product='company' THEN
   IF public.user_has_org_role(p_org,'owner','admin') THEN portals:=portals||'["owner","workspace"]'::jsonb; END IF;
 ELSIF product='school' THEN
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
COMMIT;
