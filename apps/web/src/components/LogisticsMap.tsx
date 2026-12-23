'use client';

import React from 'react';

export interface MapMarker {
  id: string;
  label: string;
  kind: 'WAREHOUSE' | 'PICKUP' | 'DELIVERY' | 'VEHICLE';
  lat: number;
  lng: number;
  status?: string;
}

export interface RouteLine {
  points: Array<{ lat: number; lng: number }>;
  color?: string;
}

export function LogisticsMap({
  markers,
  polylines = [],
  onSelectMarker,
  selectedId,
  height = 380,
}: {
  markers: MapMarker[];
  polylines?: RouteLine[];
  onSelectMarker?: (id: string) => void;
  selectedId?: string | null;
  height?: number;
}) {
  // Compute bounding box from real coordinates with safe padding
  const allPts = [
    ...markers.map((m) => ({ lat: m.lat, lng: m.lng })),
    ...polylines.flatMap((p) => p.points),
  ];

  const minLat = allPts.length ? Math.min(...allPts.map((p) => p.lat)) - 0.03 : 41.8;
  const maxLat = allPts.length ? Math.max(...allPts.map((p) => p.lat)) + 0.03 : 41.95;
  const minLng = allPts.length ? Math.min(...allPts.map((p) => p.lng)) - 0.03 : -87.7;
  const maxLng = allPts.length ? Math.max(...allPts.map((p) => p.lng)) + 0.03 : -87.55;

  const project = (lat: number, lng: number) => {
    const x = ((lng - minLng) / Math.max(0.0001, maxLng - minLng)) * 760 + 20;
    const y = (1 - (lat - minLat) / Math.max(0.0001, maxLat - minLat)) * 320 + 20;
    return { x, y };
  };

  return (
    <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden">
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-slate-950/85 backdrop-blur px-3 py-1 rounded-full border border-slate-700 text-xs text-slate-200">
        <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
        <span>Interactive Fleet Map • Simulated GPS Telemetry</span>
      </div>

      <svg
        viewBox="0 0 800 360"
        style={{ height }}
        className="w-full bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800"
        role="img"
        aria-label="RouteSphere interactive logistics map"
      >
        {/* Subtle coordinate grid */}
        {[80, 160, 240, 320].map((y) => (
          <line key={`h-${y}`} x1="0" y1={y} x2="800" y2={y} stroke="#1e293b" strokeWidth="1" />
        ))}
        {[160, 320, 480, 640].map((x) => (
          <line key={`v-${x}`} x1={x} y1="0" x2={x} y2="360" stroke="#1e293b" strokeWidth="1" />
        ))}

        {/* Planned / Actual Polylines */}
        {polylines.map((line, idx) => {
          const pts = line.points
            .map((p) => {
              const { x, y } = project(p.lat, p.lng);
              return `${x},${y}`;
            })
            .join(' ');
          return (
            <polyline
              key={idx}
              fill="none"
              stroke={line.color || '#38bdf8'}
              strokeWidth="3"
              strokeDasharray="6 4"
              points={pts}
            />
          );
        })}

        {/* Markers */}
        {markers.map((m) => {
          const { x, y } = project(m.lat, m.lng);
          const isSelected = m.id === selectedId;
          const color =
            m.kind === 'VEHICLE'
              ? '#0ea5e9'
              : m.kind === 'WAREHOUSE'
              ? '#14b8a6'
              : m.kind === 'DELIVERY'
              ? '#10b981'
              : '#f59e0b';

          return (
            <g
              key={m.id}
              transform={`translate(${x}, ${y})`}
              className="cursor-pointer"
              onClick={() => onSelectMarker?.(m.id)}
            >
              {isSelected && <circle r="14" fill={color} opacity="0.25" />}
              <circle r={m.kind === 'VEHICLE' ? 8 : 6} fill={color} stroke="#0f172a" strokeWidth="2" />
              <text
                x="11"
                y="4"
                fill="#e2e8f0"
                fontSize="11"
                fontWeight={isSelected ? '700' : '500'}
              >
                {m.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="px-4 py-2 bg-slate-950/90 border-t border-slate-800 flex flex-wrap gap-4 text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-teal-500" /> Warehouse</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Vehicle (Latest GPS)</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Pickup</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Delivery</span>
      </div>
    </div>
  );
}
