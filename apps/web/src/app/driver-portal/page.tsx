'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiFetch } from '@/lib/api';

interface Assignment {
  id: string;
  shipment_id: string;
  tracking_number: string;
  shipment_status: string;
  pickup_address: string;
  delivery_address: string;
  plate_number: string;
  status: string;
}

export default function DriverPortalPage() {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [recipient, setRecipient] = useState('Claire Bennett');
  const [podNotes, setPodNotes] = useState('Delivered at main dock');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const data = await apiFetch<{ items: Assignment[] }>('/dispatch/assignments');
    setAssignments(data.items);
  };

  useEffect(() => {
    load().catch((e) => setMsg((e as Error).message));
  }, []);

  const acknowledge = async (id: string) => {
    setMsg(null);
    try {
      await apiFetch(`/dispatch/assignments/${id}/acknowledge`, { method: 'POST' });
      setMsg('Assignment acknowledged.');
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const updateStatus = async (shipmentId: string, status: string) => {
    setMsg(null);
    try {
      await apiFetch(`/shipments/${shipmentId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setMsg(`Shipment updated to ${status}.`);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const submitPod = async (shipmentId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/shipments/${shipmentId}/pod`, {
        method: 'POST',
        body: JSON.stringify({
          recipientName: recipient,
          signatureData: `SIG_SYNTHETIC_${recipient.toUpperCase().replace(/\s+/g, '_')}`,
          notes: podNotes,
        }),
      });
      setMsg('Proof of Delivery recorded. You may now mark DELIVERED.');
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <AppShell title="Driver Task Portal (Mobile-First)">
      <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
        Safety Notice: Only interact with RouteSphere while safely parked. Do not operate while a vehicle is in motion.
      </div>

      {msg && <div className="mb-4 p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-sm">{msg}</div>}

      <div className="max-w-xl mx-auto space-y-4">
        {assignments.map((a) => (
          <div key={a.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-base">{a.tracking_number}</span>
              <StatusBadge status={a.shipment_status} />
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div><strong>Vehicle:</strong> {a.plate_number}</div>
              <div><strong>Pickup:</strong> {a.pickup_address}</div>
              <div><strong>Delivery:</strong> {a.delivery_address}</div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              {a.status === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => acknowledge(a.id)}
                  className="col-span-2 py-3 rounded-lg bg-indigo-600 text-white text-sm font-semibold"
                >
                  Acknowledge Assignment
                </button>
              )}
              <button
                type="button"
                onClick={() => updateStatus(a.shipment_id, 'PICKED_UP')}
                className="py-3 rounded-lg bg-sky-600 text-white text-xs font-semibold"
              >
                Confirm Pickup
              </button>
              <button
                type="button"
                onClick={() => updateStatus(a.shipment_id, 'IN_TRANSIT')}
                className="py-3 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Start Trip (In Transit)
              </button>
              <button
                type="button"
                onClick={() => updateStatus(a.shipment_id, 'OUT_FOR_DELIVERY')}
                className="py-3 rounded-lg bg-teal-600 text-white text-xs font-semibold"
              >
                Out for Delivery
              </button>
              <button
                type="button"
                onClick={() => updateStatus(a.shipment_id, 'DELIVERED')}
                className="py-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
              >
                Complete Delivery
              </button>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold">Proof of Delivery</div>
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Recipient Name"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
              />
              <input
                value={podNotes}
                onChange={(e) => setPodNotes(e.target.value)}
                placeholder="Delivery notes"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
              />
              <button
                type="button"
                onClick={() => submitPod(a.shipment_id)}
                className="w-full py-2.5 rounded-lg bg-slate-800 text-white text-xs font-medium"
              >
                Submit Synthetic POD
              </button>
            </div>
          </div>
        ))}
        {assignments.length === 0 && (
          <div className="text-center text-sm text-slate-500 py-8">No active driver assignments found.</div>
        )}
      </div>
    </AppShell>
  );
}
