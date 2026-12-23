'use client';

import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Link2, RefreshCw, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LogisticsMap, MapMarker } from '@/components/LogisticsMap';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch, getApiBaseUrl, resetApiBaseUrl, setApiBaseUrl } from '@/lib/api';

interface Shipment {
  id: string;
  tracking_number: string;
  status: string;
  priority: string;
  pickup_address: string;
  pickup_lat: number;
  pickup_lng: number;
  delivery_address: string;
  delivery_lat: number;
  delivery_lng: number;
  total_weight_kg: number;
  total_volume_m3: number;
  is_delayed: boolean;
  delay_reason?: string;
}

interface Vehicle {
  id: string;
  plate_number: string;
  status: string;
  max_weight_kg: number;
  max_volume_m3: number;
  latitude?: number;
  longitude?: number;
}

interface Driver {
  id: string;
  full_name: string;
  availability_status: string;
}

interface Warehouse {
  id: string;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
}

interface AgentState {
  execution_id: string;
  status: string;
  approval_id?: string;
  final_summary?: string;
  proposed_action?: {
    vehicle_id: string;
    plate_number: string;
    driver_id: string;
    driver_name: string;
    reason: string;
  };
}

export default function DispatchPage() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [agentState, setAgentState] = useState<AgentState | null>(null);

  useEffect(() => {
    setApiUrl(getApiBaseUrl());
  }, []);

  const loadData = async () => {
    const [s, v, d, w] = await Promise.all([
      apiFetch<{ items: Shipment[] }>('/shipments?limit=50'),
      apiFetch<{ items: Vehicle[] }>('/vehicles'),
      apiFetch<{ items: Driver[] }>('/drivers'),
      apiFetch<{ items: Warehouse[] }>('/warehouses'),
    ]);
    setShipments(s.items);
    setVehicles(v.items);
    setDrivers(d.items);
    setWarehouses(w.items);
    if (!selectedId && s.items.length > 0) setSelectedId(s.items[0].id);
  };

  useEffect(() => {
    loadData().catch((e) => setMessage((e as Error).message));
  }, []);

  const selected = shipments.find((s) => s.id === selectedId) || null;

  const markers: MapMarker[] = [
    ...warehouses.map((w) => ({
      id: w.id,
      label: w.code,
      kind: 'WAREHOUSE' as const,
      lat: Number(w.latitude),
      lng: Number(w.longitude),
      subtitle: w.name,
    })),
    ...(selected
      ? [
          {
            id: 'pickup',
            label: `Pickup (${selected.tracking_number})`,
            kind: 'PICKUP' as const,
            lat: Number(selected.pickup_lat),
            lng: Number(selected.pickup_lng),
            subtitle: selected.pickup_address,
          },
          {
            id: 'delivery',
            label: `Dropoff (${selected.tracking_number})`,
            kind: 'DELIVERY' as const,
            lat: Number(selected.delivery_lat),
            lng: Number(selected.delivery_lng),
            subtitle: selected.delivery_address,
          },
        ]
      : []),
    ...vehicles
      .filter((v) => v.latitude && v.longitude)
      .map((v) => ({
        id: v.id,
        label: v.plate_number,
        kind: 'VEHICLE' as const,
        lat: Number(v.latitude),
        lng: Number(v.longitude),
        subtitle: `Status: ${v.status}`,
      })),
  ];

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !vehicleId || !driverId) return;
    setMessage(null);
    try {
      await apiFetch('/dispatch/assign', {
        method: 'POST',
        body: JSON.stringify({ shipmentId: selected.id, vehicleId, driverId }),
      });
      setMessage(`Assigned ${selected.tracking_number} successfully.`);
      await loadData();
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  const runDelayedAgent = async () => {
    if (!selected) return;
    setMessage(null);
    try {
      const res = await apiFetch<AgentState>('/ai/agent/delayed-shipment', {
        method: 'POST',
        body: JSON.stringify({
          shipment_id: selected.id,
          shipment_record: {
            shipment_id: selected.id,
            tracking_number: selected.tracking_number,
            status: selected.status,
            is_delayed: selected.is_delayed,
            total_weight_kg: selected.total_weight_kg,
            total_volume_m3: selected.total_volume_m3,
          },
        }),
      });
      setAgentState(res);
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  const handleApproval = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!agentState?.approval_id) return;
    try {
      await apiFetch(`/ai/approvals/${agentState.approval_id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: `Dispatcher ${decision.toLowerCase()} in console` }),
      });
      if (decision === 'APPROVED' && agentState.proposed_action && selected) {
        await apiFetch('/dispatch/assign', {
          method: 'POST',
          body: JSON.stringify({
            shipmentId: selected.id,
            vehicleId: agentState.proposed_action.vehicle_id,
            driverId: agentState.proposed_action.driver_id,
            notes: 'Approved via Delayed Shipment AI Agent',
          }),
        });
      }
      setMessage(`Agent proposal ${decision.toLowerCase()}.`);
      setAgentState(null);
      await loadData();
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  return (
    <AppShell title="Dispatch Control Center">
      <div className="mb-4 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <label htmlFor="dispatch-api-url" className="flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
          <Link2 className="w-3.5 h-3.5" /> API URL:
        </label>
        <input
          id="dispatch-api-url"
          type="url"
          value={apiUrl}
          onChange={(e) => setApiUrl(e.target.value)}
          placeholder="https://routesphere-api-five.vercel.app/api/v1"
          className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="button"
          onClick={async () => {
            setApiBaseUrl(apiUrl);
            setMessage(null);
            try {
              await loadData();
              setMessage('API connected and Dispatch Center map reloaded.');
            } catch (err) {
              setMessage((err as Error).message);
            }
          }}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Save & Reload Map
        </button>
        <button
          type="button"
          onClick={async () => {
            const def = resetApiBaseUrl();
            setApiUrl(def);
            await loadData().catch(() => {});
          }}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Reset
        </button>
      </div>

      {message && (
        <div className="mb-4 p-3 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sm">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Shipment Queue */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 max-h-[680px] overflow-y-auto">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Shipments Queue</h2>
          {shipments.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedId(s.id)}
              className={`w-full text-left p-3 rounded-lg border transition ${
                s.id === selectedId
                  ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-xs font-semibold">{s.tracking_number}</span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700">
                  {s.priority}
                </span>
              </div>
              <StatusBadge status={s.status} delayed={s.is_delayed} />
              <div className="text-[11px] text-slate-500 mt-1 truncate">{s.delivery_address}</div>
            </button>
          ))}
        </div>

        {/* Center: Interactive Map */}
        <div className="lg:col-span-5">
          <LogisticsMap
            markers={markers}
            polylines={
              selected
                ? [
                    {
                      points: [
                        { lat: selected.pickup_lat, lng: selected.pickup_lng },
                        { lat: selected.delivery_lat, lng: selected.delivery_lng },
                      ],
                    },
                  ]
                : []
            }
            height={480}
          />
        </div>

        {/* Right: Assignment & AI Agent */}
        <div className="lg:col-span-4 space-y-4">
          {selected && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm">{selected.tracking_number}</h2>
                <StatusBadge status={selected.status} delayed={selected.is_delayed} />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <div><strong>Load:</strong> {selected.total_weight_kg} kg / {selected.total_volume_m3} m³</div>
                <div className="mt-1"><strong>To:</strong> {selected.delivery_address}</div>
              </div>

              <form onSubmit={handleAssign} className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <select
                  aria-label="Select vehicle"
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                  required
                >
                  <option value="">Select Available Vehicle...</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id} disabled={v.status !== 'AVAILABLE'}>
                      {v.plate_number} ({v.status}) — {v.max_weight_kg}kg
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Select driver"
                  value={driverId}
                  onChange={(e) => setDriverId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
                  required
                >
                  <option value="">Select Driver...</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} ({d.availability_status})
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                >
                  Assign / Reassign Shipment
                </button>
              </form>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={runDelayedAgent}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium"
                >
                  <Bot className="w-4 h-4" />
                  Run Delayed Shipment Agent
                </button>
              </div>
            </div>
          )}

          {agentState && (
            <div className="bg-slate-900 text-slate-100 rounded-xl border border-teal-700 p-4 space-y-2.5">
              <div className="text-xs font-semibold text-teal-400">Agent State: {agentState.status}</div>
              <p className="text-xs text-slate-300">{agentState.final_summary}</p>
              {agentState.status === 'AWAITING_APPROVAL' && (
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleApproval('APPROVED')}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproval('REJECTED')}
                    className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
