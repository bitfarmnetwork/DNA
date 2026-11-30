const ABBREV: Record<string, string> = {
  pending_payment: 'Menunggu Bayaran',
  payment_submitted: 'Bayaran Dihantar',
  under_review: 'Dalam Semakan',
  paid: 'Berjaya',
  expired: 'Tamat Tempoh',
  cancelled: 'Dibatalkan',
  paid_after_expiry: 'Lewat Diterima',
  refunded: 'Dipulangkan',
};

export function StatusBadge({ status, size = 'sm' }: { status: string; size?: 'sm' | 'md' }) {
  const styles: Record<string, string> = {
    pending_payment: 'bg-mango-400/20 text-mango-600',
    payment_submitted: 'bg-sky-400/20 text-sky-300',
    under_review: 'bg-indigo-400/20 text-indigo-300',
    paid: 'bg-emerald-400/20 text-emerald-300',
    expired: 'bg-orange-400/20 text-orange-300',
    cancelled: 'bg-rose-400/20 text-rose-300',
    paid_after_expiry: 'bg-teal-400/20 text-teal-300',
    refunded: 'bg-stone-400/20 text-stone-300',
  };
  return (
    <span className={`chip ${styles[status] ?? 'bg-white/10 text-white'} ${size === 'md' ? 'px-4 py-1.5 text-sm' : ''} font-display border border-white/10`}>
      {ABBREV[status] ?? status}
    </span>
  );
}

export function StatCard({ label, value, accent, sub }: { label: string; value: string; accent?: string; sub?: string }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-cream-100/50">{label}</p>
      <p className={`mt-1.5 font-display text-2xl font-black ${accent ?? 'text-cream-100'}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs font-semibold text-cream-100/50">{sub}</p>}
    </Card>
  );
}

/** Section heading inside admin */
export function AdminHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-cream-100 sm:text-3xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-cream-100/60">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur ${className}`}>{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-bold text-cream-100/80">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-cream-100/50">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-xl border border-white/15 bg-plum-950/60 px-3.5 py-2.5 text-sm text-cream-100 placeholder:text-cream-100/30 focus:border-mango-400 focus:outline-none';

export const btnCls =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-mango-400 px-4 py-2.5 text-sm font-extrabold text-plum-950 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40';

export const btnGhost =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-cream-100/80 transition-colors hover:bg-white/10 disabled:opacity-40';

export const btnDanger =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500/90 px-4 py-2.5 text-sm font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-40';
