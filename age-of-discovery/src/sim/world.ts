import { BuildingDef, BuildingType, GameState, PortId, PortState } from './types';

export const SAVE_VERSION = 1;
export const MAX_TECH_LEVEL = 5;

export const TECH_DEFS: Record<number, { name: string; cost: number; desc: string }> = {
  2: { name: '卡拉維爾三角帆', cost: 420, desc: '可逆風遠航，解鎖西非航線（埃爾米納）' },
  3: { name: '星盤與遠洋補給', cost: 780, desc: '精準測緯度，可挑戰好望角與東非' },
  4: { name: '季風航圖（達伽馬）', cost: 1350, desc: '掌握印度洋季風，直達卡利卡特香料港' },
  5: { name: '遠洋蓋倫帆船', cost: 2200, desc: '大載重武裝遠航，直達麻六甲丁香群島' }
};

export const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  feitoria: {
    type: 'feitoria',
    name: '貿易商館',
    cost: 320,
    upkeep: 28,
    desc: '該港貿易毛利 +25%、中間稅 -15%，每季額外產出 55 固定抽成'
  },
  shipyard: {
    type: 'shipyard',
    name: '造船廠',
    cost: 420,
    upkeep: 40,
    desc: '艦隊上限 +1，全艦隊維護費 -12%（最多疊加至 -48%）'
  },
  school: {
    type: 'school',
    name: '導航學院',
    cost: 380,
    upkeep: 32,
    desc: '全航線海損風險 -4%，航海科技研發費 -10%'
  },
  fort: {
    type: 'fort',
    name: '武裝哨站',
    cost: 360,
    upkeep: 35,
    desc: '該港航線劫掠/海損 -60%，每季額外增加 +2 王室聲望'
  }
};

export function createInitialPorts(): Record<PortId, PortState> {
  return {
    lisbon: {
      id: 'lisbon',
      name: '里斯本',
      region: '伊比利母港',
      x: 155,
      y: 235,
      unlocked: true,
      unlockTech: 1,
      unlockFavor: 0,
      unlockCost: 0,
      goodName: '王室補給與銀幣',
      baseProfit: 0,
      middlemanTax: 0,
      baseRisk: 0,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: []
    },
    venice: {
      id: 'venice',
      name: '威尼斯 / 亞歷山大',
      region: '地中海舊航線',
      x: 315,
      y: 205,
      unlocked: true,
      unlockTech: 1,
      unlockFavor: 0,
      unlockCost: 0,
      goodName: '轉手胡椒與絲綢',
      baseProfit: 290,
      middlemanTax: 0.45,
      baseRisk: 0.06,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 205, y: 255 },
        { x: 265, y: 240 },
        { x: 315, y: 205 }
      ]
    },
    elmina: {
      id: 'elmina',
      name: '埃爾米納',
      region: '西非黃金海岸',
      x: 215,
      y: 425,
      unlocked: false,
      unlockTech: 2,
      unlockFavor: 10,
      unlockCost: 300,
      goodName: '砂金、象牙與奴工外包稅',
      baseProfit: 440,
      middlemanTax: 0.1,
      baseRisk: 0.12,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 130, y: 315 },
        { x: 165, y: 395 },
        { x: 215, y: 425 }
      ]
    },
    cape: {
      id: 'cape',
      name: '好望角補給站',
      region: '南非風暴角',
      x: 365,
      y: 590,
      unlocked: false,
      unlockTech: 3,
      unlockFavor: 15,
      unlockCost: 480,
      goodName: '遠洋補給與鯨油',
      baseProfit: 520,
      middlemanTax: 0.05,
      baseRisk: 0.22,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 130, y: 315 },
        { x: 215, y: 425 },
        { x: 295, y: 530 },
        { x: 365, y: 590 }
      ]
    },
    mombasa: {
      id: 'mombasa',
      name: '蒙巴薩',
      region: '東非斯瓦希里',
      x: 495,
      y: 455,
      unlocked: false,
      unlockTech: 3,
      unlockFavor: 20,
      unlockCost: 560,
      goodName: '象牙與東非黃金',
      baseProfit: 680,
      middlemanTax: 0.08,
      baseRisk: 0.16,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 130, y: 315 },
        { x: 215, y: 425 },
        { x: 365, y: 590 },
        { x: 465, y: 540 },
        { x: 495, y: 455 }
      ]
    },
    calicut: {
      id: 'calicut',
      name: '卡利卡特',
      region: '印度馬拉巴爾',
      x: 685,
      y: 350,
      unlocked: false,
      unlockTech: 4,
      unlockFavor: 28,
      unlockCost: 850,
      goodName: '黑胡椒與錫蘭肉桂',
      baseProfit: 1120,
      middlemanTax: 0.05,
      baseRisk: 0.18,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 130, y: 315 },
        { x: 215, y: 425 },
        { x: 365, y: 590 },
        { x: 495, y: 455 },
        { x: 590, y: 385 },
        { x: 685, y: 350 }
      ]
    },
    malacca: {
      id: 'malacca',
      name: '麻六甲',
      region: '東南亞香料群島',
      x: 845,
      y: 420,
      unlocked: false,
      unlockTech: 5,
      unlockFavor: 42,
      unlockCost: 1350,
      goodName: '丁香、肉豆蔻與樟腦',
      baseProfit: 1680,
      middlemanTax: 0.04,
      baseRisk: 0.2,
      saturation: 0,
      maxSlots: 2,
      buildings: [],
      waypoints: [
        { x: 155, y: 235 },
        { x: 130, y: 315 },
        { x: 215, y: 425 },
        { x: 365, y: 590 },
        { x: 495, y: 455 },
        { x: 685, y: 350 },
        { x: 775, y: 410 },
        { x: 845, y: 420 }
      ]
    }
  };
}

export function createInitialState(seed = 148801): GameState {
  return {
    version: SAVE_VERSION,
    seed,
    year: 1488,
    quarter: 1,
    ducats: 1200,
    favor: 10,
    techLevel: 1,
    ap: 3,
    maxAp: 3,
    ports: createInitialPorts(),
    ships: [
      {
        id: 'ship-1',
        name: '聖瑪麗亞號',
        assignedPortId: 'venice',
        progress: 0.2
      }
    ],
    lastReport: null,
    history: [],
    lastSavedAt: Date.now()
  };
}
