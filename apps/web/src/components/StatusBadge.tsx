'use client';

const STATUS_STYLES: Record<string, string> = {
  CREATED: 'bg-slate-100 text-slate-700 border-slate-300',
  READY_FOR_DISPATCH: 'bg-sky-50 text-sky-700 border-sky-200',
  ASSIGNED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PICKED_UP: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  IN_TRANSIT: 'bg-blue-50 text-blue-700 border-blue-200',
  OUT_FOR_DELIVERY: 'bg-teal-50 text-teal-700 border-teal-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  AVAILABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-slate-200 text-slate-600 border-slate-300',
  FAILED_DELIVERY: 'bg-rose-50 text-rose-700 border-rose-200',
  RETURNED: 'bg-rose-50 text-rose-700 border-rose-200',
  MAINTENANCE: 'bg-amber-50 text-amber-800 border-amber-300',
  DELAYED: 'bg-amber-50 text-amber-800 border-amber-300',
};

export function StatusBadge({ status, delayed = false }: { status: string; delayed?: boolean }) {
  const style = STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}>
        {status.replaceAll('_', ' ')}
      </span>
      {delayed && (
        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300">
          DELAYED
        </span>
      )}
    </span>
  );
}
