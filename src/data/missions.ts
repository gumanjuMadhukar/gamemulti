export type MissionKind = 'pickup' | 'deliver' | 'reach' | 'eliminate';

export interface MissionStage {
  label: string;
  x: number;
  z: number;
  radius: number;
  kind: MissionKind;
  color: string;
  /** Optional wanted stars triggered when entering this stage */
  triggerWanted?: number;
  /** Optional enemy count spawned at this stage for 'eliminate' */
  enemies?: number;
}

export interface ViceMission {
  id: string;
  title: string;
  code: string;
  giver: string;
  briefing: string;
  rewardNpr: number;
  rewardXp: number;
  timeLimitSec: number;
  accent: string;
  /** Starting corona marker in the city */
  startX: number;
  startZ: number;
  stages: MissionStage[];
}

export const VICE_MISSIONS: ViceMission[] = [
  {
    id: 'namaste-drop',
    title: 'Namaste Delivery',
    code: 'M01',
    giver: 'Suman (Asan Contact)',
    briefing: 'Grab the sealed brass case at Asan Bazaar and deliver it back to the Newari Home before sundown.',
    rewardNpr: 450,
    rewardXp: 150,
    timeLimitSec: 170,
    accent: '#ff2e97',
    startX: 6,
    startZ: 14,
    stages: [
      { label: 'Pick up the brass case at Asan Bazaar', x: 520, z: -368, radius: 5.5, kind: 'pickup', color: '#ff2e97' },
      { label: 'Deliver the case to Newari Home', x: 12, z: 3, radius: 5.0, kind: 'deliver', color: '#00f5d4' }
    ]
  },
  {
    id: 'chiya-express',
    title: 'Chiya Express',
    code: 'M02',
    giver: 'Didi (Tea Seller)',
    briefing: 'Hot masala chiya wait for nobody! Hit all 3 courtyard stops while it is still steaming.',
    rewardNpr: 520,
    rewardXp: 175,
    timeLimitSec: 75,
    accent: '#fb923c',
    startX: -8,
    startZ: 2,
    stages: [
      { label: 'Deliver cup #1 to Kumari Ghar', x: -24, z: 18, radius: 10.5, kind: 'deliver', color: '#fb923c' },
      { label: 'Deliver cup #2 to Kasthamandap', x: -38, z: -22, radius: 10.5, kind: 'deliver', color: '#fde047' },
      { label: 'Deliver cup #3 to Hanuman Dhoka', x: 28, z: -18, radius: 10.5, kind: 'deliver', color: '#00f5d4' }
    ]
  },
  {
    id: 'neon-circuit',
    title: 'Vice Neon Sprint',
    code: 'M03',
    giver: 'Rina (Street Tuner)',
    briefing: 'Run the high-speed Durbar neon loop against the clock. Keep the throttle pinned!',
    rewardNpr: 700,
    rewardXp: 220,
    timeLimitSec: 65,
    accent: '#00f5d4',
    startX: -14,
    startZ: 22,
    stages: [
      { label: 'Checkpoint 1 · North Plaza', x: 0, z: -26, radius: 5.5, kind: 'reach', color: '#00f5d4' },
      { label: 'Checkpoint 2 · East Alley', x: 48, z: -8, radius: 5.5, kind: 'reach', color: '#ff2e97' },
      { label: 'Checkpoint 3 · South Avenue', x: 32, z: 38, radius: 5.5, kind: 'reach', color: '#fde047' },
      { label: 'Checkpoint 4 · West Gate', x: -34, z: 26, radius: 5.5, kind: 'reach', color: '#00f5d4' },
      { label: 'Finish Line · Basantapur Square', x: 0, z: 8, radius: 6.0, kind: 'deliver', color: '#22c55e' }
    ]
  },
  {
    id: 'dharahara-heist',
    title: 'Dharahara Courier',
    code: 'M04',
    giver: 'Bikram (The Fixer)',
    briefing: 'Intercept the ledger at Dharahara Tower. Expect police patrols on the way back!',
    rewardNpr: 950,
    rewardXp: 300,
    timeLimitSec: 200,
    accent: '#a855f7',
    startX: 26,
    startZ: -12,
    stages: [
      { label: 'Reach Dharahara Tower & grab the ledger', x: 527, z: 392, radius: 6.5, kind: 'pickup', color: '#ff2e97', triggerWanted: 2 },
      { label: 'Evade police & drop ledger at Kumari Ghar', x: -24, z: 18, radius: 10.5, kind: 'deliver', color: '#00f5d4' }
    ]
  },
  {
    id: 'syndicate-raid',
    title: 'Syndicate Courtyard Raid',
    code: 'M05',
    giver: 'Inspector Thapa (Undercover)',
    briefing: 'Take down 5 syndicate guards holding the courtyard stash. Shoot [LMB] or ram them!',
    rewardNpr: 1200,
    rewardXp: 380,
    timeLimitSec: 110,
    accent: '#ef4444',
    startX: -32,
    startZ: -14,
    stages: [
      { label: 'Eliminate all 5 syndicate targets', x: 16, z: -26, radius: 18, kind: 'eliminate', color: '#ef4444', enemies: 5, triggerWanted: 2 },
      { label: 'Escape with the stash to Basantapur', x: 0, z: 8, radius: 6.0, kind: 'deliver', color: '#00f5d4' }
    ]
  },
  {
    id: 'monsoon-getaway',
    title: 'Monsoon 3-Star Getaway',
    code: 'M06',
    giver: 'The Kingpin',
    briefing: 'Maximum heat! Outrun a 3-star police chase across the city and reach the safe house.',
    rewardNpr: 1600,
    rewardXp: 500,
    timeLimitSec: 190,
    accent: '#facc15',
    startX: 18,
    startZ: 28,
    stages: [
      { label: 'Trigger extraction at Hanuman Dhoka', x: 28, z: -18, radius: 5.5, kind: 'pickup', color: '#facc15', triggerWanted: 3 },
      { label: 'Cut through Asan Bazaar under heat', x: 520, z: -368, radius: 6.5, kind: 'reach', color: '#ff2e97', triggerWanted: 3 },
      { label: 'Reach Safe House at Newari Home', x: 12, z: 3, radius: 6.0, kind: 'deliver', color: '#22c55e' }
    ]
  }
];
