BEGIN;
CREATE FUNCTION atlas_private.owner_operations() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT atlas_private.owner_console_gate() OR coalesce(auth.jwt()->>'aal','')<>'aal2' THEN
  RAISE EXCEPTION 'Owner access and authenticator verification required' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object(
  'observed_at',now(),
  'pending_declarations',(SELECT count(*) FROM public.organization_eligibility WHERE status::text IN ('pending','review_required')),
  'trial_workspaces',(SELECT count(*) FROM public.organization_subscriptions WHERE status::text='trialing' AND trial_ends_at>now()),
  'active_members',(SELECT count(DISTINCT user_id) FROM public.memberships WHERE is_active),
  'student_records',(SELECT count(*) FROM atlas_school.students),
  'staff_records',(SELECT count(*) FROM public.staff_profiles),
  'stock_movements',(SELECT count(*) FROM public.stock_movements),
  'issued_invoices',(SELECT count(*) FROM public.invoices WHERE status::text IN ('ISSUED','PARTIALLY_PAID','PAID')),
  'owner_seats',(SELECT count(*) FROM atlas_private.owner_console_accounts),
  'tables_without_rls',(SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname IN ('public','atlas_private','atlas_school') AND NOT c.relrowsecurity),
  'industries',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.product) FROM(SELECT product,count(*) AS workspaces FROM atlas_private.workspace_products GROUP BY product)t),'[]'),
  'queue',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.priority,t.ends_at NULLS FIRST,t.id) FROM(
   SELECT o.id,o.name,e.business_category::text AS category,
    CASE WHEN e.status::text IN ('pending','review_required') THEN 'Declaration review' WHEN (CASE WHEN s.status::text='trialing' THEN s.trial_ends_at WHEN s.status::text='past_due' THEN s.grace_period_ends_at ELSE s.current_period_ends_at END)<=now() THEN 'Access expired' ELSE 'Access ending' END AS reason,
    CASE WHEN s.status::text='trialing' THEN s.trial_ends_at WHEN s.status::text='past_due' THEN s.grace_period_ends_at ELSE s.current_period_ends_at END AS ends_at,
    CASE WHEN e.status::text IN ('pending','review_required') THEN 0 ELSE 1 END priority
   FROM public.organizations o LEFT JOIN public.organization_eligibility e ON e.organization_id=o.id LEFT JOIN public.organization_subscriptions s ON s.organization_id=o.id
   WHERE e.status::text IN ('pending','review_required') OR (CASE WHEN s.status::text='trialing' THEN s.trial_ends_at WHEN s.status::text='past_due' THEN s.grace_period_ends_at WHEN s.status::text='active' THEN s.current_period_ends_at END <=now()+interval '14 days')
   ORDER BY priority,ends_at NULLS FIRST,o.id LIMIT 12
  )t),'[]'),
  'events',coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id DESC) FROM(
   SELECT e.id::text,e.action,e.entity_id,e.created_at,a.slot AS actor_seat,o.name AS workspace
   FROM atlas_private.owner_console_events e LEFT JOIN atlas_private.owner_console_accounts a ON a.user_id=e.actor_id LEFT JOIN atlas_private.atlas_plan_purchases p ON p.id=e.entity_id LEFT JOIN atlas_private.client_support_tickets t ON t.id=e.entity_id LEFT JOIN public.organizations o ON o.id=coalesce(p.organization_id,t.organization_id,e.entity_id)
   WHERE e.action<>'ai_input' ORDER BY e.created_at DESC,e.id DESC LIMIT 30
  )t),'[]')
 );
END; $$;
REVOKE ALL ON FUNCTION atlas_private.owner_operations() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION atlas_private.owner_operations() TO authenticated;
CREATE FUNCTION public.owner_operations() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT atlas_private.owner_operations(); $$;
REVOKE ALL ON FUNCTION public.owner_operations() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.owner_operations() TO authenticated;
COMMIT;
