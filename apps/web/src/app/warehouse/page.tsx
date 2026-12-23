'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface Warehouse {
  id: string;
  code: string;
  name: string;
  city: string;
  capacity_pallets: number;
  pending_dispatch_count: number;
  active_outbound_count: number;
}

interface Shipment {
  id: string;
  tracking_number: string;
  status: string;
  warehouse_name: string;
  delivery_address: string;
}

export default function WarehousePage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [w, s] = await Promise.all([
      apiFetch<{ items: Warehouse[] }>('/warehouses'),
      apiFetch<{ items: Shipment[] }>('/shipments?limit=30'),
    ]);
    setWarehouses(w.items);
    setShipments(s.items);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const stageForDispatch = async (id: string) => {
    try {
      await apiFetch(`/shipments/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'READY_FOR_DISPATCH', reason: 'Warehouse staging complete' }),
      });
      setMsg('Shipment staged for dispatch.');
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <AppShell title="Warehouse Operations Dashboard">
      {msg && <div className="mb-4 p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-sm">{msg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        {warehouses.map((w) => (
          <div key={w.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between">
              <div className="font-semibold">{w.name}</div>
              <span className="font-mono text-xs text-teal-600">{w.code}</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">{w.city} • Capacity: {w.capacity_pallets} pallets</div>
            <div className="flex gap-4 mt-3 text-xs">
              <span>Pending Dispatch: <strong>{w.pending_dispatch_count}</strong></span>
              <span>Active Outbound: <strong>{w.active_outbound_count}</strong></span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
        <h2 className="text-sm font-semibold mb-3">Warehouse Parcels & Handover</h2>
        <div className="space-y-2">
          {shipments.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <span className="font-mono font-semibold mr-2">{s.tracking_number}</span>
                <StatusBadge status={s.status} />
                <div className="text-slate-500 mt-1">{s.warehouse_name} → {s.delivery_address}</div>
              </div>
              {s.status === 'CREATED' && (
                <button
                  type="button"
                  onClick={() => stageForDispatch(s.id)}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-medium"
                >
                  Mark Ready for Dispatch
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
