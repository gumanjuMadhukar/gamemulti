import type { Who } from '../models/people';

/** People of the squares who stop for a chat. Names are from the voice list, so each keeps their own voice. */
export const NAMES: Partial<Record<Who, string>> = {
  aama: 'Saraswati Aama', sita: 'Sabina', uncle: 'Bishnu Kaka', elder: 'Narayan Baje', student: 'Prakash', gita: 'Gita Didi',
  kiran: 'Kiran', hari: 'Ram Dai', maya: 'Anisha', rekha: 'Dipika', boy: 'Aarav'
};
export interface Say { ne: string; en: string }
export interface Topic { id: string; ask: Say; replies: Say[] }

export const HELLO: Say[] = [
  { ne: 'नमस्ते! सन्चै हुनुहुन्छ?', en: 'Namaste! Are you well?' },
  { ne: 'नमस्ते! बस्नुस् न, गफ गरौं।', en: 'Namaste! Sit down, let us chat.' },
  { ne: 'ज्वजलपा! कहाँबाट आउनुभयो?', en: 'Jwajalapa! Where have you come from?' }
];
export const BYE: Say[] = [
  { ne: 'राम्ररी जानुहोला, फेरि भेटौंला।', en: 'Go safely. See you again.' },
  { ne: 'ल, फेरि आउनुहोला है!', en: 'Right, do come again!' }
];
export const TOPICS: Topic[] = [
  {
    id: 'life', ask: { ne: 'कस्तो चल्दैछ?', en: 'How are things going?' },
    replies: [
      { ne: 'ठीकै छ। बिहान मन्दिर, दिउँसो काम, बेलुका यहीँ गफ।', en: 'Fine. Temple in the morning, work in the day, and a chat here in the evening.' },
      { ne: 'राम्रै छ। आज घाम लागेको छ, मन रमाइलो छ।', en: 'Good. The sun is out today and I feel cheerful.' },
      { ne: 'काम धेरै छ, तर यो चोकमा आएपछि थकाइ मेटिन्छ।', en: 'There is a lot of work, but this square takes the tiredness away.' }
    ]
  },
  {
    id: 'place', ask: { ne: 'यो ठाउँको बारेमा भन्नुस् न।', en: 'Tell me about this place.' },
    replies: [
      { ne: 'पुराना चोकहरू हाम्रा पुर्खाले बनाएका हुन्। यहाँ पूजा, बजार र भेटघाट सँगै हुन्छ।', en: 'Our ancestors built these squares. Worship, market and meeting friends all happen here.' },
      { ne: 'इँटा र काठको काम हेर्नुस्। सबै हातले बनाएको हो।', en: 'Look at the brick and the wood. All of it was made by hand.' }
    ]
  },
  {
    id: 'food', ask: { ne: 'यहाँ के खान मिठो हुन्छ?', en: 'What is good to eat here?' },
    replies: [
      { ne: 'भक्तपुर आएपछि जुजु धौ नखाई नजानुस्!', en: 'Never leave Bhaktapur without eating juju dhau, the king of curds!' },
      { ne: 'तातो बारा र चिया। अरू के चाहियो र!', en: 'Hot bara and tea. What more could you want!' },
      { ne: 'मलाई त समयबजि मन पर्छ। चिउरा, आलु, अचार, सबै एउटै थालमा।', en: 'I like samay baji. Beaten rice, potato and pickle, all on one plate.' }
    ]
  },
  {
    id: 'jatra', ask: { ne: 'जात्रा कहिले हो?', en: 'When is the festival?' },
    replies: [
      { ne: 'बिस्केट जात्रा नयाँ वर्षमा हुन्छ। भैरवको ठूलो रथ तान्छन्।', en: 'Bisket Jatra is at the Nepali new year, in April. They pull the great chariot of Bhairab.' },
      { ne: 'धिमे बाजा बजेपछि कोही घरमा बस्दैन!', en: 'Once the dhime drums start, nobody stays at home!' }
    ]
  }
];
/** What people say about the square they are standing in */
export const ABOUT: Record<string, Say[]> = {
  taumadhi: [
    { ne: 'ङातापोल पाँच तले मन्दिर हो। राजा भूपतीन्द्र मल्लले बनाउन लगाएका हुन्।', en: 'Nyatapola has five roofs. King Bhupatindra Malla had it built, just over three hundred years ago.' },
    { ne: 'सिँढीका मूर्ति हेर्नुस्: पहलमान, हात्ती, सिंह... माथिको झन् बलियो!', en: 'Look at the statues on the steps: wrestlers, elephants, lions... each pair is stronger than the one below!' },
    { ne: 'छेउको मन्दिर भैरवनाथको हो। जात्रामा उहाँको रथ यहीँबाट निस्कन्छ।', en: 'The temple beside it is Bhairabnath. His chariot sets out from here at the festival.' }
  ],
  patan: [{ ne: 'पाटन मूर्ति बनाउने कालिगढको सहर हो। ठुकठुक सुन्नुभयो?', en: 'Patan is a city of statue makers. Can you hear the hammering?' }],
  boudha: [{ ne: 'स्तूपलाई दाहिने पारेर घुम्नुस्, मन शान्त हुन्छ।', en: 'Walk around the stupa with it on your right. It calms the mind.' }],
  basantapur: [{ ne: 'बसन्तपुरमा पुरानो दरबार छ। कुमारी घर पनि नजिकै छ।', en: 'The old palace is here in Basantapur. The Kumari’s house is close by too.' }]
};
