import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { api } from '../../api';
import { rm, sanitizeCsvCell } from '../../lib/format';
import { AdminHead, Card, StatCard, btnCls, inputCls } from '../ui';

function monthStart(): string {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : sanitizeCsvCell(s);
  };
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Reports() {
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.adminReports(from, to).then((r: any) => setReport(r)).catch(() => setReport(null)).finally(() => setLoading(false));
  }, [from, to]);

  useEffect(load, [load]);

  const maxDaily = report ? Math.max(1, ...report.daily.map((d: any) => d.revenueSen)) : 1;

  return (
    <div>
      <AdminHead title="Laporan Jualan" sub="Statistik sebenar daripada rekod pesanan (MYT)." />

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold text-cream-100/70">
          Dari
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 w-auto`} />
        </label>
        <label className="text-sm font-bold text-cream-100/70">
          Hingga
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 w-auto`} />
        </label>
        <button onClick={load} className={btnCls}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Kemas Kini</button>
      </div>

      {!report ? (
        <div className="flex justify-center py-24"><Loader2 className="h-9 w-9 animate-spin text-mango-400" /></div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Hasil Kasar" value={rm(report.summary.grossSen)} accent="text-mango-400" />
            <StatCard label="Refund" value={rm(report.summary.refundSen)} accent="text-rose-300" />
            <StatCard label="Hasil Bersih" value={rm(report.summary.netSen)} accent="text-emerald-300" />
            <StatCard label="Bilangan Pesanan" value={String(report.summary.orders)} sub="berbayar sahaja" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Nilai Purata Pesanan" value={report.summary.orders > 0 ? rm(Math.round(report.summary.grossSen / report.summary.orders)) : '—'} />
            <StatCard label="Pelanggan Baharu" value={String(report.summary.newCustomers)} accent="text-sky-300" />
            <StatCard label="Pelanggan Berulang" value={String(report.summary.returningCustomers)} accent="text-indigo-300" />
            <StatCard label="Muat Turun" value={String(report.summary.downloads)} />
          </div>

          {/* daily chart */}
          <Card className="mt-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-cream-100">Jualan Harian</h2>
              <button
                onClick={() =>
                  downloadCsv(`fxk-jualan-harian-${from}-hingga-${to}.csv`, [
                    ['Tarikh (MYT)', 'Pesanan', 'Hasil (RM)'],
                    ...report.daily.map((d: any) => [d.date, d.orders, (d.revenueSen / 100).toFixed(2)]),
                  ])
                }
                className={btnCls}
              >
                <Download className="h-4 w-4" /> CSV
              </button>
            </div>
            {report.daily.every((d: any) => d.orders === 0) ? (
              <p className="mt-4 text-sm text-cream-100/50">Tiada jualan dalam tempoh ini.</p>
            ) : (
              <div className="mt-4 flex h-44 items-end gap-1 overflow-x-auto pb-2">
                {report.daily.map((d: any) => (
                  <div key={d.date} className="flex min-w-6 flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.orders} pesanan, ${rm(d.revenueSen)}`}>
                    <div
                      className="w-full rounded-t-md bg-gradient-to-t from-mango-500 to-mango-400 transition-all"
                      style={{ height: `${Math.max(2, (d.revenueSen / maxDaily) * 130)}px` }}
                    />
                    <span className="text-[9px] font-bold text-cream-100/40">{d.date.slice(8)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="font-display text-lg font-extrabold text-cream-100">Jualan mengikut Tema</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {report.byTheme.length === 0 && <li className="text-cream-100/50">Tiada data.</li>}
                {report.byTheme.map((t: any) => (
                  <li key={t.theme} className="flex justify-between rounded-xl bg-white/5 px-4 py-2">
                    <span className="font-bold text-cream-100">{t.theme}</span>
                    <span className="text-cream-100/70">{t.qty} salinan · {rm(t.revenueSen)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="font-display text-lg font-extrabold text-cream-100">Jualan mengikut Tahun Persekolahan</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {report.byYear.length === 0 && <li className="text-cream-100/50">Tiada data.</li>}
                {report.byYear.map((t: any) => (
                  <li key={t.year} className="flex justify-between rounded-xl bg-white/5 px-4 py-2">
                    <span className="font-bold text-cream-100">{t.year}</span>
                    <span className="text-cream-100/70">{t.qty} salinan · {rm(t.revenueSen)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-extrabold text-cream-100">Produk Terlaris</h2>
                <button
                  onClick={() =>
                    downloadCsv(`fxk-produk-terlaris-${from}-hingga-${to}.csv`, [
                      ['Produk', 'Salinan', 'Hasil (RM)'],
                      ...report.topProducts.map((p: any) => [p.title, p.qty, (p.revenueSen / 100).toFixed(2)]),
                    ])
                  }
                  className={btnCls}
                >
                  <Download className="h-4 w-4" /> CSV
                </button>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {report.topProducts.length === 0 && <li className="text-cream-100/50">Tiada data.</li>}
                {report.topProducts.map((p: any, i: number) => (
                  <li key={i} className="flex justify-between rounded-xl bg-white/5 px-4 py-2">
                    <span className="font-bold text-cream-100">{i + 1}. {p.title}</span>
                    <span className="text-cream-100/70">{p.qty} · {rm(p.revenueSen)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="font-display text-lg font-extrabold text-cream-100">Aktiviti Muat Turun</h2>
              <p className="mt-3 text-3xl font-black text-cream-100">{report.summary.downloads}</p>
              <p className="text-sm text-cream-100/55">fail PDF dimuat turun dalam tempoh ini</p>
              <p className="mt-4 rounded-xl bg-white/5 p-3 text-xs font-semibold text-cream-100/60">
                Laporan dijana terus daripada rekod pesanan sebenar dalam pangkalan data. Produk demo ditanda berasingan —
                jangan gunakan jualan demo sebagai angka perniagaan sebenar.
              </p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
