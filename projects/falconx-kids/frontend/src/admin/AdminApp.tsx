import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LayoutDashboard, Package, Users, BarChart3, Settings as SettingsIcon, ShoppingBag, LogOut, Loader2,
  ShieldCheck, Lock, User as UserIcon,
} from 'lucide-react';
import { api } from '../api';
import Turnstile from '../components/Turnstile';
import Dashboard from './sections/Dashboard';
import Orders from './sections/Orders';
import OrderDetail from './sections/OrderDetail';
import Products from './sections/Products';
import Customers from './sections/Customers';
import Reports from './sections/Reports';
import Settings from './sections/Settings';

const NAV = [
  { key: 'dashboard', label: 'Utama', icon: LayoutDashboard },
  { key: 'orders', label: 'Pesanan', icon: ShoppingBag },
  { key: 'products', label: 'Produk', icon: Package },
  { key: 'customers', label: 'Pelanggan', icon: Users },
  { key: 'reports', label: 'Laporan', icon: BarChart3 },
  { key: 'settings', label: 'Tetapan', icon: SettingsIcon },
];

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tsToken, setTsToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminLogin(username, password, tsToken ?? undefined);
      onSuccess();
    } catch (err: any) {
      setError(err.message ?? 'Log masuk gagal');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <img src="/img/mascot-falcon.jpg" alt="" className="mx-auto w-20 rounded-2xl border-2 border-mango-400/60 bg-cream-100" />
          <h1 className="mt-4 font-display text-2xl font-extrabold text-cream-100">
            FalconX <span className="text-mango-400">Merchant</span>
          </h1>
          <p className="mt-1 text-sm text-cream-100/60">Panel pentadbir — akses terhad</p>
        </div>
        <form onSubmit={submit} className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
          <label className="mb-1 block text-sm font-bold text-cream-100/80" htmlFor="admin-user">
            <UserIcon className="mr-1 inline h-4 w-4" /> Nama pengguna
          </label>
          <input
            id="admin-user"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-plum-950/60 px-4 py-2.5 text-cream-100 placeholder:text-cream-100/30 focus:border-mango-400 focus:outline-none"
            autoComplete="username"
            required
          />
          <label className="mb-1 mt-4 block text-sm font-bold text-cream-100/80" htmlFor="admin-pass">
            <Lock className="mr-1 inline h-4 w-4" /> Kata laluan
          </label>
          <input
            id="admin-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-plum-950/60 px-4 py-2.5 text-cream-100 focus:border-mango-400 focus:outline-none"
            autoComplete="current-password"
            required
          />
          <div className="mt-4">
            <Turnstile onToken={setTsToken} />
          </div>
          {error && <p className="mt-3 rounded-xl bg-rose-500/15 p-3 text-sm font-bold text-rose-300">{error}</p>}
          <button
            type="submit"
            disabled={busy || !username || !password}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-mango-400 py-3 font-display font-extrabold text-plum-950 transition-opacity disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
            Log Masuk
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-cream-100/40">© {new Date().getFullYear()} FalconX Kids Malaysia</p>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [auth, setAuth] = useState<'loading' | 'in' | 'out'>('loading');
  const { section, id } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Panel Merchant — FalconX Kids';
    api.adminMe().then(() => setAuth('in')).catch(() => setAuth('out'));
  }, []);

  const logout = async () => {
    try {
      await api.adminLogout();
    } finally {
      setAuth('out');
    }
  };

  if (auth === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-mango-400" />
      </div>
    );
  }
  if (auth === 'out') return <Login onSuccess={() => setAuth('in')} />;

  const current = section ?? 'dashboard';

  return (
    <div className="min-h-screen">
      {/* top bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-plum-950/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <img src="/img/mascot-falcon.jpg" alt="" className="h-9 w-9 rounded-xl border border-mango-400/50 bg-cream-100 object-cover" />
          <span className="font-display text-lg font-extrabold text-cream-100">
            FalconX <span className="text-mango-400">Merchant</span>
          </span>
          <Link to="/" className="ml-auto rounded-full border border-white/20 px-3 py-1.5 text-xs font-bold text-cream-100/80 hover:bg-white/10">
            ← Laman Kedai
          </Link>
          <button onClick={logout} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-cream-100/80 hover:bg-white/20">
            <LogOut className="h-3.5 w-3.5" /> Keluar
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {NAV.map((n) => {
            const Icon = n.icon;
            const active = current === n.key || current.startsWith(n.key);
            return (
              <button
                key={n.key}
                onClick={() => navigate(n.key === 'dashboard' ? '/admin' : `/admin/${n.key}`)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  active ? 'bg-mango-400 text-plum-950' : 'text-cream-100/70 hover:bg-white/10'
                }`}
              >
                <Icon className="h-4 w-4" /> {n.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {current === 'dashboard' && <Dashboard />}
        {current === 'orders' && !id && <Orders />}
        {current === 'orders' && id && <OrderDetail id={id} />}
        {current === 'products' && <Products />}
        {current === 'customers' && <Customers />}
        {current === 'reports' && <Reports />}
        {current === 'settings' && <Settings />}
      </main>
    </div>
  );
}
