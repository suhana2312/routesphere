'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { LogisticsMap } from '@/components/LogisticsMap';
import { apiFetch } from '@/lib/api';

interface OptimizedResult {
  algorithm: string;
  estimate_disclaimer: string;
  feasible: boolean;
  total_distance_km: number;
  estimated_duration_min: number;
  baseline_distance_km: number;
  baseline_duration_min: number;
  distance_saved_km: number;
  ordered_stops: Array<{
    sequence_order: number;
    stop_id: string;
    address: string;
    latitude: number;
    longitude: number;
    leg_distance_km: number;
    estimated_arrival_at: string;
  }>;
  infeasible_stops: Array<{ stop_id: string; reason_code: string; detail: string }>;
}

export default function RoutePlannerPage() {
  const [maxWeight, setMaxWeight] = useState(2000);
  const [result, setResult] = useState<OptimizedResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runOptimization = async () => {
    setError(null);
    const now = new Date();
    const wStart = now.toISOString();
    const wEnd = new Date(now.getTime() + 6 * 3600_000).toISOString();

    try {
      const data = await apiFetch<OptimizedResult>('/routes/optimize', {
        method: 'POST',
        body: JSON.stringify({
          depot: { latitude: 41.8781, longitude: -87.6298, departure_time: wStart },
          vehicle_max_weight_kg: maxWeight,
          vehicle_max_volume_m3: 25,
          stops: [
            { stop_id: 'STOP-1', shipment_id: 'SHP-1', stop_type: 'DELIVERY', address: 'Navy Pier, Chicago', latitude: 41.8917, longitude: -87.6043, weight_kg: 300, volume_m3: 2, window_start: wStart, window_end: wEnd, priority: 'HIGH' },
            { stop_id: 'STOP-2', shipment_id: 'SHP-2', stop_type: 'DELIVERY', address: 'Evanston Hub, IL', latitude: 42.0451, longitude: -87.6877, weight_kg: 450, volume_m3: 3, window_start: wStart, window_end: wEnd, priority: 'STANDARD' },
            { stop_id: 'STOP-3', shipment_id: 'SHP-3', stop_type: 'DELIVERY', address: 'Oak Park, IL', latitude: 41.8850, longitude: -87.7845, weight_kg: 250, volume_m3: 1.5, window_start: wStart, window_end: wEnd, priority: 'URGENT' },
          ],
        }),
      });
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <AppShell title="Python Route Optimization Planner">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium">
            Vehicle Max Weight (kg):
            <input
              type="number"
              value={maxWeight}
              onChange={(e) => setMaxWeight(Number(e.target.value))}
              className="ml-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent w-28 text-sm"
            />
          </label>
        </div>
        <button
          type="button"
          onClick={runOptimization}
          className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium"
        >
          Optimize Route
        </button>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">{error}</div>}

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="text-xs text-slate-500">{result.estimate_disclaimer}</div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800">
                <div className="text-[11px] text-slate-500">Baseline</div>
                <div className="font-bold">{result.baseline_distance_km} km</div>
              </div>
              <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/50">
                <div className="text-[11px] text-sky-600">Optimized</div>
                <div className="font-bold text-sky-700 dark:text-sky-300">{result.total_distance_km} km</div>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50">
                <div className="text-[11px] text-emerald-600">Saved</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-300">{result.distance_saved_km} km</div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              {result.ordered_stops.map((s) => (
                <div key={s.stop_id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex justify-between">
                  <span><strong>#{s.sequence_order}</strong> {s.address}</span>
                  <span className="text-slate-500">{s.leg_distance_km} km</span>
                </div>
              ))}
              {result.infeasible_stops.map((inf) => (
                <div key={inf.stop_id} className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  <strong>Infeasible ({inf.stop_id}):</strong> {inf.reason_code} — {inf.detail}
                </div>
              ))}
            </div>
          </div>

          <LogisticsMap
            markers={result.ordered_stops.map((s) => ({
              id: s.stop_id,
              label: `#${s.sequence_order} ${s.stop_id}`,
              kind: 'DELIVERY',
              lat: s.latitude,
              lng: s.longitude,
            }))}
            polylines={[
              {
                points: result.ordered_stops.map((s) => ({ lat: s.latitude, lng: s.longitude })),
                color: '#14b8a6',
              },
            ]}
          />
        </div>
      )}
    </AppShell>
  );
}
