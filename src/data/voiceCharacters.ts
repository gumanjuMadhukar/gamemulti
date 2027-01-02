export type VoiceGroup =
  | 'elder'
  | 'vendor'
  | 'youth'
  | 'jatra'
  | 'police'
  | 'squad'
  | 'businessman'
  | 'photographer'
  | 'taxi_driver'
  | 'civic_hero';

export type PhraseCategory =
  | 'greeting'
  | 'bump'
  | 'jatra'
  | 'market'
  | 'traffic'
  | 'combat'
  | 'police'
  | 'businessman'
  | 'photographer'
  | 'taxi_driver'
  | 'civic_hero'
  | 'hit_scream'
  | 'crowd_gather';

export interface VoiceCharacter {
  id: string;
  name: string;
  role: string;
  group: VoiceGroup;
  gender: 'm' | 'f';
  age: 'young' | 'adult' | 'elder';
  langPref: 'ne-NP' | 'hi-IN' | 'en-IN';
  /** Base pitch calibrated for natural human timbre (not chipmunk/robot). */
  pitch: number;
  /** Speaking pace calibrated per age & mood. */
  rate: number;
  /** Adds subtle walkie-talkie radio click/squelch cue for squad & police. */
  radio: boolean;
}

export interface SpokenPhrase {
  /** Authentic Devanagari Nepali / Nepal Bhasa script (used automatically by ne-NP / hi-IN Neural voices). */
  ne: string;
  /** Natural Romanized Nepali / English fallback (used when OS only has en-IN / en-US voices). */
  ro: string;
  /** Crisp English subtitle shown in captions/toasts. */
  en: string;
}

function makeChar(
  id: string,
  name: string,
  role: string,
  group: VoiceGroup,
  gender: 'm' | 'f',
  age: 'young' | 'adult' | 'elder',
  langPref: 'ne-NP' | 'hi-IN' | 'en-IN',
  pitch: number,
  rate: number,
  radio = false
): VoiceCharacter {
  return { id, name, role, group, gender, age, langPref, pitch, rate, radio };
}

/**
 * 60 unique voice characters across Kathmandu, Bhaktapur, Patan, Jatra festivals,
 * Vice City police, and PUBG 4v4 Tactical Squad operators.
 */
export const VOICE_CHARACTERS: VoiceCharacter[] = [
  // --- Elders & Household Hosts (12) ---
  makeChar('elder-01', 'Aama', 'Home Host', 'elder', 'f', 'elder', 'ne-NP', 0.92, 0.88),
  makeChar('elder-02', 'Baje', 'Courtyard Elder', 'elder', 'm', 'elder', 'ne-NP', 0.80, 0.85),
  makeChar('elder-03', 'Haribhakta Baje', 'Bhaktapur Elder', 'elder', 'm', 'elder', 'ne-NP', 0.78, 0.84),
  makeChar('elder-04', 'Sita Aama', 'Neighborhood Elder', 'elder', 'f', 'elder', 'ne-NP', 0.94, 0.89),
  makeChar('elder-05', 'Bishnu Kaka', 'Retired Teacher', 'elder', 'm', 'elder', 'ne-NP', 0.84, 0.91),
  makeChar('elder-06', 'Mina Phupu', 'Local Elder', 'elder', 'f', 'elder', 'ne-NP', 0.98, 0.92),
  makeChar('elder-07', 'Saraswati Aama', 'Temple Devotee', 'elder', 'f', 'elder', 'ne-NP', 0.90, 0.87),
  makeChar('elder-08', 'Gopal Dai', 'Woodcarver', 'elder', 'm', 'elder', 'ne-NP', 0.82, 0.88),
  makeChar('elder-09', 'Gita Didi', 'Courtyard Host', 'elder', 'f', 'adult', 'ne-NP', 1.02, 0.94),
  makeChar('elder-10', 'Nabin Kaka', 'Chiya Regular', 'elder', 'm', 'elder', 'ne-NP', 0.86, 0.90),
  makeChar('elder-11', 'Radha Aama', 'Flower Seller', 'elder', 'f', 'elder', 'ne-NP', 0.95, 0.90),
  makeChar('elder-12', 'Narayan Baje', 'Storyteller', 'elder', 'm', 'elder', 'ne-NP', 0.76, 0.83),

  // --- Street Market & Vendors (10) ---
  makeChar('vendor-01', 'Didi (Chiya)', 'Tea Stall Owner', 'vendor', 'f', 'adult', 'ne-NP', 1.05, 0.98),
  makeChar('vendor-02', 'Ram Dai', 'Momo Vendor', 'vendor', 'm', 'adult', 'ne-NP', 0.92, 1.00),
  makeChar('vendor-03', 'Yomari Bajyai', 'Newari Chef', 'vendor', 'f', 'elder', 'ne-NP', 0.93, 0.90),
  makeChar('vendor-04', 'Asan Sauji', 'Spice Merchant', 'vendor', 'm', 'adult', 'ne-NP', 0.88, 0.96),
  makeChar('vendor-05', 'Kanchhi Didi', 'Vegetable Stall', 'vendor', 'f', 'adult', 'ne-NP', 1.08, 1.02),
  makeChar('vendor-06', 'Pottery Master', 'Bhaktapur Artisan', 'vendor', 'm', 'adult', 'ne-NP', 0.87, 0.93),
  makeChar('vendor-07', 'Tempo Dai', 'Safa Tempo Driver', 'vendor', 'm', 'adult', 'ne-NP', 0.95, 1.04),
  makeChar('vendor-08', 'Taxi Dai', 'City Cab Driver', 'vendor', 'm', 'adult', 'ne-NP', 0.90, 1.02),
  makeChar('vendor-09', 'Thamel Guide', 'Tour Guide', 'vendor', 'm', 'young', 'en-IN', 0.96, 1.00),
  makeChar('vendor-10', 'Surya Sauji', 'Brass Shopkeeper', 'vendor', 'm', 'adult', 'hi-IN', 0.89, 0.95),

  // --- Youth, Riders & Street Crowd (14) ---
  makeChar('youth-01', 'Suman', 'Local Rider', 'youth', 'm', 'young', 'ne-NP', 0.98, 1.02),
  makeChar('youth-02', 'Rina', 'College Student', 'youth', 'f', 'young', 'ne-NP', 1.12, 1.03),
  makeChar('youth-03', 'Bibek', 'Delivery Rider', 'youth', 'm', 'young', 'ne-NP', 1.00, 1.05),
  makeChar('youth-04', 'Anisha', 'Photographer', 'youth', 'f', 'young', 'en-IN', 1.10, 1.00),
  makeChar('youth-05', 'Roshan', 'Street Artist', 'youth', 'm', 'young', 'ne-NP', 0.94, 0.99),
  makeChar('youth-06', 'Puja', 'Cafe Barista', 'youth', 'f', 'young', 'ne-NP', 1.14, 1.02),
  makeChar('youth-07', 'Kiran', 'Musician', 'youth', 'm', 'young', 'ne-NP', 0.97, 0.98),
  makeChar('youth-08', 'Priya', 'Local Walker', 'youth', 'f', 'young', 'ne-NP', 1.09, 1.01),
  makeChar('youth-09', 'Sagar', 'Bullet Enthusiast', 'youth', 'm', 'young', 'ne-NP', 0.93, 1.03),
  makeChar('youth-10', 'Dipika', 'Shop Clerk', 'youth', 'f', 'young', 'hi-IN', 1.06, 0.99),
  makeChar('youth-11', 'Prakash', 'Student', 'youth', 'm', 'young', 'ne-NP', 1.02, 1.04),
  makeChar('youth-12', 'Nisha', 'Dancer', 'youth', 'f', 'young', 'ne-NP', 1.15, 1.01),
  makeChar('youth-13', 'Aarav', 'Biker', 'youth', 'm', 'young', 'en-IN', 0.96, 1.02),
  makeChar('youth-14', 'Sabina', 'Traveler', 'youth', 'f', 'young', 'ne-NP', 1.11, 0.98),

  // --- Newari Heritage & Jatra Festival (10) ---
  makeChar('jatra-01', 'Jatra Nayak', 'Chariot Leader', 'jatra', 'm', 'adult', 'ne-NP', 0.86, 1.02),
  makeChar('jatra-02', 'Dhime Guru', 'Drum Master', 'jatra', 'm', 'elder', 'ne-NP', 0.83, 0.94),
  makeChar('jatra-03', 'Pujari Baje', 'Temple Priest', 'jatra', 'm', 'elder', 'ne-NP', 0.79, 0.86),
  makeChar('jatra-04', 'Ratha Puller', 'Festival Crowd', 'jatra', 'm', 'young', 'ne-NP', 0.97, 1.05),
  makeChar('jatra-05', 'Bhairab Guard', 'Square Volunteer', 'jatra', 'm', 'adult', 'ne-NP', 0.89, 0.98),
  makeChar('jatra-06', 'Lasakusa Host', 'Newari Greeter', 'jatra', 'f', 'adult', 'ne-NP', 1.04, 0.96),
  makeChar('jatra-07', 'Jhyali Player', 'Cymbal Player', 'jatra', 'm', 'young', 'ne-NP', 1.01, 1.03),
  makeChar('jatra-08', 'Dattatreya Elder', 'Heritage Keeper', 'jatra', 'm', 'elder', 'ne-NP', 0.81, 0.87),
  makeChar('jatra-09', 'Kumari Attendant', 'Square Host', 'jatra', 'f', 'adult', 'ne-NP', 1.03, 0.93),
  makeChar('jatra-10', 'Toran Weaver', 'Festival Artisan', 'jatra', 'f', 'adult', 'ne-NP', 1.06, 0.95),

  // --- Police & Vice City (6) ---
  makeChar('police-01', 'Inspector Thapa', 'Kathmandu PD', 'police', 'm', 'adult', 'en-IN', 0.85, 1.00, true),
  makeChar('police-02', 'Constable Gurung', 'Traffic Police', 'police', 'm', 'adult', 'ne-NP', 0.91, 0.98, true),
  makeChar('police-03', 'PCR Dispatch', 'Radio Control', 'police', 'f', 'adult', 'en-IN', 1.02, 1.03, true),
  makeChar('police-04', 'Asan Broker', 'Street Contact', 'police', 'm', 'adult', 'hi-IN', 0.86, 0.96, false),
  makeChar('police-05', 'Syndicate Boss', 'Rival Leader', 'police', 'm', 'elder', 'en-IN', 0.77, 0.91, false),
  makeChar('police-06', 'Ocean Club Host', 'Vice Lounge', 'police', 'f', 'young', 'en-IN', 1.07, 0.98, false),

  // --- Tactical Squad Operators (Alpha & Bravo — 8) ---
  makeChar('squad-01', 'Alpha-01', 'Squad Leader', 'squad', 'm', 'adult', 'en-IN', 0.88, 1.04, true),
  makeChar('squad-02', 'Alpha-02', 'Point Rifle', 'squad', 'm', 'young', 'ne-NP', 0.96, 1.05, true),
  makeChar('squad-03', 'Alpha-03', 'Combat Medic', 'squad', 'f', 'adult', 'en-IN', 1.04, 1.03, true),
  makeChar('squad-04', 'Alpha-04', 'Marksman', 'squad', 'm', 'adult', 'en-IN', 0.84, 0.98, true),
  makeChar('squad-05', 'Bravo-01', 'Enemy Point', 'squad', 'm', 'adult', 'en-IN', 0.86, 1.04, true),
  makeChar('squad-06', 'Bravo-02', 'Enemy Breacher', 'squad', 'm', 'young', 'hi-IN', 0.94, 1.06, true),
  makeChar('squad-07', 'Bravo-03', 'Enemy Recon', 'squad', 'f', 'young', 'en-IN', 1.08, 1.04, true),
  makeChar('squad-08', 'Bravo-04', 'Enemy Anchor', 'squad', 'm', 'adult', 'en-IN', 0.80, 0.99, true),

  // --- Businessmen & Entrepreneurs (14) ---
  makeChar('biz-01', 'Vikram Shrestha', 'Heritage Hotelier', 'businessman', 'm', 'adult', 'en-IN', 0.82, 0.96),
  makeChar('biz-02', 'Ramesh Agrawal', 'Wholesale Trader', 'businessman', 'm', 'elder', 'hi-IN', 0.78, 0.91),
  makeChar('biz-03', 'Sunita Maharjan', 'Textile Founder', 'businessman', 'f', 'adult', 'ne-NP', 1.02, 1.00),
  makeChar('biz-04', 'Dipendra Shakya', 'Silver Jeweler', 'businessman', 'm', 'adult', 'ne-NP', 0.86, 0.94),
  makeChar('biz-05', 'Prabin Karki', 'Tech Startup CEO', 'businessman', 'm', 'young', 'en-IN', 0.94, 1.06),
  makeChar('biz-06', 'Nirmala Joshi', 'Export Manager', 'businessman', 'f', 'adult', 'en-IN', 1.05, 0.99),
  makeChar('biz-07', 'Mahesh Tuladhar', 'Gold Merchant', 'businessman', 'm', 'elder', 'ne-NP', 0.79, 0.88),
  makeChar('biz-08', 'Sanjay Chaudhary', 'Logistics Lead', 'businessman', 'm', 'adult', 'hi-IN', 0.84, 1.02),
  makeChar('biz-09', 'Rekha Poudel', 'Boutique Owner', 'businessman', 'f', 'young', 'ne-NP', 1.11, 1.01),
  makeChar('biz-10', 'Dinesh Amatya', 'Coffee Roaster', 'businessman', 'm', 'adult', 'en-IN', 0.90, 0.97),
  makeChar('biz-11', 'Binod Basnet', 'Contractor', 'businessman', 'm', 'adult', 'ne-NP', 0.80, 0.95),
  makeChar('biz-12', 'Sarita Tamang', 'Eco-Trek Agency', 'businessman', 'f', 'adult', 'en-IN', 1.06, 1.02),
  makeChar('biz-13', 'Keshav Pradhan', 'Bank Advisor', 'businessman', 'm', 'adult', 'en-IN', 0.85, 0.94),
  makeChar('biz-14', 'Anita Bajracharya', 'Art Gallery Owner', 'businessman', 'f', 'adult', 'en-IN', 1.01, 0.95),

  // --- Photographers, Vloggers & Visual Creators (12) ---
  makeChar('photo-01', 'Sushant Rai', 'Street Photographer', 'photographer', 'm', 'young', 'en-IN', 0.96, 1.02),
  makeChar('photo-02', 'Meera Adhikari', 'Heritage Lens', 'photographer', 'f', 'young', 'ne-NP', 1.10, 1.00),
  makeChar('photo-03', 'Nitesh Lama', 'Drone Pilot', 'photographer', 'm', 'young', 'en-IN', 0.99, 1.05),
  makeChar('photo-04', 'Kriti Neupane', 'Travel Vlogger', 'photographer', 'f', 'young', 'en-IN', 1.14, 1.04),
  makeChar('photo-05', 'Aashish Dangol', 'Documentary DOP', 'photographer', 'm', 'adult', 'en-IN', 0.86, 0.96),
  makeChar('photo-06', 'Ritu Magar', 'Portrait Shooter', 'photographer', 'f', 'young', 'ne-NP', 1.08, 0.99),
  makeChar('photo-07', 'Sujan Manandhar', 'Film Photographer', 'photographer', 'm', 'adult', 'ne-NP', 0.91, 0.93),
  makeChar('photo-08', 'Bina Shahi', 'Festival Reporter', 'photographer', 'f', 'adult', 'ne-NP', 1.04, 1.02),
  makeChar('photo-09', 'Rohan Kc', 'Architecture Shooter', 'photographer', 'm', 'young', 'en-IN', 0.95, 0.98),
  makeChar('photo-10', 'Alina Limbu', 'Reels Creator', 'photographer', 'f', 'young', 'en-IN', 1.16, 1.06),
  makeChar('photo-11', 'Santosh Thakuri', 'News Photojournalist', 'photographer', 'm', 'adult', 'ne-NP', 0.88, 1.01),
  makeChar('photo-12', 'Pema Sherpa', 'Mountain Cameraman', 'photographer', 'm', 'adult', 'en-IN', 0.90, 0.95),

  // --- Taxi Drivers, Cab Pilots & Transit (12) ---
  makeChar('taxi-01', 'Krishna Dai', 'Meter Taxi Driver', 'taxi_driver', 'm', 'adult', 'ne-NP', 0.87, 1.04),
  makeChar('taxi-02', 'Bikram Guru', 'Ring Road Cab', 'taxi_driver', 'm', 'adult', 'ne-NP', 0.84, 1.07),
  makeChar('taxi-03', 'Ganesh Tamang', 'Airport Taxi', 'taxi_driver', 'm', 'elder', 'ne-NP', 0.81, 0.96),
  makeChar('taxi-04', 'Raju Yadav', 'Highway Cab', 'taxi_driver', 'm', 'adult', 'hi-IN', 0.89, 1.06),
  makeChar('taxi-05', 'Shyam Bista', 'EV Taxi Pilot', 'taxi_driver', 'm', 'young', 'ne-NP', 0.95, 1.03),
  makeChar('taxi-06', 'Hari Khadka', 'Night Shift Cab', 'taxi_driver', 'm', 'adult', 'ne-NP', 0.82, 0.98),
  makeChar('taxi-07', 'Deepak Sunar', 'Patan Stand Taxi', 'taxi_driver', 'm', 'adult', 'ne-NP', 0.90, 1.02),
  makeChar('taxi-08', 'Bhola Pandey', 'Thamel Express', 'taxi_driver', 'm', 'adult', 'hi-IN', 0.86, 1.05),
  makeChar('taxi-09', 'Kamal Rijal', 'Bhaktapur Taxi', 'taxi_driver', 'm', 'elder', 'ne-NP', 0.79, 0.94),
  makeChar('taxi-10', 'Tilak Pun', 'Ride-Share Rider', 'taxi_driver', 'm', 'young', 'ne-NP', 0.97, 1.08),
  makeChar('taxi-11', 'Nabin Raut', 'Microbus Guruji', 'taxi_driver', 'm', 'adult', 'ne-NP', 0.85, 1.09),
  makeChar('taxi-12', 'Saroj Bohara', 'City Cruiser', 'taxi_driver', 'm', 'young', 'ne-NP', 0.93, 1.04),

  // --- Iconic Voice-Tone Archetypes & Civic Leaders (14 — parody/inspired speaking tones, NOT real recordings) ---
  makeChar('hero-01', 'Mahanayak (Inspired)', 'Deep Heroic Baritone', 'civic_hero', 'm', 'adult', 'ne-NP', 0.62, 0.83),
  makeChar('hero-02', 'Bhaijan (Inspired)', 'Bold Action Bass Tone', 'civic_hero', 'm', 'adult', 'hi-IN', 0.68, 0.89),
  makeChar('hero-03', 'Netaji Oli (Inspired)', 'Witty Deliberate Elder', 'civic_hero', 'm', 'elder', 'ne-NP', 0.76, 0.82),
  makeChar('hero-04', 'Mayor Balen (Inspired)', 'Sharp Urban Rap/Engineer', 'civic_hero', 'm', 'adult', 'ne-NP', 0.94, 1.09),
  makeChar('hero-05', 'Sudan Dai (Inspired)', 'Warm Civic Activist', 'civic_hero', 'm', 'adult', 'ne-NP', 0.88, 1.00),
  makeChar('hero-06', 'Kala Maharjan', 'Ward Heritage Chair', 'civic_hero', 'f', 'adult', 'ne-NP', 0.99, 0.95),
  makeChar('hero-07', 'Dr. Arjun Panta', 'Urban Architect', 'civic_hero', 'm', 'adult', 'en-IN', 0.83, 0.93),
  makeChar('hero-08', 'Bimala Gurung', 'Community Nurse', 'civic_hero', 'f', 'adult', 'ne-NP', 1.03, 0.98),
  makeChar('hero-09', 'Rajan Acharya', 'Traffic Engineer', 'civic_hero', 'm', 'adult', 'en-IN', 0.86, 0.97),
  makeChar('hero-10', 'Chandra Lal', 'Square Caretaker', 'civic_hero', 'm', 'elder', 'ne-NP', 0.77, 0.85),
  makeChar('hero-11', 'Asmita Lama', 'Youth Volunteer', 'civic_hero', 'f', 'young', 'ne-NP', 1.09, 1.03),
  makeChar('hero-12', 'Pradip Ghimire', 'Civic Radio Host', 'civic_hero', 'm', 'adult', 'ne-NP', 0.85, 1.01),
  makeChar('hero-13', 'Laxmi Shrestha', 'Clean-City Captain', 'civic_hero', 'f', 'adult', 'ne-NP', 1.01, 0.99),
  makeChar('hero-14', 'Sher Bahadur Rai', 'Rescue Volunteer', 'civic_hero', 'm', 'adult', 'ne-NP', 0.80, 0.96)
];

/**
 * Researched everyday Nepali, Nepal Bhasa (Newari), and tactical squad phrases.
 * Devanagari (`ne`) is spoken naturally on ne-NP / hi-IN Neural voices; `ro` is used on English voices.
 */
export const NEPALI_PHRASES: Record<PhraseCategory, SpokenPhrase[]> = {
  greeting: [
    { ne: 'नमस्ते! सन्चै हुनुहुन्छ?', ro: 'Namaste! Sanchai hunuhunchha?', en: 'Hello! Are you well?' },
    { ne: 'ज्वजलपा! लसकुस!', ro: 'Jwojalapa! Lasakusa!', en: 'Newari greeting: Welcome!' },
    { ne: 'मलाई सन्चै छ, धन्यवाद!', ro: 'Malai sanchai cha, dhanyabaad!', en: 'I am fine, thank you!' },
    { ne: 'म्हं फु ला?', ro: 'Mhan phu la?', en: 'Newari: Are you doing well?' },
    { ne: 'कस्तो छ खबर?', ro: 'Kasto cha khabar?', en: 'How are things going?' },
    { ne: 'फेरी भेटौला!', ro: 'Pheri bhetaula!', en: 'See you again!' }
  ],
  bump: [
    { ne: 'नधकल्न!', ro: 'Nadhakalna!', en: "Don't push!" },
    { ne: 'ओए, धक्ला नदिनु!', ro: 'Oye, dhakla nadinu!', en: "Hey, don't shove!" },
    { ne: 'ए भाइ, हेरेर हिँड!', ro: 'Ae bhai, herera hida!', en: 'Watch where you walk!' },
    { ne: 'माफ गर्नुहोस्, बिस्तारै!', ro: 'Maaph garnuhos, bistarai!', en: 'Excuse me, take it easy!' },
    { ne: 'कस्तो भीडमा धकालेको!', ro: 'Kasto bheedma dhakaleko!', en: 'Why are you pushing in the crowd?' },
    { ne: 'बिस्तारै हिँड्नुस् न!', ro: 'Bistarai hidnus na!', en: 'Please walk gently!' }
  ],
  jatra: [
    { ne: 'ज्वजलपा! जात्राको शुभकामना!', ro: 'Jwojalapa! Happy Jatra!', en: 'Warm Jatra greetings!' },
    { ne: 'रथ तान्नुहोस्, होस्टे हैँसे!', ro: 'Ratha tannuhos, hoste hainse!', en: 'Pull the chariot together!' },
    { ne: 'सुभाय्! योमरी एकदम मिठो छ!', ro: 'Subhaay! Yomari ekdam mitho cha!', en: 'Thank you! The yomari is delicious!' },
    { ne: 'धिमे बाजा कस्तो रमाइलो!', ro: 'Dhime baja kasto ramailo!', en: 'How lively the dhime drums sound!' },
    { ne: 'तौमढी चोक भरियो!', ro: 'Taumadhi chowk bhariyo!', en: 'Taumadhi Square is packed!' }
  ],
  market: [
    { ne: 'तातो चिया लिने हो दाइ?', ro: 'Tato chiya line ho dai?', en: 'Hot masala tea, brother?' },
    { ne: 'मःम एकदम मिठो छ!', ro: 'Momo ekdam mitho cha!', en: 'Fresh momos are delicious!' },
    { ne: 'यता आउनुहोस् दिदी!', ro: 'Yeta aaunus didi!', en: 'Please come this way, sister!' },
    { ne: 'कति हो दाइ?', ro: 'Kati ho dai?', en: 'How much is it?' }
  ],
  traffic: [
    { ne: 'हर्न नबजाउ दाइ!', ro: 'Horn nabajau dai!', en: 'Ease off the horn, brother!' },
    { ne: 'बिस्तारै चलाउ, भीड छ!', ro: 'Bistarai chalau, bheed cha!', en: 'Slow down, crowded ahead!' },
    { ne: 'छेउबाट जाऊ है!', ro: 'Chheubata jau hai!', en: 'Pass safely along the side!' },
    { ne: 'आज कस्तो ट्राफिक जाम!', ro: 'Aaja kasto traffic jam!', en: 'Heavy traffic jam today!' }
  ],
  combat: [
    { ne: 'शत्रु देखियो, कभर लेऊ!', ro: 'Enemy spotted! Take cover!', en: 'Enemy spotted! Take cover!' },
    { ne: 'रिलोड गर्दैछु, कभर देऊ!', ro: 'Reloading! Cover me!', en: 'Reloading! Cover me!' },
    { ne: 'ग्रेनेड फालियो!', ro: 'Frag out! Watch the blast!', en: 'Frag out!' },
    { ne: 'अगाडि बढ, आल्फा टिम!', ro: 'Move up, Alpha team!', en: 'Move up, Alpha!' },
    { ne: 'सुपर! एउटा गयो!', ro: 'Target down! Nice shot!', en: 'Target eliminated!' },
    { ne: 'मेडकिट लगाउँदैछु!', ro: 'Healing behind cover!', en: 'Healing behind cover!' }
  ],
  police: [
    { ne: 'रोक! काठमाडौं प्रहरी!', ro: 'Freeze! Kathmandu PD!', en: 'Stop! Kathmandu Police!' },
    { ne: 'सबै युनिट, पिछा गर!', ro: 'All units, pursue suspect!', en: 'All units, in pursuit!' },
    { ne: 'हात माथि राख!', ro: 'Hands up! You are surrounded!', en: 'Surrender now!' }
  ],
  businessman: [
    { ne: 'आज बैठक छ, बाटो खाली भए हुन्थ्यो!', ro: 'Aaja meeting cha, bato khali bhaye hunthyo!', en: 'Got a client meeting, hope traffic clears!' },
    { ne: 'पाटन र भक्तपुरको पर्यटन व्यापार बढ्दैछ।', ro: 'Patan ra Bhaktapur ko paryatan byapaar badhdaicha.', en: 'Heritage tourism business is picking up!' },
    { ne: 'डिजिटल पेमेन्टले काम एकदम सजिलो बनायो।', ro: 'Digital payment le kaam ekdam sajilo banayo.', en: 'Digital payments made trading much smoother.' },
    { ne: 'यो चोकमा नयाँ क्याफे खोल्ने योजना छ।', ro: 'Yo chowk ma naya cafe kholne yojana cha.', en: 'Planning to open a boutique cafe in this square.' }
  ],
  photographer: [
    { ne: 'आहा! घामको यो सुनौलो प्रकाश कस्तो दामी छ!', ro: 'Aha! Gham ko yo sunaulo prakash kasto dami cha!', en: 'Whoa, this golden-hour light on the brick is perfect!' },
    { ne: 'परेवा उडेको फ्रेम एकदम गजब आउँछ!', ro: 'Parewa udeko frame ekdam gajab aaucha!', en: 'Wait until the pigeons take flight — great shot!' },
    { ne: 'एकछिन साइड लाग्नुस् न, मन्दिरको फोटो खिच्दैछु।', ro: 'Ekchin side lagnus na, mandir ko photo khichdaichu.', en: 'Step aside a second, framing the temple shot.' },
    { ne: 'काष्ठकलाको विवरण क्यामेरामा अद्भुत देखिन्छ।', ro: 'Kashtakala ko bibaran camera ma adbhut dekhincha.', en: 'The woodcarving detail looks stunning through this lens.' }
  ],
  taxi_driver: [
    { ne: 'मिटरमै जाने हो दाइ? एयरपोर्ट, ठमेल कता?', ro: 'Meter mai jane ho dai? Airport, Thamel kata?', en: 'Going by meter, brother? Airport or Thamel?' },
    { ne: 'रिङ रोडको जामले त सासै रोक्यो आज!', ro: 'Ring Road ko jaam le ta sasai rokyou aaja!', en: 'Ring Road traffic is bumper-to-bumper today!' },
    { ne: 'पार्किङ र लेन अनुशासन भए सबैलाई सजिलो।', ro: 'Parking ra lane anushasan bhaye sabailai sajilo.', en: 'Better lane discipline makes driving easier for everyone.' },
    { ne: 'इलेक्ट्रिक ट्याक्सीमा खर्च आधा कम भएको छ।', ro: 'Electric taxi ma kharcha aadha kam bhayeko cha.', en: 'EV taxis cut running costs almost in half.' }
  ],
  civic_hero: [
    { ne: 'हे हे, सहर सफा राख्ने जिम्मा हामी सबैको हो!', ro: 'Hey hey, sahar safa rakhne jimma hami sabaiko ho!', en: 'Keeping our city clean is everyone’s responsibility!' },
    { ne: 'अरे, काम बोलेको हुनुपर्छ, गफ होइन!', ro: 'Are, kaam boleko hunuparcha, gaff hoina!', en: 'Results should speak louder than speeches!' },
    { ne: 'एकचोटि सोच न, यो सम्पदा हाम्रो पहिचान हो।', ro: 'Ekchoti soch na, yo sampada hamro pahichan ho.', en: 'Think about it — this heritage is our identity.' },
    { ne: 'फुटपाथ खाली र नियम कडा बनाऔं!', ro: 'Footpath khali ra niyam kada banaaun!', en: 'Keep footpaths clear and follow traffic rules!' },
    { ne: 'सडकमा अनुशासन भयो भने दुर्घटना घट्छ।', ro: 'Sadak ma anushasan bhayo bhane durghatana ghat-cha.', en: 'Discipline on the road saves lives.' }
  ],
  hit_scream: [
    { ne: 'ऐया आमा! मरेँ!', ro: 'Aiyya aama! Maren!', en: 'Agh! Help, I got hit!' },
    { ne: 'ओए! गाडी रोक!', ro: 'Oye! Gaadi rok!', en: 'Hey! Stop the car!' },
    { ne: 'ऐया खुट्टा! कसले हानेको?!', ro: 'Aiyya khutta! Kasle haneko?!', en: 'Ow, my leg! Who hit me?!' },
    { ne: 'हे भगवान्! मलाई बचाउ!', ro: 'He bhagwan! Malai bachau!', en: 'Oh god, help me!' }
  ],
  crowd_gather: [
    { ne: 'ओए एम्बुलेन्स बोलाऊ! कोही लड्नुभयो!', ro: 'Oye ambulance bolau! Kohi ladnubhayo!', en: 'Call an ambulance! Someone got hit!' },
    { ne: 'कसले हानेको हो?! गाडीको नम्बर टिप!', ro: 'Kasle haneko ho?! Gaadi ko number tip!', en: 'Who hit them?! Note down the license plate!' },
    { ne: 'बिचरा! पानी ल्याऊ, बिस्तारै उठाऊ!', ro: 'Bichara! Pani lyau, bistarai uthau!', en: 'Poor person! Bring water, lift gently!' },
    { ne: 'प्रहरीलाई तुरुन्तै फोन गर!', ro: 'Prahari lai turuntai phone gara!', en: 'Call the police right away!' },
    { ne: 'भीड नगर, हावा आउन देऊ!', ro: 'Bheed nagara, hawa aauna deu!', en: 'Give them room to breathe!' }
  ]
};

/**
 * Full Authentic Nepal Bhasa (Newari) everyday phrase bank for Bhaktapur (Khwopa),
 * Patan (Yala), and Kathmandu (Yem) residents, Falcha elders, Jatra crowds & street life.
 */
export const NEWARI_PHRASES: Record<PhraseCategory, SpokenPhrase[]> = {
  greeting: [
    { ne: 'ज्वजलपा! म्हं फु ला?', ro: 'Jwojalapa! Mhan phu la?', en: 'Newari: Greetings! Are you well?' },
    { ne: 'लसकुस! ख्वप देय्‌य् बांलाः जुयावःगु दु।', ro: 'Lasakusa! Khwopa deye baanlaa juyaawagu du.', en: 'Newari: Welcome! Bhaktapur is looking beautiful.' },
    { ne: 'जिम्हं फु, सुभाय्!', ro: 'Jimhan phu, subhaay!', en: 'Newari: I am doing well, thank you!' },
    { ne: 'भिनं या, भिनं वनेमाः!', ro: 'Bhinam yaa, bhinam wanemaa!', en: 'Newari: Take care and have a safe trip!' },
    { ne: 'गन वनाच्वंगु दु?', ro: 'Gana wanaachwangu du?', en: 'Newari: Where are you headed?' }
  ],
  bump: [
    { ne: 'घ्वाल् न्ह्याइमते! बांलाक न्यासि वनेमाः!', ro: 'Ghwal nhyaaimate! Baanlaaka nyaasi wanemaa!', en: "Newari: Don't push! Please walk carefully!" },
    { ne: 'ओय्! छँ स्वयाः न्यासि वनेमखु ला?', ro: 'Oye! Chan swayaa nyaasi wanemakhu la?', en: 'Newari: Hey, watch where you are walking!' },
    { ne: 'तसकं भीड दु, बुलुहुँ वँ!', ro: 'Tasakam bheed du, buluhun wan!', en: 'Newari: It is crowded here, go gently!' },
    { ne: 'क्षमा यानादिसँ, बुलुहुँ!', ro: 'Kshama yanaadisan, buluhun!', en: 'Newari: Excuse me, easy does it!' }
  ],
  jatra: [
    { ne: 'बिस्कः जात्रा तसकं भिं जुइमा!', ro: 'Biska Jatra tasakam bhim juima!', en: 'Newari: Happy and blessed Biska Jatra!' },
    { ne: 'धिमे बाजा तसकं बांलाः तायेदु!', ro: 'Dhime baja tasakam baanlaa taayedu!', en: 'Newari: The dhime drums sound wonderful!' },
    { ne: 'होस्टे हैँसे! रथ सालादिसँ!', ro: 'Hoste hainse! Ratha saalaadisan!', en: 'Newari: Pull the chariot together!' },
    { ne: 'थौं तौमढी चोक जांजा जुयाच्वंगु दु!', ro: 'Thaun Taumadhi chowk jaanjaa juyaachwangu du!', en: 'Newari: Taumadhi Square is overflowing today!' },
    { ne: 'सुभाय्! यःमरि तसकं साः!', ro: 'Subhaay! Yomari tasakam saa!', en: 'Newari: Thank you! The yomari tastes amazing!' }
  ],
  market: [
    { ne: 'क्वाःगु च्या कायेगु ला पासा?', ro: 'Kwaagu chya kaayegu la paasa?', en: 'Newari: Would you like hot tea, friend?' },
    { ne: 'मःम तसकं साःगु दयेकातःगु दु!', ro: 'Momo tasakam saagu dayekaataagu du!', en: 'Newari: Fresh delicious momos are ready!' },
    { ne: 'थन वयादिसँ, बांलाःगु सामान दु!', ro: 'Thana wayaadisan, baanlaagu saamaan du!', en: 'Newari: Come over here, quality goods!' },
    { ne: 'गुलि ध्यबा जुइ पासा?', ro: 'Guli dhyaba jui paasa?', en: 'Newari: How much does it cost, friend?' }
  ],
  traffic: [
    { ne: 'हर्न तसकं मन्यानादिसँ पासा!', ro: 'Horn tasakam manyaanaadisan paasa!', en: 'Newari: Please ease off the horn, friend!' },
    { ne: 'बुलुहुँ चले या, भीड अप्वः दु!', ro: 'Buluhun chale yaa, bheed apwa du!', en: 'Newari: Drive slowly, heavy crowd ahead!' },
    { ne: 'छुं पाखें वनादिसँ!', ro: 'Chhun paakhen wanaadisan!', en: 'Newari: Please pass along the side!' }
  ],
  businessman: [
    { ne: 'थौं व्यापार तसकं बांलाः जुयाच्वंगु दु।', ro: 'Thaun byapaar tasakam baanlaa juyaachwangu du.', en: 'Newari: Business is going very well today.' },
    { ne: 'ख्वप व यलय् पाहाँत अप्वयावःगु दु।', ro: 'Khwopa wa Yalay paahaanta apwayaawagu du.', en: 'Newari: More visitors are coming to Bhaktapur and Patan.' },
    { ne: 'सफा लँ जुयाः व्यापार याये अपुइ।', ro: 'Safa lan juyaa byapaar yaaye apui.', en: 'Newari: Clean heritage streets make business easier.' }
  ],
  photographer: [
    { ne: 'आहा! देगःया किपा तसकं बांलाः वःगु दु!', ro: 'Aha! Degahya kipa tasakam baanlaa wagu du!', en: 'Newari: Oh, the temple shot looks stunning!' },
    { ne: 'बखुं ब्वःगु किपा कायेत पियाच्वना।', ro: 'Bakhun bwagu kipa kaayeta piyaachwana.', en: 'Newari: Waiting to photograph the pigeons in flight.' },
    { ne: 'थ्व सुथया जः तसकं बांलाः!', ro: 'Thwa suthaya jah tasakam baanlaa!', en: 'Newari: This morning light is gorgeous!' }
  ],
  taxi_driver: [
    { ne: 'मिटरय् वनेगु ला पासा? गन वनेगु?', ro: 'Mitaray wanegu la paasa? Gana wanegu?', en: 'Newari: Taking the meter, friend? Where to?' },
    { ne: 'थौं रिङ रोडय् तसकं जाम दु।', ro: 'Thaun Ring Road-ay tasakam jaam du.', en: 'Newari: Heavy traffic jam on Ring Road today.' },
    { ne: 'नियम म्हिगः स्वयां बांलाः जुयावःगु दु।', ro: 'Niyam mhigah swayaan baanlaa juyaawagu du.', en: 'Newari: Road discipline is getting better.' }
  ],
  civic_hero: [
    { ne: 'झीगु देय् सफा तयेगु झी फुक्कसिगु ज्या खः!', ro: 'Jhigu dey safa tayegu jhi phukkasigu jya kha!', en: 'Newari: Keeping our city clean is everyone’s duty!' },
    { ne: 'झीगु सम्पदा झीगु म्हसीका खः।', ro: 'Jhigu sampada jhigu mhasikaa kha.', en: 'Newari: Our heritage is our true identity.' },
    { ne: 'लँ व फल्चा सुरक्षित जुइमा!', ro: 'Lan wa Falcha surakshit juima!', en: 'Newari: May our streets and Falchas stay safe!' }
  ],
  combat: [
    { ne: 'शत्रु खनेदत! कभर का!', ro: 'Enemy spotted! Take cover!', en: 'Enemy spotted! Take cover!' },
    { ne: 'रिलोड यानाच्वना, ग्वाहालि या!', ro: 'Reloading! Cover me!', en: 'Reloading! Cover me!' }
  ],
  police: [
    { ne: 'दिका! थ्व प्रहरी आदेश खः!', ro: 'Stop! Police order!', en: 'Stop! Police order!' },
    { ne: 'फुक्क युनिट, पिछा या!', ro: 'All units, pursue!', en: 'All units, pursue!' }
  ],
  hit_scream: [
    { ne: 'ऐया माँ! ग्वाहालि या!', ro: 'Aiyya maan! Gwaahaali yaa!', en: 'Newari: Agh mother! Help me!' },
    { ne: 'ओय्! गाडी दिका!', ro: 'Oye! Gaadi dikaa!', en: 'Newari: Hey! Stop the car!' },
    { ne: 'ऐया तुति! सुनां थःगु?!', ro: 'Aiyya tuti! Sunaan thagu?!', en: 'Newari: Ow my leg! Who hit me?!' }
  ],
  crowd_gather: [
    { ne: 'ओय्! छगू एम्बुलेन्स सःतादिसँ!', ro: 'Oye! Chhagu ambulance sahtaadisan!', en: 'Newari: Hey! Call an ambulance!' },
    { ne: 'छु जुल रे? याकनं ग्वाहालि या!', ro: 'Chhu jula re? Yaakanan gwaahaali yaa!', en: 'Newari: What happened? Help quickly!' },
    { ne: 'लः हयादिसँ, बुलुहुँ ल्ह्वँ!', ro: 'Lah hayaadisan, buluhun lhwan!', en: 'Newari: Bring water, lift gently!' },
    { ne: 'गाडीया नम्बर च्वयादिसँ!', ro: 'Gaadiya number chwayaadisan!', en: 'Newari: Note down the car number!' }
  ]
};
