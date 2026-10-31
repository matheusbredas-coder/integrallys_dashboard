"use client";

import { useState } from "react";

/** Her WhatsApp photo, or her initial when she has none (or the link expired). */
export function Avatar({ src, name, size = 49 }: { src: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initial = /\p{L}/u.test(name.trim()[0] ?? "") ? name.trim()[0].toUpperCase() : null;
  return (
    <div className="wa-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- WhatsApp's own CDN link, short-lived
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : initial ?? (
        <svg viewBox="0 0 24 24" width={size * 0.55} height={size * 0.55} fill="currentColor"><circle cx="12" cy="8" r="4.2" /><path d="M3.5 21c.8-4.4 4.2-7 8.5-7s7.7 2.6 8.5 7z" /></svg>
      )}
    </div>
  );
}
