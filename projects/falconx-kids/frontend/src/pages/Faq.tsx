import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { FAQS } from '../data/content';

export default function Faq() {
  const [open, setOpen] = useState(0);
  document.title = 'Soalan Lazim — FalconX Kids Malaysia';
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="text-center">
        <span className="chip bg-mango-400/25 font-display text-mango-600">Soalan Lazim</span>
        <h1 className="mt-2 font-display text-4xl font-extrabold text-plum-950">Kami Ada Jawapannya</h1>
      </div>
      <div className="mt-8 space-y-3">
        {FAQS.map((f, i) => (
          <div key={i} className="card overflow-hidden">
            <button
              className="flex w-full items-center justify-between gap-4 p-5 text-left font-display text-lg font-bold text-plum-950"
              onClick={() => setOpen(open === i ? -1 : i)}
              aria-expanded={open === i}
            >
              {f.q}
              <ChevronDown className={`h-5 w-5 shrink-0 text-flame-500 transition-transform ${open === i ? 'rotate-180' : ''}`} />
            </button>
            {open === i && <p className="px-5 pb-5 leading-relaxed text-plum-900/75">{f.a}</p>}
          </div>
        ))}
      </div>
      <p className="mt-8 text-center text-sm font-semibold text-plum-900/70">
        Tidak jumpa jawapan? WhatsApp kami di nombor yang dipaparkan dalam footer — sebut No. Pesanan anda jika ada.
      </p>
    </div>
  );
}
