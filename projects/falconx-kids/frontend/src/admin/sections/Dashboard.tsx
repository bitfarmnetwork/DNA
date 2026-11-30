import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, TrendingUp, ShoppingBag, Clock, Search, DollarSign, Download, Star, Bell } from 'lucide-react';
import { api } from '../../api';
import { rm, formatDate } from '../../lib/format';
import { AdminHead, Card, StatCard, StatusBadge } from '../ui';

interface Stats {
  today: { orders: number; revenueSen: number; downloads: number };
  pending: number;
  review: number;
  paid: number;
  totalRevenueSen: number;
  bestSellers: { title: string; qty: number; revenueSen: number }[];
  recent: { id: string; customerName: string; status: string; totalSen: number; createdAt: string }[];
  notifications: { id: string; kind: string; title: string; createdAt: string }[];
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    api.adminStats().then((s: any) => setStats(s)).catch(() => setStats(null));
  }, []);

  if (!stats) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-9 w-9 animate-spin text-mango-400" />
      </div>
    );
  }

  return (
    <div>
      <AdminHead title="Hai, Merchant! 👋" sub="Ringkasan perniagaan anda hari ini." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Jualan Hari Ini" value={rm(stats.today.revenueSen)} accent="text-mango-400" sub={`${stats.today.orders} pesanan`} />
        <StatCard label="Menunggu Bayaran" value={String(stats.pending)} accent="text-sky-300" sub="perlu tindakan pelanggan" />
        <StatCard label="Perlu Semakan" value={String(stats.review)} accent="text-indigo-300" sub="bukti bayaran dihantar" />
        <StatCard label="Pesanan Selesai" value={String(stats.paid)} accent="text-emerald-300" sub="termasuk lewat" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Jumlah Hasil Keseluruhan" value={rm(stats.totalRevenueSen)} accent="text-emerald-300" />
        <StatCard label="Muat Turun Hari Ini" value={String(stats.today.downloads)} sub="fail PDF" />
        <StatCard
          label="Nilai Purata Pesanan"
          value={stats.paid > 0 ? rm(Math.round(stats.totalRevenueSen / stats.paid)) : '—'}
        />
        <StatCard label="Pelanggan Menunggu Tindakan" value={stats.pending + stats.review > 0 ? `${stats.pending + stats.review}` : '0'} sub="semak di tab Pesanan" />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-cream-100">
            <Star className="h-5 w-5 text-mango-400" /> Buku Terlaris
          </h2>
          {stats.bestSellers.length === 0 ? (
            <p className="mt-3 text-sm text-cream-100/50">Belum ada jualan — promosikan kedai anda!</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {stats.bestSellers.map((b, i) => (
                <li key={i} className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-2.5 text-sm">
                  <span className="font-bold text-cream-100">{i + 1}. {b.title}</span>
                  <span className="font-semibold text-cream-100/70">{b.qty} salinan · {rm(b.revenueSen)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-cream-100">
            <Bell className="h-5 w-5 text-mango-400" /> Notifikasi Terkini
          </h2>
          {stats.notifications.length === 0 ? (
            <p className="mt-3 text-sm text-cream-100/50">Tiada notifikasi buat sementara waktu.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {stats.notifications.slice(0, 6).map((n) => (
                <li key={n.id} className="rounded-xl bg-white/5 px-4 py-2.5 text-sm">
                  <p className="font-bold text-cream-100">{n.title}</p>
                  <p className="text-xs text-cream-100/50">{formatDate(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-cream-100">
            <ShoppingBag className="h-5 w-5 text-mango-400" /> Transaksi Terkini
          </h2>
          <Link to="/admin/orders" className="text-sm font-bold text-mango-400 hover:underline">Semua pesanan →</Link>
        </div>
        {stats.recent.length === 0 ? (
          <p className="mt-3 text-sm text-cream-100/50">Tiada pesanan lagi.</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/10">
            {stats.recent.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 px-1 py-3 hover:bg-white/5">
                  <div>
                    <p className="font-display font-bold text-cream-100">{o.id}</p>
                    <p className="text-xs text-cream-100/50">{o.customerName} · {formatDate(o.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-cream-100">{rm(o.totalSen)}</span>
                    <StatusBadge status={o.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
