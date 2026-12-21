import { describe, expect, it } from 'vitest';
import { migrateState } from '../src/save/storage';
import {
  advanceQuarter,
  assignShip,
  buildAtPort,
  buyShip,
  crownAudience,
  researchTech,
  unlockPort
} from '../src/sim/engine';
import { createInitialState } from '../src/sim/world';

describe('Age of Discovery simulation core', () => {
  it('shows thin margins on Venice due to Ottoman/Venetian middleman tax', () => {
    const state = createInitialState(148801);
    const report = advanceQuarter(state);
    expect(report.middlemanPaid).toBeGreaterThan(0);
    expect(report.netProfit).toBeLessThan(120);
  });

  it('unlocks Elmina after researching Lv.2 and yields higher profit than Venice', () => {
    const state = createInitialState(148801);
    expect(researchTech(state).ok).toBe(true);
    expect(state.techLevel).toBe(2);

    const unlocked = unlockPort(state, 'elmina');
    expect(unlocked.ok).toBe(true);
    expect(assignShip(state, state.ships[0].id, 'elmina')).toBe(true);

    const report = advanceQuarter(state);
    expect(report.grossTrade).toBeGreaterThan(350);
    expect(report.netProfit).toBeGreaterThan(180);
  });

  it('applies market saturation and non-linear upkeep across multiple quarters', () => {
    const state = createInitialState(999);
    buildAtPort(state, 'lisbon', 'feitoria');
    buyShip(state);
    expect(state.ships.length).toBe(2);
    for (let i = 0; i < 8; i++) {
      const r = advanceQuarter(state);
      expect(Number.isFinite(r.netProfit)).toBe(true);
      if (i % 2 === 0) crownAudience(state);
    }
    expect(state.year).toBe(1490);
  });

  it('rejects future save versions and accepts valid v1 saves', () => {
    const state = createInitialState();
    expect(migrateState(state)).not.toBeNull();
    expect(migrateState({ ...state, version: 999 })).toBeNull();
    expect(migrateState(null)).toBeNull();
  });
});
