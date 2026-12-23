'use client';

import React, { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, CheckCircle2, Clock, Package, Truck, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface OverviewResponse {
  summary: {
    total_shipments: number;
    pending_assignments: number;
    active_shipments: number;
    in_transit_shipments: number;
    delivered_shipments: number;
    delayed_shipments: number;
    available_vehicles: number;
    maintenance_vehicles: number;
    active_drivers: number;
    avg_delivery_minutes: number;
    on_time_percentage: number;
  };
  statusDistribution: Array<{ status: string; count: number }>;
}

interface ShipmentRow {
  id: string;
  tracking_number: string;
  status: string;
  priority: string;
  delivery_address: string;
  is_delayed: boolean;
  customer_name: string;
}

export default function DashboardPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [recent, setRecent] = useState<ShipmentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<OverviewResponse>('/analytics/overview'),
      apiFetch<{ items: ShipmentRow[] }>('/shipments?limit=6'),
    ])
      .then(([ov, sh]) => {
        setOverview(ov);
        setRecent(sh.items);
      })
      .catch((err) => setError((err as Error).message));
  }, []);

  const s = overview?.summary;

  return (
    <AppShell title="Logistics Operations Dashboard">
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Total Shipments" value={s?.total_shipments ?? '—'} icon={<Package className="w-5 h-5 text-sky-600" />} />
        <KpiCard label="Pending Dispatch" value={s?.pending_assignments ?? '—'} icon={<Clock className="w-5 h-5 text-indigo-600" />} />
        <KpiCard label="Delayed Shipments" value={s?.delayed_shipments ?? '—'} icon={<AlertTriangle className="w-5 h-5 text-amber-600" />} />
        <KpiCard label="On-Time Delivery" value={s ? `${s.on_time_percentage.toFixed(1)}%` : '—'} icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />} />
        <KpiCard label="In Transit" value={s?.in_transit_shipments ?? '—'} icon={<Truck className="w-5 h-5 text-blue-600" />} />
        <KpiCard label="Available Vehicles" value={s?.available_vehicles ?? '—'} icon={<Truck className="w-5 h-5 text-teal-600" />} />
        <KpiCard label="Active Drivers" value={s?.active_drivers ?? '—'} icon={<Users className="w-5 h-5 text-sky-600" />} />
        <KpiCard label="In Maintenance" value={s?.maintenance_vehicles ?? '—'} icon={<AlertTriangle className="w-5 h-5 text-rose-600" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-4">Shipment Status Distribution (PostgreSQL Live)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.statusDistribution || []}>
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-4">Recent Shipments</h2>
          <div className="space-y-3">
            {recent.map((r) => (
              <div key={r.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                    {r.tracking_number}
                  </span>
                  <StatusBadge status={r.status} delayed={r.is_delayed} />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 truncate">{r.customer_name}</div>
                <div className="text-[11px] text-slate-500 truncate">{r.delivery_address}</div>
              </div>
            ))}
            {recent.length === 0 && <div className="text-xs text-slate-500">No shipments found.</div>}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function KpiCard({ label, value, icon }: { label: string; value: string | number; icon: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
      <div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
        <div className="text-2xl font-bold mt-1">{value}</div>
      </div>
      <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800">{icon}</div>
    </div>
  );
}
