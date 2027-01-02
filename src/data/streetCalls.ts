/** What can be overheard in the street. All of it is recorded, see scripts/voices. */
export type Caller = 'child' | 'man' | 'woman' | 'elderMan' | 'elderWoman';
export interface Call { ne: string; en: string; by: Caller[] }
const c = (ne: string, en: string, ...by: Caller[]): Call => ({ ne, en, by });

export const CALLS = {
  play: [
    c('ए, मलाई पनि बल देऊ न!', 'Hey, give me the ball too!', 'child'), c('म जितेँ! म जितेँ!', 'I won! I won!', 'child'), c('लुकामारी खेलौँ है!', "Let's play hide and seek!", 'child'),
    c('एक, दुई, तीन, चार, पाँच! आएँ है!', 'One, two, three, four, five! Here I come!', 'child'), c('भेटाएँ! भेटाएँ!', 'Found you!', 'child'), c('आमा, चकलेट किनिदिनुस् न!', 'Mum, buy me a chocolate!', 'child'),
    c('हेर हेर, परेवा उड्यो!', 'Look, the pigeons flew up!', 'child'), c('चङ्गा चेट!', 'Kite cut!', 'child'), c('पर्ख न, म पनि आउँछु!', "Wait, I'm coming too!", 'child'), c('भोलि स्कुल छुट्टी हो!', 'No school tomorrow!', 'child'),
    c('मेरो पालो! मेरो पालो!', 'My turn! My turn!', 'child'), c('हजुरबा, कथा भन्नुस् न।', 'Grandpa, tell us a story.', 'child'), c('दाइ, मोटरसाइकल कति राम्रो!', 'Brother, what a nice motorbike!', 'child'), c('कुकुर आयो, भाग!', "A dog's coming, run!", 'child'),
    c('मलाई जुजु धौ मन पर्छ।', 'I like juju dhau.', 'child'), c('हामी न्यातपोल चढौँ है!', "Let's climb Nyatapola!", 'child'), c('गृहकार्य सकियो, अब खेल्ने!', 'Homework is done, now we play!', 'child'), c('ऊ त्यहाँ हेलिकप्टर!', 'Look, a helicopter!', 'child')
  ],
  vendor: [
    c('ताजा तरकारी! काउली, आलु, गोलभेँडा!', 'Fresh vegetables! Cauliflower, potatoes, tomatoes!', 'woman', 'elderWoman'), c('तातो तातो मकै!', 'Hot roasted corn!', 'man', 'woman'), c('चिया! तातो चिया!', 'Tea! Hot tea!', 'man', 'elderMan'),
    c('जुजु धौ खानुस्, जुजु धौ!', 'Juju dhau, come and eat!', 'woman', 'man'), c('सुन्तला, किलोको एक सय बीस!', 'Oranges, 120 a kilo!', 'man', 'woman'), c('आउनुस् दाइ, हेर्नलाई पैसा लाग्दैन!', 'Come, brother, looking is free!', 'woman', 'man'),
    c('मुकुण्डो, कठपुतली, सबै हातले बनाएको!', 'Masks, puppets, all made by hand!', 'man', 'elderMan'), c('फूल माला! पूजाको फूल!', 'Garlands! Flowers for puja!', 'woman', 'elderWoman'), c('चटपटे, पानीपुरी!', 'Chatpate, pani puri!', 'man', 'woman'), c('कति सस्तो, कति राम्रो!', 'So cheap, so good!', 'man', 'woman'), c('अलि मिलाएर दिन्छु, लानुस्।', "I'll give you a good price, take it.", 'woman', 'elderMan')
  ],
  ride: [
    c('रत्नपार्क! रत्नपार्क! सिट खाली छ!', 'Ratna Park! Seats free!', 'man'), c('सूर्यविनायक, जगाती, कोटेश्वर!', 'Suryabinayak, Jagati, Koteshwor!', 'man'), c('ल ल, जाऊँ जाऊँ!', "Right, let's go!", 'man'), c('अलि भित्र सर्नुस् न दाइ।', 'Move inside a little, brother.', 'man', 'woman'),
    c('ट्याक्सी चाहियो हजुर?', 'Need a taxi, sir?', 'man'), c('ए साइड दिनुस् न!', 'Hey, let me pass!', 'man', 'woman'), c('रोक्नुस्, रोक्नुस्! म ओर्लिन्छु।', "Stop, stop! I'm getting off.", 'woman', 'elderWoman'), c('कस्तो जाम हो यो!', 'What a traffic jam!', 'man', 'woman')
  ],
  temple: [
    c('ॐ मणि पद्मे हुँ।', 'Om mani padme hum.', 'elderMan', 'elderWoman'), c('जय भैरवनाथ!', 'Hail Bhairavnath!', 'elderMan', 'man', 'elderWoman'), c('टीका थाप्नुस्, प्रसाद लिनुस्।', 'Take tika and prasad.', 'elderMan', 'elderWoman'), c('जुत्ता यहाँ फुकाल्नुस् है।', 'Please take off your shoes here.', 'elderWoman', 'man'), c('भगवानले सबैको भलो गरून्।', 'May god do good to all.', 'elderWoman', 'elderMan')
  ],
  chat: [
    c('आज कस्तो गर्मी छ है!', "It's so hot today!", 'woman', 'elderWoman', 'man'), c('हजुरको छोरा कहिले आउँछ?', 'When does your son come home?', 'elderWoman', 'woman'), c('पेन्सन आयो कि आएन?', 'Did the pension come?', 'elderMan'), c('हा हा, कस्तो कुरा गरेको!', 'Ha ha, what a thing to say!', 'woman', 'man', 'elderMan'),
    c('एउटा फोटो खिचिदिनुस् न।', 'Could you take a photo of us?', 'woman', 'man'), c('चिया खान जाऊँ न।', "Let's go for tea.", 'man', 'woman', 'elderMan'), c('बिजुली फेरि गयो।', "The power's gone again.", 'man', 'woman'), c('भोलि बिहे छ, साडी किन्नु छ।', "There's a wedding tomorrow, I need a sari.", 'woman'),
    c('हिजोको फुटबल हेर्यौ?', 'Did you watch the football yesterday?', 'man'), c('उहिले यो चोकमा गाडी नै थिएन।', 'In the old days there were no cars in this square.', 'elderMan', 'elderWoman'), c('बाबु, बिस्तारै हिँड।', 'Child, walk slowly.', 'elderWoman', 'woman'), c('हेल्लो? सुन्यौ? म चोकमा छु।', "Hello? Can you hear me? I'm in the square.", 'man', 'woman')
  ]
} satisfies Record<string, Call[]>;
export type CallKind = keyof typeof CALLS;
