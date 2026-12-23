'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Link2, ShieldCheck, Truck } from 'lucide-react';
import { apiFetch, getApiBaseUrl, resetApiBaseUrl, saveSession, SessionUser, setApiBaseUrl } from '@/lib/api';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const DEMO_ACCOUNTS = [
  { role: 'Dispatcher', email: 'dispatcher@apexfreight.demo' },
  { role: 'Driver', email: 'driver1@apexfreight.demo' },
  { role: 'Warehouse', email: 'warehouse@apexfreight.demo' },
  { role: 'Customer', email: 'customer@apexfreight.demo' },
  { role: 'Fleet Admin', email: 'admin@apexfreight.demo' },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('dispatcher@apexfreight.demo');
  const [password, setPassword] = useState('DemoPass123!');
  const [apiUrl, setApiUrl] = useState('');
  const [apiStatus, setApiStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setApiUrl(getApiBaseUrl());
  }, []);

  const handleSaveApiUrl = async () => {
    setApiStatus('Checking...');
    setApiBaseUrl(apiUrl);
    try {
      const healthUrl = apiUrl.trim().replace(/\/api\/v1\/?$/, '') + '/health';
      const res = await fetch(healthUrl);
      if (res.ok) setApiStatus('Connected (HTTP 200)');
      else setApiStatus(`Reachable (HTTP ${res.status})`);
    } catch {
      setApiStatus('Saved (could not reach /health)');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Invalid credentials');
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<{
        accessToken: string;
        refreshToken: string;
        user: SessionUser;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      saveSession(data.accessToken, data.refreshToken, data.user);
      if (data.user.role === 'DRIVER') router.push('/driver-portal');
      else if (data.user.role === 'CUSTOMER') router.push('/track');
      else if (data.user.role === 'WAREHOUSE_OPERATOR') router.push('/warehouse');
      else router.push('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async () => {
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfo(res.message);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl text-slate-100">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-sky-600 flex items-center justify-center">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">RouteSphere</h1>
            <p className="text-xs text-slate-400">Fleet, Dispatch & Real-Time Tracking Platform</p>
          </div>
        </div>

        <div className="mb-5 p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="api-base-url" className="flex items-center gap-1.5 text-xs font-medium text-sky-300">
              <Link2 className="w-3.5 h-3.5" /> Backend API URL
            </label>
            <button
              type="button"
              onClick={() => {
                const def = resetApiBaseUrl();
                setApiUrl(def);
                setApiStatus('Reset to default');
              }}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              Reset
            </button>
          </div>
          <div className="flex gap-2">
            <input
              id="api-base-url"
              type="url"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="https://your-api.vercel.app/api/v1"
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="button"
              onClick={handleSaveApiUrl}
              className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-medium text-white shrink-0"
            >
              Save & Test
            </button>
          </div>
          {apiStatus && <div className="text-[11px] text-teal-300">{apiStatus}</div>}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-slate-300 mb-1">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-slate-300 mb-1">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              required
            />
          </div>

          {error && <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800 rounded-lg p-2.5">{error}</div>}
          {info && <div className="text-xs text-teal-300 bg-teal-950/60 border border-teal-800 rounded-lg p-2.5">{info}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 font-medium text-sm text-white transition"
          >
            {loading ? 'Signing in...' : 'Sign In to Control Center'}
          </button>
        </form>

        <div className="mt-3 text-right">
          <button type="button" onClick={handleForgot} className="text-xs text-sky-400 hover:underline">
            Forgot password?
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2.5">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            <span>Synthetic Demo Accounts (Password: DemoPass123!)</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('DemoPass123!');
                }}
                className="text-left px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-xs"
              >
                <div className="font-medium text-slate-200">{acc.role}</div>
                <div className="text-[10px] text-slate-400 truncate">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
