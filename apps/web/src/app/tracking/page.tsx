'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LogisticsMap } from '@/components/LogisticsMap';
import { apiFetch, getStoredUser } from '@/lib/api';

const ROUTE_WAYPOINTS = [
  { lat: 41.8781, lng: -87.6298 },
  { lat: 41.8805, lng: -87.6280 },
  { lat: 41.8832, lng: -87.6262 },
  { lat: 41.8858, lng: -87.6244 },
];

export default function TrackingSimulatorPage() {
  const [vehicles, setVehicles] = useState<Array<{ id: string; plate_number: string }>>([]);
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [speedMs, setSpeedMs] = useState(2000);
  const [stepIdx, setStepIdx] = useState(0);
  const [lastEventId, setLastEventId] = useState<string | null>(null);
  const [latestPos, setLatestPos] = useState<{ latitude: number; longitude: number; event_timestamp: string; eta_minutes?: number } | null>(null);
  const [logs, setLogs] = useState<Array<{ time: string; eventId: string; status: string; detail: string }>>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    apiFetch<{ items: Array<{ id: string; plate_number: string }> }>('/vehicles')
      .then((v) => {
        setVehicles(v.items);
        if (v.items[0]) setSelectedVehicle(v.items[0].id);
      })
      .catch(() => {});
  }, []);

  const sendEvent = async (payload: {
    eventId: string;
    lat: number;
    lng: number;
    timestamp: string;
    label: string;
  }) => {
    const user = getStoredUser();
    if (!user || !selectedVehicle) return;
    try {
      const res = await apiFetch<{ status: string; reason?: string; latest_position?: typeof latestPos }>('/tracking/events', {
        method: 'POST',
        body: JSON.stringify({
          event_id: payload.eventId,
          tenant_id: user.tenantId,
          vehicle_id: selectedVehicle,
          latitude: payload.lat,
          longitude: payload.lng,
          speed_kmh: 44,
          heading_deg: 25,
          event_timestamp: payload.timestamp,
          is_simulated: true,
          destination_lat: 41.8858,
          destination_lng: -87.6244,
        }),
      });
      if (res.latest_position) setLatestPos(res.latest_position);
      setLastEventId(payload.eventId);
      setLogs((prev) => [
        { time: new Date().toLocaleTimeString(), eventId: payload.eventId, status: res.status, detail: res.reason || payload.label },
        ...prev.slice(0, 19),
      ]);
    } catch (err) {
      setLogs((prev) => [
        { time: new Date().toLocaleTimeString(), eventId: payload.eventId, status: 'REJECTED', detail: (err as Error).message },
        ...prev.slice(0, 19),
      ]);
    }
  };

  useEffect(() => {
    if (!running || paused || interrupted) return;
    timerRef.current = setInterval(() => {
      const wp = ROUTE_WAYPOINTS[stepIdx % ROUTE_WAYPOINTS.length];
      const evtId = `sim-${Date.now()}-${stepIdx}`;
      sendEvent({
        eventId: evtId,
        lat: wp.lat,
        lng: wp.lng,
        timestamp: new Date().toISOString(),
        label: `Waypoint #${(stepIdx % ROUTE_WAYPOINTS.length) + 1}`,
      });
      setStepIdx((i) => i + 1);
    }, speedMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [running, paused, interrupted, speedMs, stepIdx, selectedVehicle]);

  return (
    <AppShell title="Real-Time Tracking & Synthetic GPS Simulator">
      <div className="mb-4 p-3 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-xs flex items-center justify-between">
        <span><strong>SIMULATION MODE:</strong> All GPS events pass through the real FastAPI Tracking Ingestion API & PostgreSQL.</span>
        {interrupted && <span className="text-amber-600 font-semibold flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Tracking Interruption Active</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <select
              aria-label="Select vehicle for simulation"
              value={selectedVehicle}
              onChange={(e) => setSelectedVehicle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.plate_number}</option>
              ))}
            </select>

            <div className="flex flex-wrap gap-2">
              {!running ? (
                <button type="button" onClick={() => { setRunning(true); setPaused(false); }} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium">
                  <Play className="w-3.5 h-3.5" /> Start
                </button>
              ) : (
                <button type="button" onClick={() => setPaused((p) => !p)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-medium">
                  <Pause className="w-3.5 h-3.5" /> {paused ? 'Resume' : 'Pause'}
                </button>
              )}
              <button type="button" onClick={() => { setRunning(false); setPaused(false); }} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-medium">
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
              <select value={speedMs} onChange={(e) => setSpeedMs(Number(e.target.value))} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs">
                <option value={3000}>1x (3s)</option>
                <option value={1500}>2x (1.5s)</option>
                <option value={750}>4x (0.75s)</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => lastEventId && sendEvent({ eventId: lastEventId, lat: 41.8805, lng: -87.628, timestamp: new Date().toISOString(), label: 'Injected Duplicate Event' })}
                className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Inject Duplicate Event
              </button>
              <button
                type="button"
                onClick={() => sendEvent({ eventId: `late-${Date.now()}`, lat: 41.879, lng: -87.629, timestamp: new Date(Date.now() - 600_000).toISOString(), label: 'Injected Out-of-Order Late Event (-10m)' })}
                className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Inject Out-of-Order Event
              </button>
              <button
                type="button"
                onClick={() => sendEvent({ eventId: `bad-${Date.now()}`, lat: 999.0, lng: -87.62, timestamp: new Date().toISOString(), label: 'Invalid Latitude (999)' })}
                className="px-2.5 py-2 rounded-lg border border-rose-300 text-rose-700 text-xs hover:bg-rose-50"
              >
                Inject Invalid Coords
              </button>
              <button
                type="button"
                onClick={() => setInterrupted((i) => !i)}
                className="px-2.5 py-2 rounded-lg border border-amber-300 text-amber-800 text-xs hover:bg-amber-50 flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> {interrupted ? 'Restore Signal' : 'Simulate Interruption'}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 max-h-72 overflow-y-auto">
            <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">Ingestion Event Log</h3>
            <div className="space-y-1.5 text-xs">
              {logs.map((l, idx) => (
                <div key={idx} className="p-2 rounded bg-slate-50 dark:bg-slate-800/60 flex justify-between gap-2">
                  <div>
                    <span className="font-semibold">{l.status}</span> — {l.detail}
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">{l.time}</span>
                </div>
              ))}
              {logs.length === 0 && <div className="text-slate-500">Start simulation or inject an event to inspect backend behavior.</div>}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <LogisticsMap
            markers={
              latestPos
                ? [{ id: 'sim-veh', label: 'Simulated Vehicle', kind: 'VEHICLE', lat: latestPos.latitude, lng: latestPos.longitude }]
                : [{ id: 'hub', label: 'Chicago Hub', kind: 'WAREHOUSE', lat: 41.8781, lng: -87.6298 }]
            }
            polylines={[{ points: ROUTE_WAYPOINTS, color: '#0ea5e9' }]}
            height={420}
          />
          {latestPos && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs flex flex-wrap gap-6">
              <div><strong>Latest Lat/Lng:</strong> {latestPos.latitude}, {latestPos.longitude}</div>
              <div><strong>Event Timestamp:</strong> {new Date(latestPos.event_timestamp).toLocaleTimeString()}</div>
              <div><strong>ETA:</strong> {latestPos.eta_minutes ? `${latestPos.eta_minutes} min (simulated)` : '—'}</div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
