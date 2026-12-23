'use client';

import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiFetch } from '@/lib/api';

export default function AnalyticsPage() {
  const [data, setData] = useState<{ summary: Record<string, number>; statusDistribution: Array<{ status: string; count: number }> } | null>(null);

  useEffect(() => {
    apiFetch<typeof data>('/analytics/overview').then(setData).catch(() => {});
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ...Object.entries(data.summary).map(([k, v]) => [k, String(v)]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `routesphere-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="Logistics Analytics & Reports">
      <div className="flex justify-end mb-4">
        <button type="button" onClick={exportCsv} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium">
          <Download className="w-4 h-4" /> Export CSV Report
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data &&
          Object.entries(data.summary).map(([key, val]) => (
            <div key={key} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs uppercase text-slate-500">{key.replaceAll('_', ' ')}</div>
              <div className="text-2xl font-bold mt-1">{typeof val === 'number' ? Number(val.toFixed(2)) : val}</div>
            </div>
          ))}
      </div>
    </AppShell>
  );
}
