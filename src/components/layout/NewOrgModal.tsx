import { productEntry } from '@/lib/portal-entry';
import React, { useState, useRef } from 'react';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useOrg } from '@/features/organizations/OrgContext';
import { useToast } from '@/components/ui/Toast';
import { BusinessCategory } from '@/types';
import { BUSINESS_CATEGORIES, BUSINESS_CATEGORY_OPTIONS, DEFAULT_BUSINESS_CATEGORY } from '@/lib/business-categories';
import { validateBusinessTaxIdentifiers, maskPan } from '@/lib/validation';

export interface NewOrgModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NewOrgModal: React.FC<NewOrgModalProps> = ({ isOpen, onClose }) => {
  const { createOrganization } = useOrg();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [pincode, setPincode] = useState('');
  const [businessCategory, setBusinessCategory] =
    useState<BusinessCategory>(productEntry()==='company'?'company_workforce':DEFAULT_BUSINESS_CATEGORY);
  const [sellsElectricalProducts, setSellsElectricalProducts] = useState(false);
  const [productLines, setProductLines] = useState<string[]>(() => BUSINESS_CATEGORIES[productEntry()==='company'?'company_workforce':DEFAULT_BUSINESS_CATEGORY].products.slice(0, 2));
  const [customTagInput, setCustomTagInput] = useState('');
  const changeBusinessCategory = (category: BusinessCategory) => {
    if (category === businessCategory) return;
    setBusinessCategory(category);
    setSellsElectricalProducts(BUSINESS_CATEGORIES[category].electrical);
    setProductLines(BUSINESS_CATEGORIES[category].products.slice(0, 2));
    setCustomTagInput('');
  };


  // Statutory PAN Exception State
  const [requestPanException, setRequestPanException] = useState(false);
  const [panExceptionReason, setPanExceptionReason] = useState<string>('GOVERNMENT_EXEMPT_ENTITY');
  const [panExceptionReference, setPanExceptionReference] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyConflict, setIdempotencyConflict] = useState(false);

  // Maintain one idempotency key per logical creation attempt across network retries
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'atlas-client-' + Date.now()
  );

  const toggleProductLine = (item: string) => {
    setProductLines((prev) =>
      prev.includes(item) ? prev.filter((p) => p !== item) : [...prev, item]
    );
  };

  const addCustomTag = () => {
    const trimmed = customTagInput.trim();
    if (trimmed && !productLines.includes(trimmed)) {
      setProductLines((prev) => [...prev, trimmed]);
      setCustomTagInput('');
    }
  };

  const removeProductLine = (item: string) => {
    setProductLines((prev) => prev.filter((p) => p !== item));
  };

  const resetForm = () => {
    setName('');
    setLegalName('');
    setGstin('');
    setPan('');
    setPhone('+91 ');
    setEmail('');
    setCity('');
    setState('');
    setAddressLine1('');
    setPincode('');
    setBusinessCategory(productEntry()==='company'?'company_workforce':DEFAULT_BUSINESS_CATEGORY);
    setSellsElectricalProducts(false);
    setProductLines(BUSINESS_CATEGORIES[productEntry()==='company'?'company_workforce':DEFAULT_BUSINESS_CATEGORY].products.slice(0, 2));
    setCustomTagInput('');
    setRequestPanException(false);
    setPanExceptionReason('GOVERNMENT_EXEMPT_ENTITY');
    setPanExceptionReference('');
    setIdempotencyConflict(false);
    // Generate fresh idempotency key for the next attempt
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || idempotencyConflict) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast('error', 'Organization Name Required', 'Please enter a valid organization name.');
      return;
    }

    const trimmedGstin = gstin.trim().toUpperCase();
    const rawPan = pan.trim().toUpperCase();

    const taxCheck = validateBusinessTaxIdentifiers({
      gstin: trimmedGstin || undefined,
      pan: rawPan || undefined,
      requirePan: true,
      allowException: requestPanException,
      exceptionReason: requestPanException ? panExceptionReason : undefined,
      exceptionReference: requestPanException ? panExceptionReference : undefined,
    });

    if (!taxCheck.valid) {
      showToast('error', 'Tax Identifier Error', taxCheck.error || 'Invalid business tax identifiers.');
      return;
    }

    const effectivePan = taxCheck.effectivePan;

    setIsSubmitting(true);
    try {
      await createOrganization({
        name: trimmedName,
        legalName: legalName.trim() || undefined,
        gstin: trimmedGstin || undefined,
        pan: effectivePan || undefined,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        addressLine1: addressLine1.trim() || undefined,
        pincode: pincode.trim() || undefined,
        currency: 'INR',
        businessCategory,
        sellsElectricalProducts,
        productLines,
        idempotencyKey: idempotencyKeyRef.current,
        panExceptionReason: requestPanException ? panExceptionReason : undefined,
        panExceptionReference: requestPanException ? panExceptionReference : undefined,
      });

      showToast('success', 'Organization Created', `Switched to newly created organization: ${trimmedName}`);
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const sanitized = effectivePan ? msg.replace(new RegExp(effectivePan, 'g'), maskPan(effectivePan)) : msg;
      if (sanitized.includes('ERR_IDEMPOTENCY_CONFLICT')) {
        setIdempotencyConflict(true);
      } else {
        showToast('error', 'Failed to create organization', sanitized);
      }
      // NOTE: idempotencyKeyRef.current is preserved intentionally across retries
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Create Business Organization"
      description="Set up a workspace with its own inventory, orders, and customer ledger."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Business Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Balaji Electrical & Hardware Agencies"
          disabled={isSubmitting}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="business-category" className="block text-xs font-semibold text-content-primary mb-1">
              Business Category
            </label>
            <select
              id="business-category"
              value={businessCategory}
              onChange={(e) => changeBusinessCategory(e.target.value as BusinessCategory)}
              disabled={isSubmitting}
              className="w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-xs text-content-primary focus:border-atlas-500 focus:outline-hidden focus:ring-1 focus:ring-atlas-500"
            >
              {BUSINESS_CATEGORY_OPTIONS.filter(cat=>productEntry()!=='company'||cat.id==='company_workforce').map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>

          {BUSINESS_CATEGORIES[businessCategory].electrical && <div className="flex items-center pt-5">
            <label className="flex items-center gap-2 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={sellsElectricalProducts}
                onChange={(e) => setSellsElectricalProducts(e.target.checked)}
                disabled={isSubmitting || businessCategory === 'hardware_electrical'}
                className="h-4 w-4 rounded border-border text-atlas-600 focus:ring-atlas-500"
              />
              <span className="text-content-secondary font-medium">
                Sells electrical products
              </span>
            </label>
          </div>}
        </div>

        {/* Product Lines Selector */}
        <div className="space-y-2 pt-1 border-t border-border/60">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-content-primary">
              Declared Product Lines
            </label>
            <span className="text-2xs text-content-muted">
              {productLines.length} selected
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BUSINESS_CATEGORIES[businessCategory].products.map((item) => {
              const isSelected = productLines.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleProductLine(item)}
                  className={`px-2 py-0.5 rounded-md text-xs font-medium transition-colors border ${
                    isSelected
                      ? 'bg-atlas-100 text-atlas-800 border-atlas-300 font-semibold'
                      : 'bg-surface-card text-content-secondary border-border hover:bg-surface-panel'
                  }`}
                >
                  {isSelected ? '✓ ' : '+ '}
                  {item}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Input
              value={customTagInput}
              onChange={(e) => setCustomTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomTag();
                }
              }}
              placeholder="Add product line (e.g. Inverters)"
              disabled={isSubmitting}
              className="text-xs flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={addCustomTag}
              disabled={!customTagInput.trim()}
              leftIcon={<Plus className="w-3.5 h-3.5" />}
            >
              Add
            </Button>
          </div>

          {productLines.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {productLines.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-atlas-50 border border-atlas-200 text-atlas-700 text-[11px]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeProductLine(tag)}
                    className="text-atlas-400 hover:text-atlas-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {sellsElectricalProducts && productLines.length === 0 && (
            <p className="text-2xs text-amber-700 bg-amber-50 p-2 rounded-md border border-amber-200">
              Notice: Submitting with zero product lines will place eligibility under manual review.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Input
            label="Legal Entity Name"
            value={legalName}
            onChange={(e) => setLegalName(e.target.value)}
            placeholder="e.g. Balaji Electricals Pvt Ltd"
            disabled={isSubmitting}
          />
          <Input
            label="GSTIN (15 characters)"
            value={gstin}
            onChange={(e) => {
              const val = e.target.value.toUpperCase();
              setGstin(val);
              if (val.length >= 12 && !pan) {
                const derived = val.substring(2, 12);
                if (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(derived)) {
                  setPan(derived);
                }
              }
            }}
            placeholder="29ABCDE1234F1Z5"
            disabled={isSubmitting}
          />
          <Input
            label={`PAN (10 characters)${requestPanException ? '' : ' *'}`}
            value={pan}
            onChange={(e) => setPan(e.target.value.toUpperCase())}
            placeholder="ABCDE1234F"
            disabled={isSubmitting || requestPanException}
          />
        </div>

        {/* Statutory PAN Exemption Request */}
        <div className="pt-0.5">
          <label className="flex items-center gap-2 cursor-pointer text-xs text-content-secondary select-none">
            <input
              type="checkbox"
              checked={requestPanException}
              onChange={(e) => setRequestPanException(e.target.checked)}
              className="rounded border-border text-atlas-600 focus:ring-atlas-500"
              disabled={isSubmitting}
            />
            <span>Request documented statutory tax identity exemption (subject to platform manual review)</span>
          </label>
          {requestPanException && (
            <div className="mt-2 p-2.5 rounded-lg bg-amber-50/60 border border-amber-200/80 space-y-2 animate-in fade-in duration-150">
              <div className="text-[11px] text-amber-800 font-medium leading-relaxed">
                If operating under an official statutory exemption, provide details below for platform compliance review.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-2xs font-semibold text-content-secondary mb-1">
                    Exemption Reason *
                  </label>
                  <select
                    value={panExceptionReason}
                    onChange={(e) => setPanExceptionReason(e.target.value)}
                    disabled={isSubmitting}
                    className="w-full text-xs rounded-lg border border-border bg-surface-card p-1.5 text-content-primary"
                  >
                    <option value="GOVERNMENT_EXEMPT_ENTITY">Government Undertaking / Public Body</option>
                    <option value="INFORMAL_SECTOR_MICRO_ENTERPRISE">Informal Micro-Enterprise / Artisan</option>
                    <option value="PAN_ISSUANCE_IN_PROGRESS">PAN Application / Issuance in Progress</option>
                  </select>
                </div>
                <Input
                  label="Exemption Reference *"
                  value={panExceptionReference}
                  onChange={(e) => setPanExceptionReference(e.target.value)}
                  placeholder="e.g. ACK-2026-987654 or Order Ref"
                  disabled={isSubmitting}
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            disabled={isSubmitting}
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="billing@distributor.in"
            disabled={isSubmitting}
          />
        </div>

        <Input
          label="Shop / Warehouse Address"
          value={addressLine1}
          onChange={(e) => setAddressLine1(e.target.value)}
          placeholder="Shop 14, Electrical Market Road"
          disabled={isSubmitting}
        />

        <div className="grid grid-cols-3 gap-3">
          <Input
            label="City"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Enter city"
            disabled={isSubmitting}
          />
          <Input
            label="State"
            value={state}
            onChange={(e) => setState(e.target.value)}
            placeholder="Enter state"
            disabled={isSubmitting}
          />
          <Input
            label="Pincode"
            value={pincode}
            onChange={(e) => setPincode(e.target.value)}
            placeholder="Enter pincode"
            disabled={isSubmitting}
          />
        </div>

        {idempotencyConflict && (
          <div
            data-testid="idempotency-conflict-alert"
            className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-sm space-y-2 text-slate-800 dark:text-slate-200"
          >
            <div className="flex items-start gap-2 text-amber-600 dark:text-amber-400 font-medium">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>Identity Conflict with Previous Attempt</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Core organization details (Name, Legal Name, GSTIN, or PAN) were modified after a previous submission.
              Because the previous attempt may have already created an organization on the server, modifying core details requires an explicit confirmation to start a fresh creation attempt with a new tracking key.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => {
                  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
                    idempotencyKeyRef.current = crypto.randomUUID();
                  }
                  setIdempotencyConflict(false);
                  showToast(
                    'info',
                    'New Attempt Initialized',
                    'Assigned a fresh idempotency key. You may now submit your organization.'
                  );
                }}
              >
                Confirm New Attempt
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIdempotencyConflict(false)}
              >
                Keep Reviewing
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-4 border-t border-border mt-5">
          <Button type="button" variant="outline" onClick={handleClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={isSubmitting}
            disabled={isSubmitting || idempotencyConflict}
          >
            Create Organization
          </Button>
        </div>
      </form>
    </Modal>
  );
};
