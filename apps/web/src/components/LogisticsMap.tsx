'use client';

import React, { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { Layers, Maximize2 } from 'lucide-react';

export interface MapMarker {
  id: string;
  label: string;
  kind: 'WAREHOUSE' | 'PICKUP' | 'DELIVERY' | 'VEHICLE';
  lat: number;
  lng: number;
  status?: string;
  subtitle?: string;
}

export interface RouteLine {
  points: Array<{ lat: number; lng: number }>;
  color?: string;
  dashed?: boolean;
}

const TILE_LAYERS = {
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  street: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
};

const KIND_COLOR: Record<MapMarker['kind'], string> = {
  WAREHOUSE: '#14b8a6',
  VEHICLE: '#0ea5e9',
  PICKUP: '#f59e0b',
  DELIVERY: '#10b981',
};

export function LogisticsMap({
  markers,
  polylines = [],
  onSelectMarker,
  selectedId,
  height = 500,
}: {
  markers: MapMarker[];
  polylines?: RouteLine[];
  onSelectMarker?: (id: string) => void;
  selectedId?: string | null;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerGroupRef = useRef<import('leaflet').LayerGroup | null>(null);
  const tileLayerRef = useRef<import('leaflet').TileLayer | null>(null);
  const [mapStyle, setMapStyle] = useState<'dark' | 'street'>('dark');

  useEffect(() => {
    let active = true;
    (async () => {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (!active || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: [41.8818, -87.6298],
        zoom: 12,
        zoomControl: false,
      });

      L.control.zoom({ position: 'bottomright' }).addTo(map);
      const tile = L.tileLayer(TILE_LAYERS[mapStyle].url, {
        attribution: TILE_LAYERS[mapStyle].attribution,
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      tileLayerRef.current = tile;
      layerGroupRef.current = group;
    })();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Switch tile theme dynamically
  useEffect(() => {
    (async () => {
      if (!mapRef.current || !tileLayerRef.current) return;
      const L = (await import('leaflet')).default;
      tileLayerRef.current.remove();
      tileLayerRef.current = L.tileLayer(TILE_LAYERS[mapStyle].url, {
        attribution: TILE_LAYERS[mapStyle].attribution,
        maxZoom: 19,
      }).addTo(mapRef.current);
    })();
  }, [mapStyle]);

  // Render markers and route polylines
  const fitAll = async () => {
    if (!mapRef.current) return;
    const L = (await import('leaflet')).default;
    const pts: Array<[number, number]> = [
      ...markers.map((m) => [m.lat, m.lng] as [number, number]),
      ...polylines.flatMap((p) => p.points.map((pt) => [pt.lat, pt.lng] as [number, number])),
    ];
    if (pts.length > 1) {
      mapRef.current.fitBounds(L.latLngBounds(pts), { padding: [45, 45], maxZoom: 14 });
    } else if (pts.length === 1) {
      mapRef.current.setView(pts[0], 13);
    }
  };

  useEffect(() => {
    (async () => {
      if (!mapRef.current || !layerGroupRef.current) return;
      const L = (await import('leaflet')).default;
      const group = layerGroupRef.current;
      group.clearLayers();

      for (const line of polylines) {
        if (line.points.length < 2) continue;
        const latlngs = line.points.map((p) => [p.lat, p.lng] as [number, number]);
        L.polyline(latlngs, {
          color: line.color || '#38bdf8',
          weight: 4,
          opacity: 0.9,
          dashArray: line.dashed === false ? undefined : '8 6',
        }).addTo(group);
      }

      for (const m of markers) {
        const color = KIND_COLOR[m.kind];
        const isSelected = m.id === selectedId;
        const badgeHtml = `
          <div style="display:flex;align-items:center;gap:6px;transform:translate(-10px,-10px);">
            <div style="
              width:${m.kind === 'VEHICLE' ? 18 : 14}px;
              height:${m.kind === 'VEHICLE' ? 18 : 14}px;
              border-radius:9999px;
              background:${color};
              border:2.5px solid #0f172a;
              box-shadow:0 0 ${isSelected ? '14px' : '8px'} ${color};
            "></div>
            <span style="
              background:rgba(15,23,42,0.88);
              color:#f8fafc;
              padding:2px 7px;
              border-radius:6px;
              font-size:11px;
              font-weight:600;
              border:1px solid ${isSelected ? color : 'rgba(148,163,184,0.3)'};
              white-space:nowrap;
              box-shadow:0 2px 6px rgba(0,0,0,0.35);
            ">${m.label}</span>
          </div>
        `;

        const icon = L.divIcon({
          className: 'routesphere-map-pin',
          html: badgeHtml,
          iconSize: [24, 24],
          iconAnchor: [10, 10],
        });

        const marker = L.marker([m.lat, m.lng], { icon }).addTo(group);
        marker.bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;">
            <strong>${m.label}</strong> (${m.kind})<br/>
            ${m.subtitle ? `<span>${m.subtitle}</span><br/>` : ''}
            <span style="color:#64748b;">${m.lat.toFixed(4)}, ${m.lng.toFixed(4)}</span>
          </div>`
        );
        marker.on('click', () => onSelectMarker?.(m.id));
      }

      fitAll();
    })();
  }, [markers, polylines, selectedId]);

  return (
    <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden shadow-lg">
      {/* Top-left Live Telemetry Badge */}
      <div className="absolute top-3 left-3 z-[400] flex items-center gap-2 bg-slate-950/90 backdrop-blur px-3 py-1.5 rounded-full border border-slate-700 text-xs text-slate-100 shadow">
        <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
        <span className="font-medium">Live Fleet Map</span>
        <span className="text-slate-400">•</span>
        <span className="text-teal-300">Simulated GPS</span>
      </div>

      {/* Top-right Map Controls */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMapStyle((s) => (s === 'dark' ? 'street' : 'dark'))}
          className="flex items-center gap-1.5 bg-slate-950/90 hover:bg-slate-900 text-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs shadow"
          title="Switch map layer"
        >
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          <span>{mapStyle === 'dark' ? 'Dark Ops' : 'Street'}</span>
        </button>
        <button
          type="button"
          onClick={fitAll}
          className="flex items-center gap-1 bg-slate-950/90 hover:bg-slate-900 text-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs shadow"
          title="Fit all markers"
        >
          <Maximize2 className="w-3.5 h-3.5 text-teal-400" />
          <span>Fit</span>
        </button>
      </div>

      <div ref={containerRef} style={{ height }} className="w-full z-0" />

      {/* Bottom Legend */}
      <div className="px-4 py-2 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
        <div className="flex flex-wrap gap-4">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-teal-500" /> Warehouse Hub</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Vehicle (Latest GPS)</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Pickup</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Delivery</span>
        </div>
        <span className="text-slate-500">Click any marker for telemetry details</span>
      </div>
    </div>
  );
}
