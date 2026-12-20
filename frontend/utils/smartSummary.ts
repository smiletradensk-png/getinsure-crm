// Free "smart summary" built from the lead's own data (no AI service, no cost).
import { leadHeat } from './leadScore';
import { fmtDur } from './callTracker';
import { fmt12 } from './time12';

const ago = (iso: string) => {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'आज' : d === 1 ? 'काल' : `${d} दिवसांपूर्वी`;
};

export const smartSummary = (lead: any, interactions: any[], calls: any[]): { lines: string[]; tip: string } => {
  const lines: string[] = [];
  const h = leadHeat(lead);
  lines.push(`${h.emoji} ${h.label} लीड · स्टेटस: ${lead.status}${lead.product ? ' · ' + lead.product : ''}`);

  const last = interactions.filter(i => !String(i.id).startsWith('call_'))[0] || interactions[0];
  if (last) lines.push(`शेवटचा संपर्क: ${ago(last.created_at)} (${last.type}${last.description ? ' – ' + String(last.description).slice(0, 60) : ''})`);
  else lines.push('अजून कोणताही संपर्क नोंदवलेला नाही.');

  const connected = calls.filter(c => c.duration > 0).length;
  const notAns = calls.filter(c => c.duration === 0).length;
  if (calls.length) {
    const talk = calls.reduce((a, c) => a + (c.duration || 0), 0);
    lines.push(`कॉल्स: ${calls.length} (झालेले ${connected}, न उचललेले ${notAns}) · एकूण ${fmtDur(talk)}`);
  }
  if (lead.next_followup_date) {
    const [y, m, d] = String(lead.next_followup_date).slice(0, 10).split('-');
    lines.push(`पुढची अपॉइंटमेंट: ${d}-${m}-${y} ${fmt12(lead.next_followup_time)} ${lead.next_followup_type || ''}`.trim());
  }

  let tip = 'आजच पहिला फोन करा.';
  const today = new Date().toISOString().slice(0, 10);
  const fd = String(lead.next_followup_date || '').slice(0, 10);
  if (lead.status === 'Closed') tip = 'पॉलिसी झाली. रिन्यूअल आणि रेफरन्स मागा.';
  else if (lead.status === 'Not Interested') tip = 'सध्या काही करू नका. 3 महिन्यांनी पुन्हा विचारा.';
  else if (notAns >= 3 && connected === 0) tip = 'फोन उचलत नाही. WhatsApp संदेश पाठवा आणि वेगळ्या वेळी (संध्याकाळी) प्रयत्न करा.';
  else if (fd && fd < today) tip = 'फॉलो-अप उशीर झाला आहे. आजच फोन करा.';
  else if (lead.status === 'Pipeline') tip = 'कागदपत्रे आणि पेमेंट पूर्ण करण्यासाठी पुढे ढकला.';
  else if (lead.status === 'Interested') tip = 'कोटेशन पाठवा आणि निर्णयाची तारीख ठरवा.';
  else if (last && Date.now() - new Date(last.created_at).getTime() > 7 * 86400000) tip = 'खूप दिवस संपर्क नाही. एक आठवण संदेश पाठवा.';
  return { lines, tip };
};
