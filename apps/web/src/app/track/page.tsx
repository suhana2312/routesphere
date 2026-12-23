'use client';

import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface TrackResponse {
  shipment: {
    tracking_number: string;
    status: string;
    pickup_address: string;
    delivery_address: string;
    estimated_arrival_at?: string;
    delivered_at?: string;
    is_delayed: boolean;
  };
  timeline: Array<{ status: string; reason?: string; created_at: string }>;
  proofOfDelivery: { recipient_name: string; delivered_at: string; notes?: string } | null;
}

export default function CustomerTrackPage() {
  const [trackingNumber, setTrackingNumber] = useState('RS-2026-1001');
  const [result, setResult] = useState<TrackResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      const data = await apiFetch<TrackResponse>(`/shipments/track/${encodeURIComponent(trackingNumber.trim())}`);
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <AppShell title="Customer Shipment Tracking Portal">
      <div className="max-w-2xl mx-auto space-y-6">
        <form onSubmit={handleLookup} className="flex gap-2">
          <div className="flex-1 flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5">
            <Search className="w-4 h-4 text-slate-400 mr-2" />
            <input
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="Enter tracking number (e.g. RS-2026-1001)"
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium">
            Track
          </button>
        </form>

        {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">{error}</div>}

        {result && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-500">Tracking Number</div>
                <div className="font-mono font-bold text-lg">{result.shipment.tracking_number}</div>
              </div>
              <StatusBadge status={result.shipment.status} delayed={result.shipment.is_delayed} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg">
              <div><strong>Origin:</strong> {result.shipment.pickup_address}</div>
              <div><strong>Destination:</strong> {result.shipment.delivery_address}</div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase text-slate-500 mb-3">Progress Timeline</h3>
              <div className="space-y-2.5">
                {result.timeline.map((t, i) => (
                  <div key={i} className="flex items-start gap-3 text-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-600 mt-1 shrink-0" />
                    <div>
                      <div className="font-semibold">{t.status.replaceAll('_', ' ')}</div>
                      {t.reason && <div className="text-slate-500">{t.reason}</div>}
                      <div className="text-[10px] text-slate-400">{new Date(t.created_at).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {result.proofOfDelivery && (
              <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
                <div className="font-semibold text-emerald-800 dark:text-emerald-300 mb-1">Authorized Proof of Delivery</div>
                <div>Signed by: <strong>{result.proofOfDelivery.recipient_name}</strong></div>
                <div>Delivered at: {new Date(result.proofOfDelivery.delivered_at).toLocaleString()}</div>
                {result.proofOfDelivery.notes && <div>Notes: {result.proofOfDelivery.notes}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
