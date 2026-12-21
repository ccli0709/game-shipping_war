import { nextFloat } from './prng';
import { BuildingType, GameState, PortId, QuarterReport } from './types';
import { BUILDING_DEFS, MAX_TECH_LEVEL, TECH_DEFS } from './world';

const SHIP_NAMES = [
  '聖瑪麗亞號',
  '聖加百列號',
  '貝里奧號',
  '維多利亞號',
  '聖拉斐爾號',
  '特立尼達號',
  '黃金鹿號',
  '恩典之星號'
];

export function countBuilding(state: GameState, type: BuildingType): number {
  let count = 0;
  for (const port of Object.values(state.ports)) {
    for (const b of port.buildings) {
      if (b === type) count++;
    }
  }
  return count;
}

export function getMaxFleet(state: GameState): number {
  return 3 + countBuilding(state, 'shipyard');
}

export function getNextShipCost(state: GameState): number {
  return 450 + state.ships.length * 250;
}

export function getTechResearchCost(state: GameState): number | null {
  const next = state.techLevel + 1;
  if (next > MAX_TECH_LEVEL) return null;
  const base = TECH_DEFS[next].cost;
  const schools = countBuilding(state, 'school');
  const discount = Math.min(0.4, schools * 0.1);
  return Math.round(base * (1 - discount));
}

export function getEstimatedShipUpkeep(state: GameState): number {
  const n = state.ships.length;
  if (n === 0) return 0;
  const raw = n * 95 + Math.pow(Math.max(0, n - 1), 1.6) * 45;
  const shipyards = countBuilding(state, 'shipyard');
  const discount = Math.min(0.48, shipyards * 0.12);
  return Math.round(raw * (1 - discount));
}

export function assignShip(state: GameState, shipId: string, portId: PortId): boolean {
  const port = state.ports[portId];
  if (!port || !port.unlocked || portId === 'lisbon') return false;
  const ship = state.ships.find((s) => s.id === shipId);
  if (!ship) return false;
  ship.assignedPortId = portId;
  ship.progress = 0;
  return true;
}

export function unlockPort(state: GameState, portId: PortId): { ok: boolean; reason?: string } {
  const port = state.ports[portId];
  if (!port) return { ok: false, reason: '港口不存在' };
  if (port.unlocked) return { ok: false, reason: '港口已開通' };
  if (state.ap < 1) return { ok: false, reason: '本季總督令不足' };
  if (state.techLevel < port.unlockTech) {
    return { ok: false, reason: `需要航海術 Lv.${port.unlockTech}` };
  }
  if (state.favor < port.unlockFavor) {
    return { ok: false, reason: `需要王室聲望 ${port.unlockFavor}` };
  }
  if (state.ducats < port.unlockCost) {
    return { ok: false, reason: `資金不足（需 ${port.unlockCost}）` };
  }
  state.ap -= 1;
  state.ducats -= port.unlockCost;
  port.unlocked = true;
  state.favor += 4;
  return { ok: true };
}

export function buildAtPort(
  state: GameState,
  portId: PortId,
  type: BuildingType
): { ok: boolean; reason?: string } {
  const port = state.ports[portId];
  const def = BUILDING_DEFS[type];
  if (!port || !port.unlocked) return { ok: false, reason: '港口尚未開通' };
  if (port.buildings.length >= port.maxSlots) return { ok: false, reason: '該港建設槽位已滿' };
  if (state.ap < 1) return { ok: false, reason: '本季總督令不足' };
  if (state.ducats < def.cost) return { ok: false, reason: `資金不足（需 ${def.cost}）` };

  state.ap -= 1;
  state.ducats -= def.cost;
  port.buildings.push(type);
  return { ok: true };
}

export function buyShip(state: GameState): { ok: boolean; reason?: string } {
  if (state.ap < 1) return { ok: false, reason: '本季總督令不足' };
  if (state.ships.length >= getMaxFleet(state)) {
    return { ok: false, reason: '艦隊已達上限，請先擴建造船廠' };
  }
  const cost = getNextShipCost(state);
  if (state.ducats < cost) return { ok: false, reason: `資金不足（需 ${cost}）` };

  state.ap -= 1;
  state.ducats -= cost;
  const idx = state.ships.length;
  state.ships.push({
    id: `ship-${idx + 1}-${state.year}${state.quarter}`,
    name: SHIP_NAMES[idx % SHIP_NAMES.length],
    assignedPortId: 'venice',
    progress: (idx * 0.25) % 1
  });
  return { ok: true };
}

export function researchTech(state: GameState): { ok: boolean; reason?: string } {
  const cost = getTechResearchCost(state);
  if (cost === null) return { ok: false, reason: '已達最高航海科技' };
  if (state.ap < 1) return { ok: false, reason: '本季總督令不足' };
  if (state.ducats < cost) return { ok: false, reason: `資金不足（需 ${cost}）` };

  state.ap -= 1;
  state.ducats -= cost;
  state.techLevel += 1;
  state.favor += 3;
  return { ok: true };
}

export function crownAudience(state: GameState): { ok: boolean; reason?: string } {
  const cost = 180;
  if (state.ap < 1) return { ok: false, reason: '本季總督令不足' };
  if (state.ducats < cost) return { ok: false, reason: `資金不足（需 ${cost}）` };

  state.ap -= 1;
  state.ducats -= cost;
  state.favor += 12;
  return { ok: true };
}

export function advanceQuarter(state: GameState): QuarterReport {
  const rng = { seed: state.seed };
  const shipsPerPort: Partial<Record<PortId, number>> = {};

  for (const ship of state.ships) {
    shipsPerPort[ship.assignedPortId] = (shipsPerPort[ship.assignedPortId] ?? 0) + 1;
  }

  let grossTrade = 0;
  let middlemanPaid = 0;
  let hazardLoss = 0;
  let passiveIncome = 0;
  let buildingUpkeep = 0;
  let favorGained = 0;

  const schoolCount = countBuilding(state, 'school');
  const riskReductionGlobal = Math.min(0.14, schoolCount * 0.04);

  // Market & port settlement
  for (const port of Object.values(state.ports)) {
    // Saturation naturally recovers each quarter
    port.saturation = Math.max(0, port.saturation - 0.14);

    if (!port.unlocked) continue;

    const feitorias = port.buildings.filter((b) => b === 'feitoria').length;
    const forts = port.buildings.filter((b) => b === 'fort').length;

    passiveIncome += feitorias * 55;
    favorGained += forts * 2;

    for (const b of port.buildings) {
      buildingUpkeep += BUILDING_DEFS[b].upkeep;
    }

    const shipCount = shipsPerPort[port.id] ?? 0;
    if (shipCount > 0 && port.baseProfit > 0) {
      // Diminishing return when stacking multiple ships on one port + prior saturation
      const crowdFactor = 1 / (1 + 0.35 * (shipCount - 1));
      const satFactor = Math.max(0.45, 1 - port.saturation * 0.45);
      const feitoriaBonus = 1 + feitorias * 0.25;
      const variance = 0.92 + nextFloat(rng) * 0.16;

      const routeGross = Math.round(
        port.baseProfit * shipCount * crowdFactor * satFactor * feitoriaBonus * variance
      );
      grossTrade += routeGross;

      const taxRate = Math.max(0, port.middlemanTax - feitorias * 0.15);
      middlemanPaid += Math.round(routeGross * taxRate);

      const effectiveRisk = Math.max(
        0.01,
        (port.baseRisk - riskReductionGlobal) * (forts > 0 ? 0.4 : 1)
      );
      if (nextFloat(rng) < effectiveRisk) {
        hazardLoss += Math.round(routeGross * (0.22 + nextFloat(rng) * 0.18));
      }

      // Increase saturation for next quarter if heavily traded
      port.saturation = Math.min(1, port.saturation + shipCount * 0.12);
      if (port.id !== 'venice') {
        favorGained += 1;
      }
    }
  }

  // Periodic Age of Discovery flavor events
  let eventText: string | null = null;
  const roll = nextFloat(rng);
  if (state.year === 1488 && state.quarter === 2) {
    eventText = '巴托洛梅烏·迪亞士傳回風暴角海圖，王室期待繞道東方！';
    favorGained += 4;
  } else if (state.year > 1488 || state.quarter > 1) {
    if (roll < 0.18) {
      const tariffSurge = Math.round(grossTrade * 0.08);
      if (tariffSurge > 0 && (shipsPerPort['venice'] ?? 0) > 0) {
        middlemanPaid += tariffSurge;
        eventText = '鄂圖曼與威尼斯調漲亞歷山大港過境稅，地中海舊線利潤萎縮。';
      }
    } else if (roll > 0.85) {
      const grant = 140 + state.techLevel * 40;
      passiveIncome += grant;
      eventText = `教宗與王室頒發遠洋特許補助 +${grant} 杜卡特！`;
    }
  }

  const shipUpkeep = getEstimatedShipUpkeep(state);
  const netProfit =
    grossTrade + passiveIncome - middlemanPaid - shipUpkeep - buildingUpkeep - hazardLoss;

  state.ducats += netProfit;
  state.favor += favorGained;
  state.seed = rng.seed;

  const report: QuarterReport = {
    year: state.year,
    quarter: state.quarter,
    grossTrade,
    passiveIncome,
    middlemanPaid,
    shipUpkeep,
    buildingUpkeep,
    hazardLoss,
    netProfit,
    favorGained,
    eventText
  };

  state.lastReport = report;
  state.history.unshift(report);
  if (state.history.length > 16) state.history.pop();

  // Advance calendar
  state.quarter += 1;
  if (state.quarter > 4) {
    state.quarter = 1;
    state.year += 1;
  }
  state.ap = state.maxAp;
  state.lastSavedAt = Date.now();

  return report;
}
