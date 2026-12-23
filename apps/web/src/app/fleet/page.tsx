'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface Vehicle {
  id: string;
  plate_number: string;
  vehicle_type: string;
  make_model: string;
  max_weight_kg: number;
  max_volume_m3: number;
  status: string;
  next_service_date?: string;
}

interface Driver {
  id: string;
  employee_code: string;
  full_name: string;
  phone: string;
  license_class: string;
  availability_status: string;
  on_time_rate: number;
  total_deliveries: number;
}

interface Maintenance {
  id: string;
  plate_number: string;
  maintenance_type: string;
  status: string;
  scheduled_date: string;
  description: string;
  cost_usd: string;
}

export default function FleetPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [maint, setMaint] = useState<Maintenance[]>([]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: Vehicle[] }>('/vehicles'),
      apiFetch<{ items: Driver[] }>('/drivers'),
      apiFetch<{ items: Maintenance[] }>('/maintenance'),
    ])
      .then(([v, d, m]) => {
        setVehicles(v.items);
        setDrivers(d.items);
        setMaint(m.items);
      })
      .catch(() => {});
  }, []);

  return (
    <AppShell title="Fleet, Drivers & Maintenance">
      <div className="space-y-6">
        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-3">Fleet Vehicles</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Plate</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Model</th>
                  <th className="py-2 pr-4">Capacity</th>
                  <th className="py-2 pr-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs font-semibold">{v.plate_number}</td>
                    <td className="py-2.5 pr-4 text-xs">{v.vehicle_type}</td>
                    <td className="py-2.5 pr-4 text-xs">{v.make_model}</td>
                    <td className="py-2.5 pr-4 text-xs">{v.max_weight_kg} kg / {v.max_volume_m3} m³</td>
                    <td className="py-2.5 pr-4"><StatusBadge status={v.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-3">Drivers</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {drivers.map((d) => (
              <div key={d.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-sm">{d.full_name}</span>
                  <StatusBadge status={d.availability_status} />
                </div>
                <div className="text-xs text-slate-500">{d.employee_code} • {d.license_class}</div>
                <div className="text-xs text-slate-500 mt-1">
                  On-Time: <strong>{d.on_time_rate}%</strong> • Deliveries: <strong>{d.total_deliveries}</strong>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-semibold mb-3">Maintenance Schedule</h2>
          <div className="space-y-2">
            {maint.map((m) => (
              <div key={m.id} className="p-3 rounded-lg bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold">{m.plate_number}</span> — {m.maintenance_type} ({m.scheduled_date})
                  <div className="text-slate-600 dark:text-slate-400 mt-0.5">{m.description}</div>
                </div>
                <div className="font-semibold">${m.cost_usd} • {m.status}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
