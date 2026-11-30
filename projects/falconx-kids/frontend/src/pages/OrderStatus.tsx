import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  Loader2, Download, MessageCircle, Clock, AlertCircle, FileDown, LifeBuoy, Check, RefreshCw,
} from 'lucide-react';
import { api } from '../api';
import { OrderView, STATUS_META } from '../types';
import { rm, formatDate, timeLeft } from '../lib/format';
import { getOrderToken, saveOrderToken } from '../lib/orderToken';

export default function OrderStatus() {
  const { orderId } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryToken = searchParams.get('token');
  const stateToken = (location.state as { accessToken?: string } | null)?.accessToken;
  const [token, setToken] = useState<string | null>(queryToken ?? stateToken ?? (orderId ? getOrderToken(orderId) : null));
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueText, setIssueText] = useState('');
  const [issueDone, setIssueDone] = useState(false);

  useEffect(() => {
    const t = queryToken ?? stateToken;
    if (t && orderId) {
      saveOrderToken(orderId, t);
      setToken(t);
    }
    document.title = 'Status Pesanan — FalconX Kids Malaysia';
  }, [queryToken, stateToken, orderId]);

  const load = useCallback(() => {
    if (!orderId || !token) return;
    api.order(orderId, token)
      .then((o) => setOrder(o))
      .catch((e) => setError(e.message));
  }, [orderId, token]);

  useEffect(load, [load]);

  // auto-refresh while order is waiting on payment/review
  const active = order && ['pending_payment', 'payment_submitted', 'under_review'].includes(order.order.status);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 12000);
    return () => clearInterval(t);
  }, [active, load]);

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <img src="/img/mascot-falcon.jpg" alt="" className="mx-auto w-28 rounded-3xl bg-cream-100" />
        <h1 className="mt-6 font-display text-3xl font-extrabold text-plum-950">Pautan peribadi diperlukan</h1>
        <p className="mt-2 text-plum-900/70">
          Halaman status pesanan dilindungi. Gunakan pautan peribadi yang anda terima selepas checkout (dalam pelayar yang sama),
          atau hubungi kami di WhatsApp untuk bantuan.
        </p>
        <a
          href="https://wa.me/60123456789"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-emerald-500 px-6 py-3 font-display font-bold text-white"
        >
          <MessageCircle className="h-5 w-5" /> WhatsApp Sokongan
        </a>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <AlertCircle className="mx-auto h-14 w-14 text-rose-400" />
        <h1 className="mt-4 font-display text-2xl font-extrabold text-plum-950">Pesanan tidak dijumpai</h1>
        <p className="mt-2 text-plum-900/70">{error}</p>
        <Link to="/" className="btn-primary mt-6">Kembali ke Utama</Link>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex justify-center py-32">
        <Loader2 className="h-10 w-10 animate-spin text-mango-500" />
      </div>
    );
  }

  const { order: o, settings } = order;
  const meta = STATUS_META[o.status];
  const pending = o.status === 'pending_payment';
  const downloadable = o.status === 'paid' || o.status === 'paid_after_expiry';
  const waSupport = `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(
    `Salam FalconX Kids. Saya ingin bertanya tentang pesanan ${o.id}.`
  )}`;

  const confirm = async () => {
    setConfirming(true);
    try {
      await api.confirmPayment(orderId!, token!);
      setConfirmDone(true);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setConfirming(false);
    }
  };

  const sendIssue = async () => {
    try {
      await api.reportIssue(orderId!, token!, issueText);
      setIssueDone(true);
      setIssueOpen(false);
    } catch {
      setError('Gagal menghantar laporan. Sila hubungi kami di WhatsApp.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      {/* status header */}
      <div className="card overflow-hidden">
        <div className="bg-gradient-to-r from-plum-900 to-plum-950 p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-cream-100/70">Status Pesanan</p>
              <h1 className="font-display text-3xl font-black tracking-wide">{o.id}</h1>
            </div>
            <span className={`chip border-2 ${meta.classes} font-display text-sm !text-inherit`}>
              {meta.emoji} {meta.label}
            </span>
          </div>
          <p className="mt-2 text-sm text-cream-100/80">{meta.description}</p>
          {active && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-mango-400">
              <RefreshCw className="h-3.5 w-3.5" /> Halaman dikemas kini secara automatik setiap 12 saat
            </p>
          )}
        </div>

        <div className="p-6">
          {confirmDone && (
            <div className="mb-5 rounded-2xl border-2 border-teal-500/40 bg-[#e3f6ec] p-4 text-sm font-bold text-teal-600">
              ✅ “Bayaran Dihantar” direkodkan. Merchant telah dimaklumkan melalui Telegram.
            </div>
          )}

          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-bold text-plum-900/55">Pelanggan</dt>
              <dd className="font-bold text-plum-950">{o.customerName}</dd>
            </div>
            <div>
              <dt className="font-bold text-plum-900/55">Jumlah Bayaran</dt>
              <dd className="font-display text-lg font-black text-flame-600">{rm(o.totalSen)}</dd>
            </div>
            <div>
              <dt className="font-bold text-plum-900/55">Pesanan dibuat</dt>
              <dd className="font-bold text-plum-950">{formatDate(o.createdAt)}</dd>
            </div>
            {o.payBy && pending && (
              <div>
                <dt className="font-bold text-plum-900/55">Bayar sebelum</dt>
                <dd className="flex items-center gap-1.5 font-bold text-mango-600">
                  <Clock className="h-4 w-4" /> {timeLeft(o.payBy)}
                </dd>
              </div>
            )}
            {o.downloadAccessUntil && downloadable && (
              <div>
                <dt className="font-bold text-plum-900/55">Akses muat turun tamat</dt>
                <dd className="font-bold text-teal-600">{formatDate(o.downloadAccessUntil)}</dd>
              </div>
            )}
          </dl>

          {pending && (
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to={`/bayar/${orderId}`} className="btn-primary !py-2.5 !text-base">Ke Halaman Bayaran</Link>
              <a
                href={`https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(order.waMessage)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 font-display text-base font-bold text-white"
              >
                <MessageCircle className="h-5 w-5" /> Hantar Resit via WhatsApp
              </a>
              <button onClick={confirm} disabled={confirming} className="btn-outline !py-2.5 !text-base">
                {confirming ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />} Saya Sudah Membuat Bayaran
              </button>
            </div>
          )}
        </div>
      </div>

      {/* downloads */}
      <div className="card mt-6 p-6">
        <h2 className="font-display text-lg font-extrabold text-plum-950">Buku Anda</h2>
        <div className="mt-4 space-y-4">
          {order.items.map((it) => (
            <div key={it.slug} className="rounded-2xl border-2 border-cream-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display font-extrabold text-plum-950">{it.title} <span className="text-sm font-bold text-plum-900/60">× {it.qty}</span></p>
                <span className="text-sm font-bold text-plum-900/70">{rm(it.lineTotalSen)}</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {it.entitlements.map((ent) => {
                  const url = `/api/download/${it.slug}?token=${encodeURIComponent(token!)}&edition=${ent.edition}`;
                  return ent.available ? (
                    <a
                      key={ent.edition}
                      href={url}
                      download
                      onClick={() => setTimeout(load, 3000)}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-plum-900 px-4 py-2.5 font-display text-sm font-bold text-cream-50 transition-colors hover:bg-flame-500"
                    >
                      <FileDown className="h-4 w-4" /> {ent.label}
                      <span className="text-[11px] font-semibold opacity-70">({ent.remaining}/{ent.limit} tinggal)</span>
                    </a>
                  ) : (
                    <span key={ent.edition} className="inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-full bg-cream-100 px-4 py-2.5 font-display text-sm font-bold text-plum-900/50">
                      <Download className="h-4 w-4" /> {ent.label} — Akses tidak aktif
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {!downloadable && (
          <p className="mt-4 rounded-2xl bg-cream-100 p-4 text-sm font-semibold text-plum-900/70">
            Butang muat turun akan aktif di halaman ini sebaik sahaja merchant meluluskan bayaran anda. Tidak perlu muat semula —
            halaman dikemas kini automatik.
          </p>
        )}
      </div>

      {/* support */}
      <div className="card mt-6 p-6">
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-plum-950">
          <LifeBuoy className="h-5 w-5 text-teal-500" /> Sokongan
        </h2>
        <p className="mt-2 text-sm font-semibold text-plum-900/70">
          Ada masalah dengan bayaran atau muat turun? WhatsApp kami dengan menyatakan No. Pesanan <strong>{o.id}</strong>.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href={waSupport} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 font-display font-bold text-white">
            <MessageCircle className="h-5 w-5" /> WhatsApp Kami
          </a>
          <button onClick={() => setIssueOpen(!issueOpen)} className="btn-outline !py-2.5 !text-base">
            Laporkan Isu
          </button>
        </div>
        {issueOpen && (
          <div className="mt-4">
            {issueDone ? (
              <p className="rounded-2xl bg-[#e3f6ec] p-4 text-sm font-bold text-teal-600">
                ✅ Terima kasih! Laporan anda telah direkodkan & merchant dimaklumkan.
              </p>
            ) : (
              <>
                <textarea
                  className="input min-h-24"
                  placeholder="Ceritakan masalah anda (cth: sudah bayar tetapi resit gagal dihantar)…"
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                />
                <button onClick={sendIssue} disabled={issueText.trim().length < 5} className="btn-primary mt-3 !py-2.5 !text-base">
                  Hantar Laporan
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
