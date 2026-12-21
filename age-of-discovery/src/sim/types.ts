export type BuildingType = 'feitoria' | 'shipyard' | 'school' | 'fort';

export type PortId =
  | 'lisbon'
  | 'venice'
  | 'elmina'
  | 'cape'
  | 'mombasa'
  | 'calicut'
  | 'malacca';

export interface BuildingDef {
  type: BuildingType;
  name: string;
  cost: number;
  upkeep: number;
  desc: string;
}

export interface PortState {
  id: PortId;
  name: string;
  region: string;
  /** World map coordinates (1000 x 700 virtual map). */
  x: number;
  y: number;
  unlocked: boolean;
  unlockTech: number;
  unlockFavor: number;
  unlockCost: number;
  goodName: string;
  /** Base gross profit per ship per quarter before tariffs/saturation. */
  baseProfit: number;
  /** Ottoman/Venetian middleman tariff rate (0..1). */
  middlemanTax: number;
  /** Base piracy/storm risk per quarter (0..1). */
  baseRisk: number;
  /** Market saturation (0 = fresh, 1 = flooded). Decays each quarter. */
  saturation: number;
  maxSlots: number;
  buildings: BuildingType[];
  waypoints: Array<{ x: number; y: number }>;
}

export interface ShipState {
  id: string;
  name: string;
  assignedPortId: PortId;
  /** Progress along route 0..1 for PixiJS animation. */
  progress: number;
}

export interface QuarterReport {
  year: number;
  quarter: number;
  grossTrade: number;
  passiveIncome: number;
  middlemanPaid: number;
  shipUpkeep: number;
  buildingUpkeep: number;
  hazardLoss: number;
  netProfit: number;
  favorGained: number;
  eventText: string | null;
}

export interface GameState {
  version: number;
  seed: number;
  year: number;
  quarter: number;
  ducats: number;
  favor: number;
  techLevel: number;
  ap: number;
  maxAp: number;
  ports: Record<PortId, PortState>;
  ships: ShipState[];
  lastReport: QuarterReport | null;
  history: QuarterReport[];
  lastSavedAt: number;
}
