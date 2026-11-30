import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2, ArrowLeft, CheckCircle2, XCircle, Ban, Undo2, Clock, Plus, RefreshCw, MessageCircle } from 'lucide-react';
import { api } from '../../api';
import { rm, formatDate } from '../../lib/format';
import { AdminHead, Card, StatusBadge, Field, inputCls, btnCls, btnGhost, btnDanger } from '../ui';

export default function OrderDetail({ id }: { id: string }) {
  const [order, setOrder] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // verify form
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [paidAt, setPaidAt] = useState('');

  // misc
  const [note, setNote] = useState('');
  const [extendDays, setExtendDays] = useState('30');
  const [reason, setReason] = useState('');

  const load = useCallback(() => {
    api.adminOrder(id).then((o: any) => {
      setOrder(o);
      setAmount((o.order.totalSen / 100).toFixed(2));
      // prefill latest evidence reference
      const ev = [...(o.payments ?? [])].reverse().find((p: any) => p.reference);
      if (ev?.reference && !reference) setReference(ev.reference);
    }).catch((e) => setErr(e.message));
  }, [id]);

  useEffect(load, [load]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setMsg(null);
    setErr(null);
    try {
      await api.adminOrderAction(id, action, extra);
      setMsg(`✓ Tindakan "${action}" berjaya.`);
      load();
    } catch (e: any) {
      setErr(e.message ?? 'Tindakan gagal');
    } finally {
      setBusy(null);
    }
  };

  if (err && !order) {
    return <Card className="text-rose-300">{err}</Card>;
  }
  if (!order) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-9 w-9 animate-spin text-mango-400" />
      </div>
    );
  }

  const o = order.order;
  const approve = () =>
    act('approve', {
      reference: reference.trim() || undefined,
      amountSen: amount ? Math.round(parseFloat(amount) * 100) : undefined,
      paidAt: paidAt ? new Date(paidAt).toISOString() : undefined,
    });

  return (
    <div>
      <Link to="/admin/orders" className="inline-flex items-center gap-1.5 text-sm font-bold text-cream-100/60 hover:text-cream-100">
        <ArrowLeft className="h-4 w-4" /> Semua pesanan
      </Link>
      <AdminHead
        title={o.id}
        sub={`${o.customerName} · ${o.phone}${o.email ? ` · ${o.email}` : ''}`}
        right={<StatusBadge status={o.status} size="md" />}
      />

      {msg && <Card className="mb-4 border-emerald-400/40 text-sm font-bold text-emerald-300">{msg}</Card>}
      {err && <Card className="mb-4 border-rose-400/40 text-sm font-bold text-rose-300">{err}</Card>}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* order info */}
        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Butiran Pesanan</h2>
          <dl className="mt-3 space-y-2 text-sm">
            {[
              ['Pelanggan', `${o.customerName}`],
              ['WhatsApp', o.phone],
              ['Emel', o.email || '—'],
              ['Jumlah', rm(o.totalSen)],
              ['Dibuat', formatDate(o.createdAt)],
              ['Tamat tempoh bayar', o.payBy ? formatDate(o.payBy) : '—'],
              ['Dibayar', o.paidAt ? formatDate(o.paidAt) : '—'],
              ['Akses muat turun tamat', o.downloadAccessUntil ? formatDate(o.downloadAccessUntil) : '—'],
            ].map(([k, v]) => (
              <div key={k as string} className="flex justify-between gap-4 border-b border-white/10 pb-1.5">
                <dt className="font-bold text-cream-100/50">{k}</dt>
                <dd className="text-right font-semibold text-cream-100">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 space-y-1.5 text-sm">
            {order.items.map((it: any) => (
              <li key={it.slug} className="flex justify-between rounded-xl bg-white/5 px-4 py-2">
                <span className="font-bold text-cream-100">{it.title} × {it.qty}</span>
                <span className="text-cream-100/70">{rm(it.lineTotalSen)}</span>
              </li>
            ))}
          </ul>
          <a
            href={`https://wa.me/${o.phone.replace(/[^0-9]/g, '').replace(/^0/, '6')}`}
            target="_blank"
            rel="noreferrer"
            className={`${btnGhost} mt-4`}
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp Pelanggan
          </a>
        </Card>

        {/* verify payment */}
        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Pengesahan Bayaran</h2>
          <p className="mt-1 text-xs font-semibold text-cream-100/50">
            Sahkan transaksi sebenar dalam aplikasi Touch ’n Go sebelum meluluskan. Rujukan bayaran unik dikekang
            daripada diluluskan dua kali.
          </p>
          <div className="mt-4 grid gap-3">
            <Field label="Rujukan / no. transaksi TnG">
              <input value={reference} onChange={(e) => setReference(e.target.value)} className={inputCls} placeholder="cth: TNG-20260101-XXXXX" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jumlah disahkan (RM)">
                <input value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} inputMode="decimal" />
              </Field>
              <Field label="Masa transaksi">
                <input type="datetime-local" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={inputCls} />
              </Field>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {(o.status === 'payment_submitted' || o.status === 'under_review' || o.status === 'expired') && (
              <button onClick={approve} disabled={busy !== null} className={btnCls}>
                {busy === 'approve' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {o.status === 'expired' ? 'Lulus (Lewat)' : 'Sahkan & Lulus → Paid'}
              </button>
            )}
            {o.status === 'payment_submitted' && (
              <button onClick={() => act('mark_under_review')} disabled={busy !== null} className={btnGhost}>
                <Clock className="h-4 w-4" /> Tandakan Dalam Semakan
              </button>
            )}
            {(o.status === 'payment_submitted' || o.status === 'under_review') && (
              <button
                onClick={() => { const r = reason.trim() || 'Bukti tidak sah'; act('reject', { reason: r }); }}
                disabled={busy !== null}
                className={btnDanger}
              >
                <XCircle className="h-4 w-4" /> Tolak Bukti
              </button>
            )}
          </div>
          {(o.status === 'pending_payment' || o.status === 'expired') && (
            <p className="mt-3 rounded-xl bg-white/5 p-3 text-xs font-semibold text-cream-100/60">
              Pelanggan belum hantar bukti. Gunakan WhatsApp untuk berhubung. Pelulusan manual tetap dibenarkan untuk
              pesanan lewat (status menjadi paid_after_expiry).
            </p>
          )}

          {/* payment evidence */}
          <h3 className="mt-6 font-display text-base font-extrabold text-cream-100">Bukti & Notifikasi</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {order.payments?.length === 0 && <li className="text-cream-100/50">Tiada bukti dihantar lagi.</li>}
            {order.payments?.map((p: any) => (
              <li key={p.id} className="rounded-xl bg-white/5 px-4 py-2.5 text-xs text-cream-100/75">
                <p className="font-bold text-cream-100">{formatDate(p.submittedAt)}</p>
                <p>Sumber: {p.source} {p.reference ? `· Rujukan: ${p.reference}` : ''}</p>
                {p.note && <p>Note pelanggan: {p.note}</p>}
              </li>
            ))}
            {order.notes?.filter((n: any) => n.kind !== 'merchant').map((n: any) => (
              <li key={n.id} className="rounded-xl bg-indigo-400/10 px-4 py-2.5 text-xs text-indigo-200">
                <p className="font-bold">{formatDate(n.createdAt)}</p>
                <p>{n.text}</p>
              </li>
            ))}
          </ul>
        </Card>

        {/* access management */}
        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Akses Muat Turun</h2>
          <p className="mt-1 text-xs font-semibold text-cream-100/50">
            Setiap salinan memberi {o.downloadLimit ?? 10} muat turun bagi setiap edisi. Lanjutkan tempoh atau pulihkan
            kuota selepas semakan.
          </p>
          <ul className="mt-3 space-y-2 text-sm">
            {order.items.map((it: any) => (
              <li key={it.slug} className="rounded-xl bg-white/5 px-4 py-2.5">
                <p className="font-bold text-cream-100">{it.title}</p>
                <p className="text-xs text-cream-100/60">
                  {it.entitlements.map((e: any) => `${e.label}: ${e.usedCount ?? e.limit - e.remaining}/${e.limit} digunakan`).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Lanjut akses (hari)">
              <input value={extendDays} onChange={(e) => setExtendDays(e.target.value)} className={`${inputCls} w-24`} inputMode="numeric" />
            </Field>
            <button onClick={() => act('extend_access', { days: parseInt(extendDays || '30', 10) })} disabled={busy !== null} className={btnCls}>
              <Plus className="h-4 w-4" /> Lanjut Tempoh
            </button>
            <button onClick={() => act('reset_limits')} disabled={busy !== null} className={btnGhost}>
              <RefreshCw className="h-4 w-4" /> Pulihkan Kuota
            </button>
          </div>
        </Card>

        {/* cancel / refund / notes */}
        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Batal, Refund & Nota</h2>
          <Field label="Sebab (untuk batal / refund)">
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="cth: pesanan berganda" />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            {['pending_payment', 'payment_submitted', 'under_review', 'expired'].includes(o.status) && (
              <button onClick={() => act('cancel', { reason })} disabled={busy !== null} className={btnDanger}>
                <Ban className="h-4 w-4" /> Batal Pesanan
              </button>
            )}
            {['paid', 'paid_after_expiry'].includes(o.status) && (
              <button onClick={() => act('refund', { reason })} disabled={busy !== null} className={btnDanger}>
                <Undo2 className="h-4 w-4" /> Rekod Refund (tarik akses)
              </button>
            )}
          </div>
          <div className="mt-5">
            <Field label="Nota dalaman">
              <textarea value={note} onChange={(e) => setNote(e.target.value)} className={`${inputCls} min-h-20`} placeholder="cth: pelanggan akan bayar semula esok" />
            </Field>
            <button
              onClick={() => { act('add_note', { note }); setNote(''); }}
              disabled={busy !== null || note.trim().length < 2}
              className={`${btnGhost} mt-2`}
            >
              Tambah Nota
            </button>
          </div>
          {order.notes?.filter((n: any) => n.kind === 'merchant').length > 0 && (
            <ul className="mt-3 space-y-2">
              {order.notes.filter((n: any) => n.kind === 'merchant').map((n: any) => (
                <li key={n.id} className="rounded-xl bg-white/5 px-4 py-2 text-xs text-cream-100/75">
                  <span className="font-bold">{formatDate(n.createdAt)}:</span> {n.text}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
