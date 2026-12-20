// tiny pub/sub so screens refresh when data changes elsewhere (e.g. after-call sheet)
const subs = new Set<() => void>();
export const onDataChanged = (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn); }; };
export const emitDataChanged = () => { subs.forEach(f => { try { f(); } catch {} }); };
