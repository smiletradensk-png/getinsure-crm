// Ready WhatsApp messages (Marathi) — filled from the lead's own data, no AI service needed.
export type Tpl = { key: string; title: string; text: (l: any) => string };

const P = (l: any) => l.product || 'विमा';

export const TEMPLATES: Tpl[] = [
  { key: 'intro', title: 'ओळख / पहिला संदेश', text: l => `नमस्कार ${l.name} जी, मी गितेश सोनवणे, GetInsure, नाशिक. तुम्ही ${P(l)} बद्दल माहिती मागितली होती. तुम्हाला सोयीची वेळ कळवा, मी फोन करतो/माहिती पाठवतो.` },
  { key: 'missed', title: 'फोन उचलला नाही', text: l => `नमस्कार ${l.name} जी, मी GetInsure कडून फोन केला होता, पण संपर्क झाला नाही. ${P(l)} बाबत बोलायचे होते. तुम्हाला सोयीची वेळ कळवा.` },
  { key: 'quote', title: 'कोटेशन / माहिती पाठवली', text: l => `${l.name} जी, ${P(l)} साठी तुमचे कोटेशन आणि प्लॅनची माहिती पाठवत आहे. कृपया पाहून कळवा. काही शंका असल्यास मला नक्की विचारा.` },
  { key: 'docs', title: 'कागदपत्रे मागणी', text: l => `${l.name} जी, ${P(l)} पुढे सुरू करण्यासाठी आधार कार्ड, पॅन कार्ड आणि एक फोटो पाठवा. बाकी प्रक्रिया मी पाहतो.` },
  { key: 'remind', title: 'फॉलो-अप आठवण', text: l => `नमस्कार ${l.name} जी, मागच्या चर्चेनुसार ${P(l)} बाबत निर्णय झाला का? मी मदतीसाठी तयार आहे.` },
  { key: 'thanks', title: 'आभार', text: l => `${l.name} जी, तुमच्या वेळेबद्दल आणि विश्वासाबद्दल धन्यवाद. पुढील काहीही मदत लागल्यास कधीही संपर्क करा. - गितेश सोनवणे, GetInsure` },
];
