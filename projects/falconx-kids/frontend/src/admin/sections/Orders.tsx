import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../api';
import { rm, formatDate } from '../../lib/format';
import { AdminHead, Card, StatusBadge, inputCls } from '../ui';

const STATUS_OPTIONS = [
  { value: '', label: 'Semua Status' },
  { value: 'pending_payment', label: 'Menunggu Bayaran' },
  { value: 'payment_submitted', label: 'Bayaran Dihantar' },
  { value: 'under_review', label: 'Dalam Semakan' },
  { value: 'paid', label: 'Berjaya' },
  { value: 'paid_after_expiry', label: 'Lewat Diterima' },
  { value: 'expired', label: 'Tamat Tempoh' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'refunded', label: 'Dipulangkan' },
];

export default function Orders() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ orders: any[]; hasMore: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(() => {
    setLoading(true);
    api.adminOrders({ status: status || undefined, q: q || undefined, page })
      .then((d: any) => setData(d))
      .catch(() => setData({ orders: [], hasMore: false }))
      .finally(() => setLoading(false));
  }, [status, q, page]);

  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  // reload when tab regains focus (merchant approving on the go)
  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  return (
    <div>
      <AdminHead title="Pesanan" sub="Semak, lulus & urus pesanan pelanggan." />

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-56">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cream-100/40" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            placeholder="Cari ID / nama / WhatsApp…"
            className={`${inputCls} pl-10`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className={`${inputCls} w-auto`}
        >
          {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-24">
          <Loader2 className="h-9 w-9 animate-spin text-mango-400" />
        </div>
      ) : data && data.orders.length === 0 ? (
        <Card className="mt-6 text-center text-cream-100/60">Tiada pesanan dijumpai.</Card>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {data?.orders.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`} className="block rounded-2xl border border-white/10 bg-white/5 p-4 transition-colors hover:bg-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-lg font-extrabold text-cream-100">{o.id}</p>
                      <p className="text-sm text-cream-100/60">{o.customerName} · {o.phone}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-display font-extrabold text-cream-100">{rm(o.totalSen)}</p>
                        <p className="text-xs text-cream-100/50">{formatDate(o.createdAt, false)}</p>
                      </div>
                      <StatusBadge status={o.status} />
                    </div>
                  </div>
                  {o.hasEvidence && (
                    <p className="mt-2 text-xs font-bold text-indigo-300">📥 Bukti bayaran dihantar — perlu semakan</p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-center justify-center gap-4">
            <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} className="btnGhost">
              <ChevronLeft className="h-4 w-4" /> Sebelum
            </button>
            <span className="text-sm font-bold text-cream-100/60">Halaman {page}</span>
            <button onClick={() => setPage(page + 1)} disabled={!data?.hasMore} className="btnGhost">
              Seterusnya <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
