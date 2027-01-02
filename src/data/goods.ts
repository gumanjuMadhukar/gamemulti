import type { Product } from './shops';

/** Shape of a thing on a shop's table, built in src/scene/GoodsTable.tsx */
export type Shape = 'bowl' | 'box' | 'cup' | 'plate' | 'cloth' | 'mask' | 'scroll' | 'drum' | 'flute' | 'singing' | 'pot' | 'lamp' | 'cap' | 'shoes' | 'bangles' | 'bottle' | 'fruit' | 'sweets' | 'book' | 'knife' | 'phone' | 'jug' | 'key' | 'figure';
export interface Ware extends Product { shape: Shape }
const w = (id: string, ne: string, en: string, ask: string, words: string, price: number, hp: number, shape: Shape, a: string, b: string): Ware => ({ id, ne, en, ask: `${ask} dinus`, words: [...words.split(' '), ne], price, hp, size: [0.2, 0.2, 0.2], paint: [a, b], label: '', shape });

const TEA = w('chiya-cup', 'दूध चिया', 'Milk tea', 'Chiya', 'chiya tea', 30, 12, 'cup', '#b98352', '#dfe9e6');
const COFFEE = w('coffee', 'कफी', 'Coffee', 'Coffee', 'coffee kafi', 150, 14, 'cup', '#4a2a18', '#f2efe8');
const MOMO = w('tapari-momo', 'टपरी मम', 'Momo on a leaf plate', 'Momo', 'momo mamo dumpling', 120, 32, 'plate', '#f1e6cf', '#5d7a35');
const BARA = w('wo', 'बारा', 'Bara, lentil pancake', 'Bara', 'bara wo pancake', 80, 25, 'plate', '#c08a3c', '#5d7a35');
const CHATAMARI = w('chatamari', 'चतांमरि', 'Chatamari, rice crepe', 'Chatamari', 'chatamari pizza crepe', 180, 35, 'plate', '#ecd9ae', '#b5452b');
const YOMARI = w('yomari', 'योमरी', 'Yomari, sweet dumpling', 'Yomari', 'yomari', 60, 22, 'sweets', '#f4ead2', '#7a4a22');
const DHAU = w('dhau', 'जुजु धौ', 'Juju dhau, king of curds', 'Juju dhau', 'juju dhau curd dahi yog', 90, 25, 'bowl', '#a8562f', '#f6ecd6');
const SHAWL = w('pashmina', 'पश्मिना', 'Pashmina shawl', 'Pashmina', 'pashmina shawl', 2500, 0, 'cloth', '#9c2f3c', '#e7c777');
const SAREE = w('hakupatasi', 'हाकु पटासी', 'Haku patasi, black and red sari', 'Haku patasi', 'haku patasi sari', 3800, 0, 'cloth', '#17161a', '#b5261f');
const TOPI = w('topi', 'ढाका टोपी', 'Dhaka topi', 'Topi', 'topi cap hat', 450, 0, 'cap', '#7d1a20', '#c9b48a');
const MASK = w('mask', 'भैरव मुकुण्डो', 'Bhairav mask', 'Mukundo', 'mask mukundo bhairav', 1500, 0, 'mask', '#234f9a', '#d8a53a');
const WINDOW = w('window', 'आँखीझ्याल', 'Carved peacock window, small', 'Jhyal', 'window jhyal peacock carving', 2800, 0, 'figure', '#5b3418', '#8a5a2c');
const THANGKA = w('thangka', 'थाङ्का', 'Thangka painting', 'Thangka', 'thangka painting', 3500, 0, 'scroll', '#a52a2a', '#e0b04a');
const BUDDHA = w('buddha', 'बुद्धको मूर्ति', 'Small brass Buddha', 'Murti', 'buddha murti statue', 3200, 0, 'figure', '#b8862f', '#e8c56a');
const ROOM = w('room', 'कोठा', 'Room for the night', 'Kotha', 'room kotha sleep night bed', 1200, 0, 'key', '#c9a13f', '#8a5a22');
const WATER = w('water-b', 'पानी', 'Water, 1 litre', 'Pani', 'pani water', 25, 15, 'bottle', '#bfe3f5', '#2468a8');
const COLD = w('cold-b', 'चिसो', 'Cold drink', 'Chiso', 'chiso cola cold', 60, 15, 'bottle', '#3b1410', '#d42a22');

export const WARES = {
  tea: [TEA, w('black-tea', 'कालो चिया', 'Black tea', 'Kalo chiya', 'kalo black', 20, 8, 'cup', '#5a2410', '#dfe9e6'), w('sel', 'सेल रोटी', 'Sel roti', 'Sel roti', 'sel roti', 40, 18, 'sweets', '#c07a30', '#8a4f1a'), BARA, w('biscuit-t', 'बिस्कुट', 'Biscuits', 'Biscuit', 'biscuit biskut', 20, 10, 'box', '#e9b824', '#b3201f')],
  cafe: [COFFEE, TEA, w('cake', 'केक', 'Slice of cake', 'Cake', 'cake kek', 180, 20, 'sweets', '#6a3b22', '#f4e6d0'), w('sandwich', 'स्यान्डविच', 'Sandwich', 'Sandwich', 'sandwich', 250, 38, 'plate', '#d9b070', '#6b9a3c'), w('juice', 'जुस', 'Fresh juice', 'Juice', 'juice jus', 150, 20, 'bottle', '#ef8a24', '#ffffff'), MOMO],
  restaurant: [MOMO, w('chowmein', 'चाउमिन', 'Chow mein', 'Chowmein', 'chow noodle', 160, 40, 'plate', '#d39a45', '#6b9a3c'), w('dalbhat', 'दाल भात', 'Dal bhat', 'Dal bhat', 'dal bhat rice', 300, 65, 'plate', '#f4efdf', '#c8862f'), w('thukpa', 'थुक्पा', 'Thukpa, noodle soup', 'Thukpa', 'thukpa soup', 170, 42, 'bowl', '#e8e2d2', '#c8702b'), COLD, TEA],
  newari: [BARA, CHATAMARI, w('samay', 'समयबजि', 'Samay baji set', 'Samay baji', 'samay baji khaja', 250, 60, 'plate', '#f4efdf', '#7a3b1d'), YOMARI, w('aalu-tama', 'आलु तामा', 'Aloo tama, bamboo shoot soup', 'Alu tama', 'alu tama', 120, 28, 'bowl', '#a8562f', '#d9a93c'), DHAU],
  laphing: [w('laphing', 'लाफिङ', 'Laphing, cold spicy noodles', 'Laphing', 'laphing laping', 100, 26, 'bowl', '#e8e2d2', '#b5261f'), w('thenthuk', 'थेन्थुक', 'Thenthuk, hand-pulled noodles', 'Thenthuk', 'thenthuk', 180, 42, 'bowl', '#e8e2d2', '#c8702b'), MOMO, COLD, ROOM],
  curd: [DHAU, w('dhau-big', 'ठूलो जुजु धौ', 'Large bowl of juju dhau', 'Thulo juju dhau', 'thulo large big', 350, 60, 'bowl', '#a8562f', '#f6ecd6'), w('lassi', 'लस्सी', 'Lassi', 'Lassi', 'lassi', 100, 24, 'bottle', '#f7f1e2', '#e9b8c0')],
  sweets: [w('jeri', 'जेरी', 'Jeri', 'Jeri', 'jeri jalebi', 40, 16, 'sweets', '#e8861c', '#c9600e'), w('laddu', 'लड्डु', 'Laddu', 'Laddu', 'laddu ladoo', 30, 14, 'sweets', '#e9a52c', '#c47a12'), w('barfi', 'बर्फी', 'Barfi', 'Barfi', 'barfi burfi', 60, 18, 'sweets', '#f2e6cc', '#c9ced1'), w('lakhamari', 'लाखामरी', 'Lakhamari, festival bread', 'Lakhamari', 'lakhamari', 250, 40, 'sweets', '#d79a4a', '#f2dcae'), w('samosa', 'समोसा', 'Samosa', 'Samosa', 'samosa singada', 30, 20, 'sweets', '#c98a3a', '#9a5f20')],
  fruit: [w('orange', 'सुन्तला', 'Oranges', 'Suntala', 'suntala orange', 80, 20, 'fruit', '#ef8a1c', '#3f7a2c'), w('apple', 'स्याउ', 'Apples', 'Syau', 'syau apple', 120, 22, 'fruit', '#c22a2a', '#5a3a1c'), w('kera', 'केरा', 'Bananas', 'Kera', 'kera banana', 60, 20, 'fruit', '#f2cf3a', '#8a6a1c'), w('fresh-juice', 'अनारको जुस', 'Pomegranate juice', 'Juice', 'juice jus anar', 200, 30, 'bottle', '#a81c3a', '#ffffff')],
  craft: [MASK, WINDOW, THANGKA, BUDDHA, w('puppet', 'कठपुतली', 'Puppet of a goddess', 'Kathputali', 'puppet kathputali', 800, 0, 'figure', '#b5261f', '#e8c56a')],
  wood: [WINDOW, w('ganesh', 'काठको गणेश', 'Carved wooden Ganesh', 'Ganesh', 'ganesh', 1800, 0, 'figure', '#6b3f1e', '#9a6a38'), w('frame', 'काठको फ्रेम', 'Carved photo frame', 'Frame', 'frame', 900, 0, 'scroll', '#5b3418', '#d9cba8'), MASK],
  paper: [w('notebook', 'नेपाली कागजको कापी', 'Lokta paper notebook', 'Kapi', 'kapi notebook book', 350, 0, 'book', '#b5452b', '#efe3c6'), w('lantern', 'कागजको बत्ती', 'Lokta paper lantern', 'Batti', 'batti lantern lamp', 600, 0, 'lamp', '#f0d9a0', '#a8402a'), w('ilam', 'इलाम चियापत्ती', 'Ilam tea leaves', 'Chiyapatti', 'chiyapatti ilam tea', 250, 0, 'box', '#1f5a38', '#f3e3b0'), w('masala', 'मसला चिया', 'Masala tea mix', 'Masala', 'masala', 300, 0, 'box', '#a8501f', '#f3e3b0')],
  music: [w('madal', 'मादल', 'Madal drum', 'Madal', 'madal drum', 3500, 0, 'drum', '#7a3b1d', '#e6d9bd'), w('bansuri', 'बाँसुरी', 'Bamboo flute', 'Bansuri', 'bansuri flute', 450, 0, 'flute', '#c79a4c', '#7a3b1d'), w('bowl', 'सिङ्गिङ बोल', 'Singing bowl', 'Singing bowl', 'singing bowl', 2200, 0, 'singing', '#c29a3c', '#6a4a16'), w('dhime', 'धिमे बाजा', 'Dhime drum', 'Dhime', 'dhime', 6500, 0, 'drum', '#b5261f', '#e6d9bd')],
  clothes: [SHAWL, SAREE, TOPI, w('jacket', 'ज्याकेट', 'Warm jacket', 'Jacket', 'jacket jyaket coat', 3200, 0, 'cloth', '#24405f', '#d9703a')],
  khukuri: [w('khukuri', 'खुकुरी', 'Khukuri', 'Khukuri', 'khukuri knife', 2800, 0, 'knife', '#c9ced1', '#3a2414'), SHAWL, TOPI],
  shoes: [w('sandals', 'चप्पल', 'Sandals', 'Chappal', 'chappal sandal slipper', 450, 0, 'shoes', '#3a2a20', '#c9a06a'), w('sneakers', 'जुत्ता', 'Shoes', 'Jutta', 'jutta shoe sneaker', 1800, 0, 'shoes', '#e8e6e0', '#b5261f'), w('docha', 'डोचा', 'Felt indoor shoes', 'Docha', 'docha felt', 700, 0, 'shoes', '#8a2f5a', '#f2e6cc')],
  beauty: [w('bangles', 'चुरा', 'Glass bangles', 'Chura', 'chura bangle', 180, 0, 'bangles', '#b5261f', '#2f8f4a'), w('tika', 'टीका', 'Packet of tika', 'Tika', 'tika', 50, 0, 'box', '#c2231d', '#f4d35e'), w('mehendi', 'मेहेन्दी', 'Henna', 'Mehendi', 'mehendi henna', 60, 0, 'box', '#3f7a2c', '#e8d9a0')],
  houseware: [w('karuwa', 'करुवा', 'Karuwa, brass water jug', 'Karuwa', 'karuwa jug', 1800, 0, 'jug', '#c29a3c', '#8a6a1c'), w('sukunda', 'सुकुन्दा', 'Sukunda, oil lamp', 'Sukunda', 'sukunda lamp', 3000, 0, 'lamp', '#b8862f', '#7a5a1a'), w('thal', 'थाल', 'Steel plate', 'Thal', 'thal plate', 250, 0, 'plate', '#c9ced1', '#c9ced1')],
  pottery: [w('vase', 'माटोको फूलदानी', 'Clay vase', 'Phuldani', 'phuldani vase', 450, 0, 'pot', '#a8562f', '#7a3b1d'), w('diyo', 'माटोको दियो', 'Clay oil lamps', 'Diyo', 'diyo lamp', 20, 0, 'bowl', '#b5603a', '#f0b040'), w('khutruke', 'खुत्रुके', 'Piggy bank', 'Khutruke', 'khutruke piggy bank', 150, 0, 'pot', '#b5603a', '#3a2018'), w('cups', 'सेरामिक कप', 'Glazed cup', 'Cup', 'cup kap ceramic', 300, 0, 'cup', '#2f6f8a', '#2f6f8a')],
  store: [w('chau', 'चाउचाउ', 'Instant noodles', 'Chau chau', 'chau noodle', 25, 20, 'box', '#c7261f', '#f7d54a'), w('biscuit-s', 'बिस्कुट', 'Biscuits', 'Biscuit', 'biscuit biskut', 20, 10, 'box', '#e9b824', '#b3201f'), WATER, COLD, w('choco', 'चकलेट', 'Chocolate bar', 'Chocolate', 'choc chak', 50, 16, 'box', '#4a2a6b', '#f0c75e')],
  phone: [w('recharge', 'रिचार्ज कार्ड', 'Recharge card', 'Recharge', 'recharge card', 100, 0, 'box', '#2a5d9c', '#ffffff'), w('earphone', 'इयरफोन', 'Earphones', 'Earphone', 'earphone ear', 600, 0, 'phone', '#17181a', '#e8e6e0'), w('charger', 'चार्जर', 'Phone charger', 'Charger', 'charger', 500, 0, 'phone', '#f2f2ee', '#8d8880')],
  lodge: [ROOM, w('dalbhat-l', 'दाल भात', 'Dal bhat', 'Dal bhat', 'dal bhat rice', 300, 65, 'plate', '#f4efdf', '#c8862f'), TEA, WATER]
} satisfies Record<string, Ware[]>;
export type WareKind = keyof typeof WARES;
