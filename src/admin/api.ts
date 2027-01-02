import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../net/apiClient';

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown> = {}) { super(message); }
}

async function request(path: string, body?: unknown): Promise<Response> {
  const token = getAuthToken();
  try {
    return await fetch(`/api/admin/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError('The server could not be reached. Check your connection.', 0);
  }
}

export async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const res = await request(path, body);
  if (!(res.headers.get('content-type') || '').includes('json')) {
    throw new ApiError('The PHP API is not running on this address.', res.status);
  }
  const json = await res.json();
  if (!res.ok || !json.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('admin:signed-out'));
    throw new ApiError(json.error || `HTTP ${res.status}`, res.status, json);
  }
  return json as T;
}

/** Saves a file that needs the sign-in header, which a plain link cannot send. */
export async function download(path: string, name: string) {
  const res = await request(path);
  if (!res.ok) throw new ApiError('The export failed.', res.status);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Loads a path and keeps the last good answer on screen while refreshing. */
export function useLoad<T>(path: string, pollMs = 0) {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({ data: null, error: null, loading: true });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api<T>(path);
      if (mine === latest.current) setState({ data, error: null, loading: false });
    } catch (e) {
      if (mine === latest.current) setState((s) => ({ ...s, error: e as ApiError, loading: false }));
    }
  }, [path]);
  useEffect(() => {
    reload();
    const id = pollMs ? window.setInterval(() => { if (!document.hidden) reload(); }, pollMs) : 0;
    return () => { latest.current++; window.clearInterval(id); };
  }, [reload, pollMs]);
  return { ...state, reload };
}

// ---- Formatting. The API speaks UTC; the panel shows the admin's own time zone.
const parse = (t: string) => new Date(t.includes('T') ? t : `${t.replace(' ', 'T')}Z`);
export const when = (t?: string | null) => (t ? parse(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '–');
export function ago(t?: string | null) {
  if (!t) return 'never';
  const s = (Date.now() - parse(t).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const span = (sec: number) => (sec >= 86400 ? `${Math.floor(sec / 86400)} d ${Math.floor((sec % 86400) / 3600)} h` : sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : `${Math.floor(sec / 60)} min`);
export const num = (n: number | string) => Number(n).toLocaleString();
export const money = (n: number | string, currency: string) => `${currency} ${Number(n).toLocaleString(undefined, { minimumFractionDigits: currency === 'USD' ? 2 : 0, maximumFractionDigits: 2 })}`;
export function bytes(n: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < 4) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i ? 1 : 0)} ${units[i]}`;
}
export const title = (s: string) => s.replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase());
