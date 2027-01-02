import type { Who } from '../models/people';
import { WareKind, WARES } from './goods';
import { TAUMADHI_PLACES } from './taumadhiPlaces';

export interface Product {
  id: string;
  ne: string;
  en: string;
  /** What a customer says at the counter */
  ask: string;
  words: string[];
  price: number;
  /** Health it gives when eaten, 0 for things to keep */
  hp: number;
  /** Width, height and depth of the packet in metres, and its colours */
  size: [number, number, number];
  paint: [string, string];
  label: string;
}

/** Everyday goods. The brands are made up. */
export const PRODUCTS: Product[] = [
  { id: 'biscuit', ne: 'बिस्कुट', en: 'Glucose biscuits', ask: 'Biscuit dinus', words: ['biscuit', 'biskut', 'biscut', 'cookie', 'बिस्कुट'], price: 20, hp: 12, size: [0.2, 0.07, 0.05], paint: ['#e9b824', '#b3201f'], label: 'GLUCO' },
  { id: 'noodles', ne: 'चाउचाउ', en: 'Instant noodles', ask: 'Chau chau dinus', words: ['chau', 'noodle', 'wai', 'चाउ'], price: 25, hp: 20, size: [0.14, 0.11, 0.05], paint: ['#c7261f', '#f7d54a'], label: 'CHAU CHAU' },
  { id: 'water', ne: 'पानी', en: 'Water, 1 litre', ask: 'Pani dinus', words: ['pani', 'water', 'पानी'], price: 25, hp: 15, size: [0.085, 0.27, 0.085], paint: ['#bfe3f5', '#2468a8'], label: 'HIMAL' },
  { id: 'cola', ne: 'चिसो', en: 'Cold drink', ask: 'Chiso dinus', words: ['chiso', 'cola', 'coke', 'cold', 'drink', 'चिसो'], price: 60, hp: 15, size: [0.07, 0.2, 0.07], paint: ['#3b1410', '#d42a22'], label: 'KOLA' },
  { id: 'chips', ne: 'चिप्स', en: 'Potato chips', ask: 'Chips dinus', words: ['chip', 'aalu', 'alu', 'चिप्स'], price: 30, hp: 14, size: [0.16, 0.2, 0.06], paint: ['#2f8f4a', '#ffe36b'], label: 'ALU CRISP' },
  { id: 'chocolate', ne: 'चकलेट', en: 'Chocolate bar', ask: 'Chocolate dinus', words: ['choc', 'chak', 'चकलेट'], price: 50, hp: 16, size: [0.15, 0.065, 0.02], paint: ['#4a2a6b', '#f0c75e'], label: 'DAIRY' },
  { id: 'banana', ne: 'केरा', en: 'Bananas', ask: 'Kera dinus', words: ['kera', 'banana', 'केरा'], price: 15, hp: 18, size: [0.18, 0.06, 0.08], paint: ['#f2cf3a', '#8a6a1c'], label: '' },
  { id: 'tea', ne: 'चियापत्ती', en: 'Ilam tea leaves', ask: 'Chiyapatti dinus', words: ['chiya', 'tea', 'patti', 'चिया'], price: 120, hp: 30, size: [0.1, 0.16, 0.06], paint: ['#1f5a38', '#f3e3b0'], label: 'ILAM TEA' }
];

/** Cooked food, eaten at a table there and then, and a bed for the night */
export const MEALS: Product[] = [
  { id: 'momo', ne: 'मम', en: 'Plate of momo', ask: 'Momo dinus', words: ['momo', 'mamo', 'dumpling', 'म:म', 'मःम', 'मम'], price: 150, hp: 35, size: [0.26, 0.06, 0.26], paint: ['#f1e6cf', '#c8452b'], label: '' },
  { id: 'samaybaji', ne: 'समयबजि', en: 'Samay baji set', ask: 'Samay baji dinus', words: ['samay', 'baji', 'khaja', 'set', 'समय', 'खाजा'], price: 250, hp: 60, size: [0.32, 0.05, 0.32], paint: ['#efe7d2', '#7a3b1d'], label: '' },
  { id: 'bara', ne: 'बारा', en: 'Bara, lentil pancake', ask: 'Bara dinus', words: ['bara', 'wo', 'pancake', 'बारा'], price: 80, hp: 25, size: [0.24, 0.04, 0.24], paint: ['#c08a3c', '#8a5a22'], label: '' },
  { id: 'jujudhau', ne: 'जुजु धौ', en: 'Juju dhau, king of curds', ask: 'Juju dhau dinus', words: ['juju', 'dhau', 'curd', 'yog', 'dahi', 'जुजु', 'धौ', 'दही'], price: 90, hp: 25, size: [0.14, 0.07, 0.14], paint: ['#f6ecd6', '#a8562f'], label: '' },
  { id: 'chiya', ne: 'चिया', en: 'Milk tea', ask: 'Chiya dinus', words: ['chiya', 'tea', 'चिया'], price: 30, hp: 12, size: [0.07, 0.09, 0.07], paint: ['#b98352', '#d9e4e2'], label: '' },
  { id: 'room', ne: 'कोठा', en: 'Room for the night', ask: 'Ek raat ko kotha dinus', words: ['room', 'kotha', 'sleep', 'night', 'bed', 'कोठा'], price: 1200, hp: 0, size: [0.07, 0.02, 0.03], paint: ['#c9a13f', '#8a5a22'], label: '' }
];

export interface Shop { /** A table before the door of a real house, and what is on it */ door?: WareKind; /** A place that cooks, with tables and a room to let */ eatery?: boolean; /** Whose voice the keeper has */ voice?: string; id: string; name: string; sign: string; x: number; z: number; rot: number; keeper: Who; woman?: boolean; greeting: string }
export type RealPlace = Omit<Shop, 'greeting' | 'voice'> & { door: WareKind };
const KIND_NE: Record<WareKind, string> = { tea: 'चिया पसल', cafe: 'क्याफे', restaurant: 'रेस्टुरेन्ट', newari: 'नेवारी खाजा घर', laphing: 'लाफिङ र कोठा', curd: 'जुजु धौ पसल', sweets: 'मिठाई पसल', fruit: 'फलफूल र जुस', craft: 'हस्तकला', wood: 'काष्ठकला', paper: 'नेपाली कागज र चिया', music: 'बाजा पसल', clothes: 'कपडा पसल', khukuri: 'खुकुरी र पश्मिना', shoes: 'जुत्ता पसल', beauty: 'शृङ्गार पसल', houseware: 'भाँडा पसल', pottery: 'माटोका भाँडा', store: 'किराना पसल', phone: 'मोबाइल पसल', lodge: 'गेस्ट हाउस' };
const HI = ['नमस्ते! के दिऊँ?', 'आउनुस् आउनुस्! के चाहियो?', 'नमस्ते! हेर्नुस् न, सबै राम्रो छ।'];
/** Four shopkeepers' voices are recorded, see scripts/voices */
const real = (p: RealPlace, i: number): Shop => ({ ...p, sign: p.sign || KIND_NE[p.door], greeting: HI[i % 3], voice: p.woman ? ['Kanchhi Didi', 'Dipika'][(i >> 1) % 2] : ['Asan Sauji', 'Surya Sauji'][(i >> 1) % 2] });

/** On open ground beside the squares, facing the street */
export const SHOPS: Shop[] = [
  { id: 'basantapur', name: 'Basantapur Kirana Pasal', sign: 'बसन्तपुर किराना पसल', x: -13.5, z: 4.5, rot: 0.4, keeper: 'uncle', greeting: 'नमस्ते! के दिऊँ?', voice: 'Asan Sauji' },
  { id: 'taumadhi', name: 'Taumadhi Kirana Pasal', sign: 'टौमढी किराना पसल', x: 12082.5, z: 3694, rot: 2.75, keeper: 'uncle', greeting: 'नमस्ते! के दिऊँ?', voice: 'Surya Sauji' },
  { id: 'patan', name: 'Mangal Bazaar Store', sign: 'मंगलबजार स्टोर', x: 1838, z: 3402, rot: -1.0, keeper: 'aama', woman: true, greeting: 'आउनुस् है! के चाहियो?', voice: 'Kanchhi Didi' },
  { id: 'boudha', name: 'Boudha Cold Store', sign: 'बौद्ध कोल्ड स्टोर', x: 5466, z: -1877, rot: -1.45, keeper: 'rekha', woman: true, greeting: 'नमस्ते! के चाहियो?', voice: 'Dipika' },
  { id: 'thamel', name: 'Thamel Mini Mart', sign: 'ठमेल मिनी मार्ट', x: 268, z: -1206, rot: 1.2, keeper: 'hari', greeting: 'नमस्ते दाइ! के दिऊँ?', voice: 'Thamel Guide' },
  { id: 'taumadhi-eatery', eatery: true, name: 'Taumadhi Khaja Ghar & Lodge', sign: 'टौमढी खाजा घर र लज', x: 12062, z: 3693.2, rot: Math.PI, keeper: 'rekha', woman: true, greeting: 'नमस्ते! के खानुहुन्छ?', voice: 'Yomari Bajyai' },
  ...TAUMADHI_PLACES.map(real)
];
export const goodsOf = (s: Shop): Product[] => (s.door ? WARES[s.door] : s.eatery ? MEALS : PRODUCTS);
/** Everything that can be in the bag */
export const ALL_GOODS: Product[] = [...new Map([...PRODUCTS, ...Object.values(WARES).flat()].map((p) => [p.id, p])).values()];
/** "How much?", answered with the first things on the table */
export const pricesOf = (goods: Product[]) => { const g = goods.slice(0, 3); return { ne: `${g.map((p) => `${p.ne} ${p.price}`).join(', ')} रुपैयाँ।`, en: `${g.map((p) => `${p.en}: ${p.price}`).join(', ')} rupees.` }; };

/** What somebody means when they say or type something at the counter */
export function understand(text: string, goods: Product[] = PRODUCTS): Product | 'bye' | 'price' | null {
  const t = text.toLowerCase();
  const p = goods.find((q) => q.words.some((w) => t.includes(w)));
  if (p) return p;
  if (/bye|dhanya|thank|pugyo|aunchu|धन्यवाद|no\b|hoina/.test(t)) return 'bye';
  if (/kati|price|how much|कति/.test(t)) return 'price';
  return null;
}
