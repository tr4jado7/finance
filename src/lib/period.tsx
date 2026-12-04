import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { addDays, addMonthsKey, monthKey, monthEnd, todayISO, toISO } from '../../shared/finance.ts';

export type PresetKey = 'week' | 'month' | '30d' | '3m' | '6m' | 'year' | 'custom';
export const PRESETS: [PresetKey, string][] = [
  ['week', 'Esta semana'], ['month', 'Este mês'], ['30d', 'Últimos 30 dias'], ['3m', 'Últimos 3 meses'],
  ['6m', 'Últimos 6 meses'], ['year', 'Este ano'], ['custom', 'Personalizado'],
];

export function rangeFor(p: PresetKey, today: string, custom: { from: string; to: string }) {
  const mk = monthKey(today);
  switch (p) {
    case 'week': { const dow = (new Date(today + 'T12:00:00').getDay() + 6) % 7; const from = addDays(today, -dow); return { from, to: addDays(from, 6) }; }
    case 'month': return { from: `${mk}-01`, to: monthEnd(mk) };
    case '30d': return { from: addDays(today, -29), to: today };
    case '3m': return { from: `${addMonthsKey(mk, -2)}-01`, to: monthEnd(mk) };
    case '6m': return { from: `${addMonthsKey(mk, -5)}-01`, to: monthEnd(mk) };
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case 'custom': return custom;
  }
}
export function previousRange(from: string, to: string) {
  if (from.endsWith('-01') && to === monthEnd(monthKey(to))) {
    const months = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
    return { from: `${addMonthsKey(monthKey(from), -months)}-01`, to: monthEnd(addMonthsKey(monthKey(to), -months)) };
  }
  const days = Math.round((new Date(to + 'T12:00:00').getTime() - new Date(from + 'T12:00:00').getTime()) / 864e5) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

interface PeriodState { preset: PresetKey; from: string; to: string; label: string; setPreset: (p: PresetKey) => void; setCustom: (from: string, to: string) => void }
const Ctx = createContext<PeriodState | null>(null);

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [preset, setPresetState] = useState<PresetKey>(() => (localStorage.getItem('fin.period') as PresetKey) || 'month');
  const [custom, setCustomState] = useState(() => {
    try { return JSON.parse(localStorage.getItem('fin.custom') ?? '') as { from: string; to: string }; }
    catch { const t = todayISO(); return { from: toISO(new Date(t.slice(0, 8) + '01T12:00:00')), to: t }; }
  });
  const value = useMemo<PeriodState>(() => {
    const r = rangeFor(preset, todayISO(), custom);
    return {
      preset, ...r, label: PRESETS.find((p) => p[0] === preset)![1],
      setPreset: (p) => { localStorage.setItem('fin.period', p); setPresetState(p); },
      setCustom: (from, to) => { const c = from <= to ? { from, to } : { from: to, to: from }; localStorage.setItem('fin.custom', JSON.stringify(c)); localStorage.setItem('fin.period', 'custom'); setCustomState(c); setPresetState('custom'); },
    };
  }, [preset, custom]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const usePeriod = () => useContext(Ctx)!;
