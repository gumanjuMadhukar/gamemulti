export type AreaMode = 'silent' | 'traffic' | 'busy' | 'jatra';

export interface AreaModeConfig {
  id: AreaMode;
  label: string;
  ne: string;
  desc: string;
  people: number;
  vehicles: number;
  jatraProps: boolean;
}

export const AREA_MODES: Record<AreaMode, AreaModeConfig> = {
  silent: {
    id: 'silent',
    label: 'Silent',
    ne: 'शान्त',
    desc: 'Quiet empty heritage streets, peaceful walk',
    people: 2,
    vehicles: 0,
    jatraProps: false
  },
  traffic: {
    id: 'traffic',
    label: 'Traffic',
    ne: 'ट्राफिक',
    desc: 'Heavy rush-hour taxis, tempos & motorbikes',
    people: 6,
    vehicles: 16,
    jatraProps: false
  },
  busy: {
    id: 'busy',
    label: 'Busy',
    ne: 'भीड',
    desc: 'Lively market crowd and steady city traffic',
    people: 24,
    vehicles: 10,
    jatraProps: false
  },
  jatra: {
    id: 'jatra',
    label: 'Jatra',
    ne: 'जात्रा',
    desc: 'Festival crowd, Ratha chariot, garlands & dhime drums',
    people: 38,
    vehicles: 4,
    jatraProps: true
  }
};

export const AREA_MODE_ORDER: AreaMode[] = ['silent', 'traffic', 'busy', 'jatra'];

/** Spoken aloud through voiceChatEngine when bumped or shoved inside a crowd. */
export const NADHAKALNA_LINES = [
  'Nadhakalna!',
  'Oye, dhakla nadinu!',
  'Ae bhai, herera hida!',
  'Bistari hidnus na!',
  'Kasto dhakaleko!'
];

/** Mutable live state read inside R3F useFrame loops without triggering React re-renders. */
export const areaModeState = {
  mode: 'busy' as AreaMode,
  lastPushAt: -10,
  pushIdx: 0
};
