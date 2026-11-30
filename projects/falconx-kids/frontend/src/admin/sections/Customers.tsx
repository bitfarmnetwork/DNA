import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Search } from 'lucide-react';
import { api } from '../../api';
import { rm, formatDate } from '../../lib/format';
import { AdminHead, Card, inputCls } from '../ui';

export default function Customers() {
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ customers: any[]; hasMore: boolean } | null>(null);

  const load = useCallback(() => {
    const sp = q ? `?q=${encodeURIComponent(q)}` : '';
    api.adminCustomers(sp).then((r: any) => setData(r)).catch(() => setData({ customers: [], hasMore: false }));
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div>
      <AdminHead title="Pelanggan" sub="Sejarah pembelian & sokongan." />
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cream-100/40" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cari nama / WhatsApp…"
          className={`${inputCls} pl-10`}
        />
      </div>

      {data === null ? (
        <div className="flex justify-center py-24"><Loader2 className="h-9 w-9 animate-spin text-mango-400" /></div>
      ) : data.customers.length === 0 ? (
        <Card className="mt-6 text-center text-cream-100/60">Tiada pelanggan dijumpai.</Card>
      ) : (
        <ul className="mt-6 space-y-3">
          {data.customers.map((c) => (
            <li key={c.id}>
              <details className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-cream-100">
                  <div>
                    <p className="font-display font-extrabold">{c.name}</p>
                    <p className="text-xs text-cream-100/55">{c.phone}{c.email ? ` · ${c.email}` : ''}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-extrabold text-mango-400">{rm(c.totalSpentSen)}</p>
                    <p className="text-xs text-cream-100/55">{c.orders} pesanan · terakhir {formatDate(c.lastOrderAt, false)}</p>
                  </div>
                </summary>
                <ul className="mt-3 divide-y divide-white/10 border-t border-white/10">
                  {c.orders.map((o: any) => (
                    <li key={o.id} className="py-2 text-sm">
                      <Link to={`/admin/orders/${o.id}`} className="flex justify-between text-cream-100/80 hover:text-mango-400">
                        <span className="font-bold">{o.id}</span>
                        <span>{rm(o.totalSen)} · {formatDate(o.createdAt, false)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
