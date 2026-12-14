// Tiny motion layer: 3D tilt that follows the pointer, and fade-up reveal as things scroll into view.
// Both switch themselves off for people who ask their device for reduced motion.
export function initMotion(): void {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hover = matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (!reduce && hover) {
    let current: HTMLElement | null = null;
    const rest = (el: HTMLElement) => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); el.classList.remove('tilting'); };
    document.addEventListener('pointermove', (e) => {
      const el = (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tilt]') : null);
      if (current && current !== el) rest(current);
      current = el;
      if (!el) return;
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      el.classList.add('tilting');
      el.style.setProperty('--ry', `${(x * 12).toFixed(2)}deg`); el.style.setProperty('--rx', `${(-y * 9).toFixed(2)}deg`);
      el.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(0)}%`); el.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(0)}%`);
    }, { passive: true });
    document.addEventListener('pointerleave', () => { if (current) rest(current); current = null; }, true);
  }

  const show = (el: Element) => el.classList.add('in');
  const io = 'IntersectionObserver' in window && !reduce
    ? new IntersectionObserver((entries) => { for (const en of entries) if (en.isIntersecting) { show(en.target); io!.unobserve(en.target); } }, { rootMargin: '0px 0px -6% 0px' })
    : null;
  const watch = (el: Element) => { if (el.classList.contains('in')) return; if (io) io.observe(el); else show(el); };
  const scan = (root: ParentNode) => root.querySelectorAll('.reveal').forEach(watch);
  scan(document);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof HTMLElement) { if (n.classList.contains('reveal')) watch(n); scan(n); } });
  }).observe(document.body, { childList: true, subtree: true });
  // Safety net: never leave content hidden if the observer misses something.
  setTimeout(() => document.querySelectorAll('.reveal:not(.in)').forEach(show), 3500);
}
