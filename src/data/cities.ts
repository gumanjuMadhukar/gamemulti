export type CityId = 'kathmandu' | 'bhaktapur' | 'patan' | 'pokhara' | 'mustang';

export interface CityConfig {
  id: CityId;
  name: string;
  ne: string;
  lat: number;
  lon: number;
  subtitle: string;
  groundTint: string;
  fogTint: string;
  hillColor: string;
  buildingPalette: string[];
  radius: number;
}

export const NEPAL_CITIES: Record<CityId, CityConfig> = {
  kathmandu: {
    id: 'kathmandu',
    name: 'Kathmandu',
    ne: 'काठमाडौं',
    lat: 27.7042,
    lon: 85.3068,
    subtitle: 'Basantapur Durbar Square',
    groundTint: '#c9c0b8',
    fogTint: '#d9b38c',
    hillColor: '#4d5c4e',
    buildingPalette: ['#ebd4c6', '#dfc0ad', '#f0e7dc', '#d5a894', '#e3d5c8'],
    radius: 240
  },
  bhaktapur: {
    id: 'bhaktapur',
    name: 'Bhaktapur',
    ne: 'भक्तपुर',
    lat: 27.671,
    lon: 85.4298,
    subtitle: 'Nyatapola & Pottery Square',
    groundTint: '#cfa992',
    fogTint: '#e0a97d',
    hillColor: '#545c44',
    buildingPalette: ['#d9a08a', '#c98872', '#e5c6b0', '#ba7b66'],
    radius: 240
  },
  patan: {
    id: 'patan',
    name: 'Patan',
    ne: 'पाटन',
    lat: 27.6727,
    lon: 85.3253,
    subtitle: 'Lalitpur Durbar Courtyard',
    groundTint: '#c2bab2',
    fogTint: '#d4bea1',
    hillColor: '#495a4c',
    buildingPalette: ['#e6c5a3', '#d9b196', '#eee4d6', '#cca086'],
    radius: 230
  },
  pokhara: {
    id: 'pokhara',
    name: 'Pokhara',
    ne: 'पोखरा',
    lat: 28.2096,
    lon: 83.9595,
    subtitle: 'Lakeside & Phewa Valley',
    groundTint: '#b9c9bc',
    fogTint: '#a6c4cf',
    hillColor: '#36584b',
    buildingPalette: ['#e8eff0', '#d1e0de', '#f2e8dc', '#b8cdd4'],
    radius: 250
  },
  mustang: {
    id: 'mustang',
    name: 'Mustang',
    ne: 'मुस्ताङ',
    lat: 28.784,
    lon: 83.723,
    subtitle: 'Jomsom High Himalayan Desert',
    groundTint: '#c7b093',
    fogTint: '#cfb799',
    hillColor: '#7a6350',
    buildingPalette: ['#d6c5ad', '#c4ae92', '#e8dcc8', '#b59d82'],
    radius: 240
  }
};

export const CITY_LIST: CityConfig[] = Object.values(NEPAL_CITIES);
