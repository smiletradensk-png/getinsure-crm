// Free, on-device lead scoring (no AI service, no cost).
export type Heat = { score: number; label: 'Hot' | 'Warm' | 'Cold'; color: string; emoji: string };

export const leadHeat = (l: any): Heat => {
  let s = 0;
  const st = l.status;
  if (st === 'Closed' || st === 'Not Interested') return { score: 0, label: 'Cold', color: '#9E9E9E', emoji: '❄️' };
  if (st === 'Interested') s += 35;
  else if (st === 'Pipeline') s += 30;
  else if (st === 'Follow-up') s += 20;
  else s += 8;

  const created = new Date(l.created_at).getTime();
  if (!isNaN(created)) {
    const days = (Date.now() - created) / 86400000;
    if (days < 2) s += 20; else if (days < 7) s += 10; else if (days > 30) s -= 8;
  }
  const d = new Date(); const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fd = String(l.next_followup_date || '').slice(0, 10);
  if (fd) { if (fd === today) s += 20; else if (fd < today) s += 10; else s += 12; }
  if (l.product && /term|kanya|health|child/i.test(l.product)) s += 5;
  s = Math.max(0, Math.min(100, s));
  if (s >= 55) return { score: s, label: 'Hot', color: '#E53935', emoji: '🔥' };
  if (s >= 30) return { score: s, label: 'Warm', color: '#FB8C00', emoji: '🌤️' };
  return { score: s, label: 'Cold', color: '#42A5F5', emoji: '❄️' };
};
