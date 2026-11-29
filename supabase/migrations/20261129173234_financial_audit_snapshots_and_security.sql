BEGIN;
ALTER TABLE public.invoices ADD COLUMN seller_snapshot jsonb,ADD COLUMN buyer_snapshot jsonb;
CREATE FUNCTION public.guard_invoice_identity_snapshots() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.status::text<>'DRAFT' THEN
  IF NEW.seller_snapshot IS DISTINCT FROM OLD.seller_snapshot OR NEW.buyer_snapshot IS DISTINCT FROM OLD.buyer_snapshot THEN
   RAISE EXCEPTION 'Issued invoice identity snapshots are immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 NEW.seller_snapshot:=NULL; NEW.buyer_snapshot:=NULL;
 IF NEW.status::text IN ('ISSUED','PARTIALLY_PAID','PAID') THEN
  SELECT jsonb_build_object('id',o.id,'name',o.name,'legalName',o.legal_name,'gstin',o.gstin,'addressLine1',o.address_line1,'city',o.city,'state',o.state,'pincode',o.pincode,'phone',o.phone,'email',o.email) INTO NEW.seller_snapshot FROM public.organizations o WHERE o.id=NEW.organization_id;
  SELECT to_jsonb(c)-'pan'-'credit_limit'-'credit_days' INTO NEW.buyer_snapshot FROM public.customers c WHERE c.id=NEW.customer_id AND c.organization_id=NEW.organization_id;
  IF NEW.seller_snapshot IS NULL OR NEW.buyer_snapshot IS NULL THEN RAISE EXCEPTION 'Invoice supplier and recipient identity required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_invoice_identity_snapshots BEFORE INSERT OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_identity_snapshots();
REVOKE ALL ON FUNCTION public.guard_invoice_identity_snapshots() FROM PUBLIC,anon,authenticated;
ALTER FUNCTION public.require_workspace_aal2() SECURITY INVOKER;
DROP INDEX public.idx_payment_allocations_inv_id;
CREATE OR REPLACE FUNCTION public.confirm_invoice_gst_jurisdiction(p_org_id uuid, p_invoice_id uuid, p_place_of_supply_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  invoice_row public.invoices%ROWTYPE;
  seller_state text;
BEGIN
  IF auth.uid() IS NULL OR coalesce(public.get_user_org_role(p_org_id), '') NOT IN ('owner', 'admin', 'accounts') THEN
    RAISE EXCEPTION 'An active owner, admin, or accounts membership is required' USING ERRCODE = '42501';
  END IF;

  IF p_place_of_supply_code IS NULL OR p_place_of_supply_code !~ '^(0[1-9]|1[0-9]|2[0-4679]|3[0-8]|97|99)$' THEN
    RAISE EXCEPTION 'Choose a valid invoice place of supply' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO invoice_row
  FROM public.invoices
  WHERE id = p_invoice_id AND organization_id = p_org_id
  FOR UPDATE;
  IF NOT FOUND OR invoice_row.status NOT IN ('ISSUED', 'PARTIALLY_PAID', 'PAID') THEN
    RAISE EXCEPTION 'An issued invoice in this workspace is required' USING ERRCODE = '22023';
  END IF;

  IF invoice_row.gst_place_of_supply_code IS NOT NULL THEN
    IF invoice_row.gst_place_of_supply_code <> p_place_of_supply_code THEN
      RAISE EXCEPTION 'The confirmed place of supply cannot be changed' USING ERRCODE = '23514';
    END IF;
    seller_state := invoice_row.gst_seller_state_code;
  ELSE
    SELECT left(upper(btrim(coalesce(invoice_row.seller_snapshot->>'gstin',gstin))), 2) INTO seller_state
    FROM public.organizations WHERE id = p_org_id
      AND upper(btrim(coalesce(invoice_row.seller_snapshot->>'gstin',gstin))) ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$';
    IF seller_state IS NULL OR seller_state !~ '^(0[1-9]|1[0-9]|2[0-4679]|3[0-8]|97|99)$' THEN
      RAISE EXCEPTION 'A valid seller GSTIN is required' USING ERRCODE = '22023';
    END IF;

    UPDATE public.invoices
    SET gst_place_of_supply_code = p_place_of_supply_code, gst_seller_state_code = seller_state
    WHERE id = p_invoice_id AND organization_id = p_org_id;

    INSERT INTO public.audit_events (organization_id, actor_id, action, entity_type, entity_id, details)
    VALUES (p_org_id, auth.uid(), 'CONFIRM_INVOICE_GST_JURISDICTION', 'INVOICE', p_invoice_id,
      jsonb_build_object('place_of_supply_code', p_place_of_supply_code, 'seller_state_code', seller_state));
  END IF;

  RETURN jsonb_build_object('place_of_supply_code', p_place_of_supply_code, 'seller_state_code', seller_state);
END;
$$;

COMMIT;
