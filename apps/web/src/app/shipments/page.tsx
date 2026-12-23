'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface Shipment {
  id: string;
  tracking_number: string;
  status: string;
  priority: string;
  pickup_address: string;
  delivery_address: string;
  total_weight_kg: number;
  customer_name: string;
  is_delayed: boolean;
}

export default function ShipmentsPage() {
  const [items, setItems] = useState<Shipment[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showWizard, setShowWizard] = useState(false);
  const [step, setStep] = useState(1);
  const [customers, setCustomers] = useState<Array<{ id: string; company_name: string }>>([]);
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [form, setForm] = useState({
    customerId: '',
    warehouseId: '',
    priority: 'STANDARD',
    pickupAddress: '1400 W Industrial Pkwy, Chicago, IL',
    pickupLat: 41.8781,
    pickupLng: -87.6298,
    deliveryAddress: '600 E Grand Ave, Chicago, IL',
    deliveryLat: 41.8917,
    deliveryLng: -87.6043,
    totalWeightKg: 250,
    totalVolumeM3: 2.0,
  });
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (statusFilter) qs.set('status', statusFilter);
    const data = await apiFetch<{ items: Shipment[] }>(`/shipments?${qs.toString()}`);
    setItems(data.items);
  };

  useEffect(() => {
    load().catch(() => {});
    apiFetch<{ items: Array<{ id: string; company_name: string }> }>('/customers')
      .then((c) => {
        setCustomers(c.items);
        if (c.items[0]) setForm((f) => ({ ...f, customerId: c.items[0].id }));
      })
      .catch(() => {});
    apiFetch<{ items: Array<{ id: string; name: string }> }>('/warehouses')
      .then((w) => {
        setWarehouses(w.items);
        if (w.items[0]) setForm((f) => ({ ...f, warehouseId: w.items[0].id }));
      })
      .catch(() => {});
  }, []);

  const handleCreate = async () => {
    setMsg(null);
    try {
      const now = Date.now();
      await apiFetch('/shipments', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          windowStart: new Date(now + 3600_000).toISOString(),
          windowEnd: new Date(now + 6 * 3600_000).toISOString(),
        }),
      });
      setShowWizard(false);
      setStep(1);
      setMsg('Shipment created and staged for dispatch.');
      await load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <AppShell title="Shipments Management">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
            <Search className="w-4 h-4 text-slate-400 mr-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking or address..."
              className="text-sm bg-transparent focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="READY_FOR_DISPATCH">Ready for Dispatch</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_TRANSIT">In Transit</option>
            <option value="DELIVERED">Delivered</option>
          </select>
          <button type="button" onClick={load} className="px-3 py-2 rounded-lg bg-slate-800 text-white text-sm">
            Filter
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowWizard((v) => !v)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" /> New Shipment
        </button>
      </div>

      {msg && <div className="mb-4 p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-sm">{msg}</div>}

      {showWizard && (
        <div className="mb-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="text-sm font-semibold">Create Shipment — Step {step} of 2</div>
          {step === 1 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <select
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.company_name}</option>
                ))}
              </select>
              <select
                value={form.warehouseId}
                onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
              <input
                value={form.pickupAddress}
                onChange={(e) => setForm({ ...form, pickupAddress: e.target.value })}
                placeholder="Pickup address"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <input
                value={form.deliveryAddress}
                onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
                placeholder="Delivery address"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <div className="md:col-span-2 flex justify-end">
                <button type="button" onClick={() => setStep(2)} className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm">
                  Next: Review
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <div><strong>Pickup:</strong> {form.pickupAddress}</div>
              <div><strong>Delivery:</strong> {form.deliveryAddress}</div>
              <div><strong>Load:</strong> {form.totalWeightKg} kg / {form.totalVolumeM3} m³</div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep(1)} className="px-3 py-2 rounded-lg border text-sm">Back</button>
                <button type="button" onClick={handleCreate} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm">
                  Confirm & Create
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Tracking #</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Weight</th>
              <th className="px-4 py-3">Destination</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3 font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">{s.tracking_number}</td>
                <td className="px-4 py-3">{s.customer_name}</td>
                <td className="px-4 py-3"><StatusBadge status={s.status} delayed={s.is_delayed} /></td>
                <td className="px-4 py-3 text-xs">{s.priority}</td>
                <td className="px-4 py-3 text-xs">{s.total_weight_kg} kg</td>
                <td className="px-4 py-3 text-xs text-slate-500">{s.delivery_address}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
