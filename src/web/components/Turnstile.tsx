// Cloudflare Turnstile: a privacy-friendly "are you a person" check for signed-out visitors.
import { useEffect, useRef } from 'react';
import { getConfig } from '../api';

interface TurnstileApi { render(el: HTMLElement, o: Record<string, unknown>): string; remove(id: string): void; reset(id: string): void }
declare global { interface Window { turnstile?: TurnstileApi } }

let script: Promise<void> | null = null;
function loadScript(): Promise<void> {
  script ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = () => resolve(); s.onerror = () => { script = null; reject(new Error('blocked')); };
    document.head.append(s);
  });
  return script;
}

/** Token sent when no site key is configured. Only the local test secret accepts it; a real secret rejects it. */
export const DEV_TOKEN = 'local-development-token';

export function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | null = null, gone = false;
    (async () => {
      const key = (await getConfig().catch(() => null))?.turnstileSiteKey;
      if (!key) { onToken(DEV_TOKEN); return; }
      await loadScript();
      if (gone || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: key, callback: (t: string) => onToken(t),
        'expired-callback': () => onToken(null), 'error-callback': () => onToken(null),
      });
    })().catch(() => onToken(null));
    return () => { gone = true; if (id && window.turnstile) window.turnstile.remove(id); };
  }, [onToken]);
  return <div ref={box} className="turnstile" />;
}
