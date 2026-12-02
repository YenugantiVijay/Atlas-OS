import { useEffect, useRef, useState } from 'react';
import RequestDemoForm from './RequestDemoForm';

export default function DemoDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [context, setContext] = useState<{ industry?: string; tier?: string; billing?: string; key: number } | null>(null);
  useEffect(() => {
    const open = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target === '_blank') return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.pathname.replace(/\/$/, '') !== '/request-demo') return;
      event.preventDefault();
      trigger.current = link;
      setContext({ industry: url.searchParams.get('industry') || undefined, tier: url.searchParams.get('tier') || undefined, billing: url.searchParams.get('billing') || undefined, key: Date.now() });
      dialog.current?.showModal();
    };
    document.addEventListener('click', open);
    return () => document.removeEventListener('click', open);
  }, []);
  return <dialog ref={dialog} aria-label="Arrange a walkthrough" className="demo-dialog" onClose={() => { setContext(null); trigger.current?.focus(); }} onClick={event => {
    if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) event.currentTarget.close();
    }
  }}>
    <button type="button" autoFocus aria-label="Close enquiry form" className="demo-dialog__close" onClick={() => dialog.current?.close()}>×</button>
    {context && <RequestDemoForm idPrefix="demo-dialog-" key={context.key} initialIndustry={context.industry} initialTier={context.tier} initialBilling={context.billing} />}
  </dialog>;
}
