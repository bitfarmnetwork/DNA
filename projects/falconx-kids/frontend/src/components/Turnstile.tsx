import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string | undefined;
      remove: (id: string) => void;
    };
  }
}

const SITE_KEY = '0x4AAAAAAADnPIDROzhrhOdI'; // Cloudflare demo key — always passes in test mode
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Cloudflare Turnstile widget. Calls onToken(token) on success, onToken(null) on expiry/error. */
export default function Turnstile({ onToken }: { onToken: (token: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const cb = useRef(onToken);
  cb.current = onToken;

  useEffect(() => {
    let cancelled = false;
    const render = () => {
      if (cancelled || !ref.current || !window.turnstile) return;
      if (widgetId.current !== undefined) return;
      widgetId.current = window.turnstile.render(ref.current, {
        sitekey: SITE_KEY,
        callback: (token: string) => cb.current(token),
        'expired-callback': () => cb.current(null),
        'error-callback': () => cb.current(null),
        theme: 'light',
      });
    };
    if (window.turnstile) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
      if (!script) {
        script = document.createElement('script');
        script.src = SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
      return () => {
        cancelled = true;
        script?.removeEventListener('load', render);
      };
    }
    return () => {
      cancelled = true;
      if (widgetId.current !== undefined) {
        try {
          window.turnstile?.remove(widgetId.current);
        } catch {
          /* ignore */
        }
        widgetId.current = undefined;
      }
    };
  }, []);

  return <div ref={ref} className="min-h-[65px]" />;
}
