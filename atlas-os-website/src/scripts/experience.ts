import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

export function initExperience() {
  const hero = document.querySelector<HTMLElement>('[data-motion-hero]');
  if (!hero) return;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const media = gsap.matchMedia();
  media.add('(prefers-reduced-motion: no-preference)', () => {
    const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
    intro.from('[data-hero-line]', { yPercent: 110, rotate: 3, duration: 1.2, stagger: .17 })
      .from('.hero-kicker, .motion-hero-copy, .motion-hero-actions', { opacity: 0, y: 18, duration: .7, stagger: .1 }, .5)
      .from('.hero-workflow-card', { opacity: 0, y: 40, rotate: -3, duration: .9, stagger: .12 }, .8)
      .from('.hero-orbit', { scale: .1, rotate: -100, opacity: 0, duration: 1.1, stagger: .15 }, .2);
    gsap.to('.hero-orbit-one', { rotation: 100, y: -65, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 1 } });
    gsap.to('.hero-orbit-two', { rotation: -45, y: 80, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 1 } });
    gsap.from('.supplier-section > div > div:last-child', { rotate: -5, x: 35, ease: 'none', scrollTrigger: { trigger: '.supplier-section', start: 'top bottom', end: 'center center', scrub: 1 } });
    gsap.to('.hero-workflow', { y: -30, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 1 } });
  });

  // One wheel gesture advances one chapter. Momentum cannot skip chapters.
  // Oversized sections and nested controls retain their normal scrolling.
  let locked = false;
  let previousScrollBehavior: string | undefined;
  const restoreScroll = () => {
    if (previousScrollBehavior !== undefined) { document.documentElement.style.scrollBehavior = previousScrollBehavior; previousScrollBehavior = undefined; }
  };
  let quiet: ReturnType<typeof setTimeout>;
  let tween: gsap.core.Tween | undefined;
  const reset = () => { clearTimeout(quiet); quiet = setTimeout(() => { locked = false; }, 220); };
  const stop = () => { tween?.kill(); tween = undefined; locked = false; restoreScroll(); };
  const wheel = (event: WheelEvent) => {
    if (preference.matches || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || Math.abs(event.deltaY) < 8) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('dialog, input, textarea, select, [role="dialog"], [role="menu"], nav')) return;
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 2) return;
    }
    if (locked) { event.preventDefault(); reset(); return; }
    const chapters = [...document.querySelectorAll<HTMLElement>('[data-chapter]')];
    const direction = Math.sign(event.deltaY);
    const header = document.querySelector('header')?.getBoundingClientRect().height || 80;
    const top = window.scrollY + header;
    const points = chapters.map(el => el.getBoundingClientRect().top + window.scrollY - header);
    const index = chapters.findIndex((_, i) => top >= points[i] + header - 3 && top < (points[i + 1] ?? Infinity) + header - 3);
    if (index < 0) return;
    const current = chapters[index];
    const bottom = current.getBoundingClientRect().bottom;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    let next = index + direction;
    if (direction > 0 && bottom > innerHeight + 24 && window.scrollY + delta < (points[next] ?? Infinity)) return;
    if (direction < 0 && window.scrollY > points[index] + 24) {
      if (window.scrollY + delta > points[index]) return;
      next = index;
    }
    if (next < 0 || next >= points.length) return;
    event.preventDefault(); locked = true;
    previousScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    tween = gsap.to(window, { scrollTo: { y: Math.max(0, points[next]), autoKill: false }, duration: .85, ease: 'power2.inOut', onComplete: () => { restoreScroll(); reset(); }, onInterrupt: () => { restoreScroll(); reset(); } });
  };
  window.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', stop);
  window.addEventListener('touchstart', stop, { passive: true });
  preference.addEventListener('change', stop);
  window.addEventListener('pagehide', (event) => { stop(); if (event.persisted) return; media.revert(); window.removeEventListener('wheel', wheel); window.removeEventListener('keydown', stop); window.removeEventListener('touchstart', stop); preference.removeEventListener('change', stop); clearTimeout(quiet); });
}
