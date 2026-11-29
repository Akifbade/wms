import React, { useMemo, useState } from 'react';

type FillStatus = 'empty' | 'partial' | 'full';
type OccupancyFilter = 'all' | FillStatus;

export type MapRack = {
  id: string;
  code: string;
  zone?: string | null;
  location?: string | null;
  capacityUsed?: number | null;
  capacityTotal?: number | null;
  capacityMode?: string | null;
  status?: string | null;
  currentBoxes?: number | null;
  cbmUsed?: number | null;
  cbmCapacity?: number | null;
  companyProfile?: { name?: string | null } | null;
};

function getFill(rack: MapRack): { status: FillStatus; pct: number; used: number; total: number } {
  const used = Number(rack.capacityUsed ?? 0) || 0;
  const totalRaw = Number(rack.capacityTotal ?? 0) || 0;
  const mode = rack.capacityMode || 'FIXED';
  // Unlimited / zero total: treat any stock as partial, zero as empty
  if (mode === 'UNLIMITED' || totalRaw <= 0) {
    if (used <= 0) return { status: 'empty', pct: 0, used, total: totalRaw };
    return { status: 'partial', pct: 50, used, total: totalRaw };
  }
  const pct = Math.min(100, Math.round((used / totalRaw) * 100));
  if (used <= 0) return { status: 'empty', pct: 0, used, total: totalRaw };
  if (used >= totalRaw) return { status: 'full', pct: 100, used, total: totalRaw };
  return { status: 'partial', pct, used, total: totalRaw };
}

function tileClasses(status: FillStatus, pct: number, selected: boolean): string {
  const ring = selected ? 'ring-2 ring-blue-600 ring-offset-1' : '';
  if (status === 'empty') {
    return `bg-white border-slate-300 text-slate-700 hover:border-slate-400 ${ring}`;
  }
  if (status === 'full') {
    return `bg-rose-100 border-rose-400 text-rose-900 hover:border-rose-500 ${ring}`;
  }
  // partial — split low / high for quick read
  if (pct >= 70) {
    return `bg-amber-100 border-amber-400 text-amber-950 hover:border-amber-500 ${ring}`;
  }
  return `bg-emerald-50 border-emerald-300 text-emerald-900 hover:border-emerald-400 ${ring}`;
}

function sortRackCode(a: string, b: string): number {
  // Natural-ish: 10A before 10B, zone number first
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

interface RackMapViewProps {
  racks: MapRack[];
  onRackClick: (rack: MapRack) => void;
}

export const RackMapView: React.FC<RackMapViewProps> = ({ racks, onRackClick }) => {
  const [occFilter, setOccFilter] = useState<OccupancyFilter>('all');
  const [search, setSearch] = useState('');
  const [hoverId, setHoverId] = useState<string | null>(null);

  const enriched = useMemo(
    () =>
      racks.map((r) => {
        const fill = getFill(r);
        return { rack: r, ...fill };
      }),
    [racks]
  );

  const totals = useMemo(() => {
    const empty = enriched.filter((e) => e.status === 'empty').length;
    const full = enriched.filter((e) => e.status === 'full').length;
    const partial = enriched.filter((e) => e.status === 'partial').length;
    const boxesUsed = enriched.reduce((s, e) => s + e.used, 0);
    const boxesTotal = enriched.reduce((s, e) => s + (e.total > 0 ? e.total : 0), 0);
    return {
      total: enriched.length,
      empty,
      partial,
      full,
      inUse: partial + full,
      boxesUsed,
      boxesTotal,
      boxPct: boxesTotal > 0 ? Math.round((boxesUsed / boxesTotal) * 100) : 0,
    };
  }, [enriched]);

  const q = search.trim().toLowerCase();
  const visible = useMemo(() => {
    return enriched.filter((e) => {
      if (occFilter !== 'all' && e.status !== occFilter) return false;
      if (!q) return true;
      const r = e.rack;
      const hay = [
        r.code,
        r.zone,
        r.location,
        r.companyProfile?.name,
        String(r.status || ''),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enriched, occFilter, q]);

  const byZone = useMemo(() => {
    const map = new Map<string, typeof visible>();
    for (const e of visible) {
      const z = e.rack.zone || 'Unassigned';
      if (!map.has(z)) map.set(z, []);
      map.get(z)!.push(e);
    }
    for (const list of map.values()) {
      list.sort((a, b) => sortRackCode(a.rack.code || '', b.rack.code || ''));
    }
    const keys = Array.from(map.keys()).sort((a, b) => {
      if (a === 'Unassigned') return 1;
      if (b === 'Unassigned') return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    return keys.map((zone) => ({ zone, items: map.get(zone)! }));
  }, [visible]);

  const hover = hoverId ? enriched.find((e) => e.rack.id === hoverId) : null;

  const chip = (key: OccupancyFilter, label: string, count: number, activeClass: string) => (
    <button
      key={key}
      type="button"
      onClick={() => setOccFilter(key)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
        occFilter === key
          ? activeClass
          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
      }`}
    >
      <span>{label}</span>
      <span
        className={`text-xs px-1.5 py-0.5 rounded ${
          occFilter === key ? 'bg-black/10' : 'bg-slate-100 text-slate-500'
        }`}
      >
        {count}
      </span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Clear occupancy summary — rack counts, not only boxes */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Warehouse map</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each square = one rack. Green = free space, amber = filling, red = full, white = empty.
            </p>
          </div>
          <div className="relative w-full md:w-56">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rack / client…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Total racks</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{totals.total}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Empty</p>
            <p className="text-2xl font-bold text-slate-800 tabular-nums">{totals.empty}</p>
            <p className="text-[11px] text-slate-500">
              {totals.total ? Math.round((totals.empty / totals.total) * 100) : 0}% free racks
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
            <p className="text-[11px] font-medium text-emerald-700 uppercase tracking-wide">In use</p>
            <p className="text-2xl font-bold text-emerald-900 tabular-nums">{totals.inUse}</p>
            <p className="text-[11px] text-emerald-700/80">partial + full</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
            <p className="text-[11px] font-medium text-amber-800 uppercase tracking-wide">Partial</p>
            <p className="text-2xl font-bold text-amber-950 tabular-nums">{totals.partial}</p>
            <p className="text-[11px] text-amber-800/70">has stock, not full</p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium text-rose-800 uppercase tracking-wide">Full</p>
            <p className="text-2xl font-bold text-rose-950 tabular-nums">{totals.full}</p>
            <p className="text-[11px] text-rose-800/70">no free slots</p>
          </div>
        </div>

        {/* Box fill bar — secondary */}
        <div className="mb-3">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Box capacity across shown racks</span>
            <span className="tabular-nums font-medium text-slate-700">
              {totals.boxesUsed} / {totals.boxesTotal} ({totals.boxPct}%)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200">
            <div
              className="h-full bg-slate-600 rounded-full transition-all"
              style={{ width: `${Math.min(100, totals.boxPct)}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {chip('all', 'All', totals.total, 'bg-slate-800 text-white border-slate-800')}
          {chip('empty', 'Empty only', totals.empty, 'bg-white text-slate-900 border-slate-400 shadow-sm')}
          {chip('partial', 'Partial only', totals.partial, 'bg-amber-600 text-white border-amber-600')}
          {chip('full', 'Full only', totals.full, 'bg-rose-600 text-white border-rose-600')}
        </div>

        {/* Legend */}
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600 border-t border-slate-100 pt-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-slate-300 bg-white" /> Empty
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-emerald-300 bg-emerald-50" /> Low fill
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-amber-400 bg-amber-100" /> High fill (70%+)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-rose-400 bg-rose-100" /> Full
          </span>
        </div>
      </div>

      {hover && (
        <div className="bg-slate-900 text-white text-sm rounded-lg px-3 py-2 flex flex-wrap gap-x-4 gap-y-1">
          <span className="font-semibold">{hover.rack.code}</span>
          <span className="text-slate-300">Zone {hover.rack.zone || '—'}</span>
          <span>
            {hover.used}/{hover.total || '∞'} boxes · {hover.pct}%
          </span>
          {hover.rack.companyProfile?.name && (
            <span className="text-slate-300">{hover.rack.companyProfile.name}</span>
          )}
          <span className="capitalize text-slate-300">{hover.status}</span>
        </div>
      )}

      {byZone.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 text-center">
          <p className="text-slate-600 font-medium">No racks match this filter</p>
          <p className="text-sm text-slate-400 mt-1">Try All or clear search</p>
        </div>
      ) : (
        <div className="space-y-4">
          {byZone.map(({ zone, items }) => {
            const zEmpty = items.filter((i) => i.status === 'empty').length;
            const zFull = items.filter((i) => i.status === 'full').length;
            const zPartial = items.filter((i) => i.status === 'partial').length;
            return (
              <div key={zone} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {zone === 'Unassigned' ? 'Unassigned' : `Zone ${zone}`}
                    </h3>
                    <span className="text-xs text-slate-500">{items.length} racks</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                    <span className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-700">
                      {zEmpty} empty
                    </span>
                    <span className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800">
                      {zPartial} partial
                    </span>
                    <span className="px-2 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-800">
                      {zFull} full
                    </span>
                  </div>
                </div>
                <div className="p-3 grid grid-cols-4 xs:grid-cols-5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12 gap-1.5">
                  {items.map(({ rack, status, pct, used, total }) => (
                    <button
                      key={rack.id}
                      type="button"
                      title={`${rack.code} — ${used}/${total || '∞'} (${pct}%) ${status}`}
                      onMouseEnter={() => setHoverId(rack.id)}
                      onMouseLeave={() => setHoverId((id) => (id === rack.id ? null : id))}
                      onClick={() => onRackClick(rack)}
                      className={`relative min-h-[52px] rounded-md border px-1 py-1.5 text-left transition-colors ${tileClasses(
                        status,
                        pct,
                        hoverId === rack.id
                      )}`}
                    >
                      <div className="text-[11px] font-bold leading-tight truncate">{rack.code}</div>
                      <div className="text-[10px] tabular-nums opacity-80 leading-tight mt-0.5">
                        {total > 0 ? `${used}/${total}` : used > 0 ? `${used}` : '—'}
                      </div>
                      {status !== 'empty' && total > 0 && (
                        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-black/5">
                          <div
                            className={`h-full ${
                              status === 'full' ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RackMapView;
