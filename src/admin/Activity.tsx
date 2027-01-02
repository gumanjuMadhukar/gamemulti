import { useState } from 'react';
import { title, useLoad, when } from './api';
import { LoadState, Pager, Search, Table } from './ui';

interface Row { id: number; admin: string; action: string; target_type: string; target_id: string; details_json: string | null; created_at: string }

function details(json: string | null) {
  try {
    const entries = Object.entries(JSON.parse(json || '{}') as Record<string, unknown>).filter(([, v]) => v !== null && v !== '');
    return entries.map(([k, v]) => `${title(k)}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ') || '–';
  } catch { return json; }
}

export function Activity() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useLoad<{ rows: Row[]; total: number; per: number }>(`audit.php?q=${encodeURIComponent(q)}&page=${page}`);
  return (
    <>
      <div className="mgr-filters"><Search placeholder="Staff member, action or target" onSearch={(v) => { setQ(v); setPage(1); }} /></div>
      <LoadState error={error} loading={loading} empty={!data} />
      {data && <><Table empty="Nothing recorded yet." head={['When', 'Who', 'Did', 'To', 'Details']} rows={data.rows.map((r) => ({ key: r.id, cells: [when(r.created_at), <b>{r.admin}</b>, title(r.action), <>{r.target_id}<small>{title(r.target_type)}</small></>, details(r.details_json)] }))} /><Pager page={page} per={data.per} total={data.total} onPage={setPage} /></>}
    </>
  );
}
