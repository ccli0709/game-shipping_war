import { CameraViewMode, MapLayerVisibility, MapStyleMode } from '../render/mapScene';
import {
  advanceQuarter,
  assignShip,
  buildAtPort,
  buyShip,
  crownAudience,
  getEstimatedShipUpkeep,
  getMaxFleet,
  getNextShipCost,
  getTechResearchCost,
  researchTech,
  unlockPort
} from '../sim/engine';
import { BuildingType, GameState, PortId } from '../sim/types';
import { BUILDING_DEFS, MAX_TECH_LEVEL, TECH_DEFS } from '../sim/world';

type TabName = 'routes' | 'ports' | 'tech' | 'ledger';

export class HudController {
  private activeTab: TabName = 'routes';
  private selectedPortId: PortId | null = null;
  private toastTimer: number | null = null;
  private viewMode: CameraViewMode = 'chart';
  private mapStyle: MapStyleMode = 'parchment';
  private layers: MapLayerVisibility = {
    routes: true,
    ports: true,
    buildings: true,
    ships: true,
    grid: true
  };
  private activeShipId: string | null = null;

  constructor(
    private getState: () => GameState,
    private onMutate: (opts?: { quarterReportNet?: number }) => void,
    private onReset: () => void,
    private onViewChange: (mode: CameraViewMode, shipId?: string) => void,
    private onSteer: (deltaNormalized: number) => void,
    private onLayoutChange?: () => void,
    private onMapStyleChange?: (style: MapStyleMode) => void,
    private onLayerChange?: (layers: MapLayerVisibility) => void,
    private onShipInspect?: (opts: { yawDelta?: number; zoomDelta?: number; reset?: boolean }) => {
      zoom: number;
      yawDeg: number;
    }
  ) {
    this.bindEvents();
  }

  private bindEvents(): void {
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as TabName;
        this.activeTab = tab;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderPanel();
      });
    });

    document.getElementById('port-close')?.addEventListener('click', () => {
      this.selectedPortId = null;
      document.getElementById('port-card')?.classList.add('hidden');
      this.onLayoutChange?.();
    });

    document.getElementById('btn-next-turn')?.addEventListener('click', () => {
      const state = this.getState();
      const report = advanceQuarter(state);
      if (report.eventText) {
        this.showToast(report.eventText);
      } else {
        this.showToast(
          `${report.year} Q${report.quarter} 結算：淨利 ${report.netProfit >= 0 ? '+' : ''}${report.netProfit} 杜卡特`
        );
      }
      this.onMutate({ quarterReportNet: report.netProfit });
    });

    document.getElementById('btn-reset')?.addEventListener('click', () => {
      this.selectedPortId = null;
      document.getElementById('port-card')?.classList.add('hidden');
      this.onReset();
      this.showToast('已重開 1488 年新航程！');
    });

    document.getElementById('btn-view-toggle')?.addEventListener('click', () => {
      const next: CameraViewMode = this.viewMode === 'chart' ? 'ship' : 'chart';
      this.switchView(next);
    });

    document.getElementById('ship-camera-select')?.addEventListener('change', (e) => {
      const shipId = (e.target as HTMLSelectElement).value;
      this.switchView('ship', shipId);
    });

    // Interactive Helm Steering in Ship View
    const helm = document.getElementById('origin-helm');
    const wheel = document.getElementById('helm-wheel');
    if (helm && wheel) {
      let dragging = false;
      let startX = 0;
      helm.addEventListener('pointerdown', (e) => {
        dragging = true;
        startX = e.clientX;
        helm.setPointerCapture(e.pointerId);
      });
      helm.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const norm = Math.max(-1, Math.min(1, (e.clientX - startX) / 48));
        wheel.style.transform = `rotate(${norm * 55}deg)`;
        this.onSteer(norm);
      });
      const resetHelm = () => {
        if (!dragging) return;
        dragging = false;
        wheel.style.transform = 'rotate(0deg)';
        this.onSteer(0);
      };
      helm.addEventListener('pointerup', resetHelm);
      helm.addEventListener('pointercancel', resetHelm);
    }

    // World Chart bottom-left Style & Layer controls
    document.getElementById('btn-map-style')?.addEventListener('click', () => {
      this.mapStyle = this.mapStyle === 'parchment' ? 'oceanic' : 'parchment';
      const btn = document.getElementById('btn-map-style');
      if (btn) btn.textContent = this.mapStyle === 'parchment' ? '🎨 羊皮紙' : '🎨 深海圖';
      this.onMapStyleChange?.(this.mapStyle);
      this.showToast(this.mapStyle === 'parchment' ? '底圖已切換：中古羊皮紙' : '底圖已切換：深海實景');
    });

    document.getElementById('btn-map-layers')?.addEventListener('click', () => {
      document.getElementById('chart-layer-popover')?.classList.toggle('hidden');
      this.onLayoutChange?.();
    });

    document
      .querySelectorAll<HTMLInputElement>('#chart-layer-popover input[data-layer]')
      .forEach((chk) => {
        chk.addEventListener('change', () => {
          const key = chk.dataset.layer as keyof MapLayerVisibility;
          this.layers[key] = chk.checked;
          this.onLayerChange?.({ ...this.layers });
        });
      });

    // Ship View 360° orbit & zoom reset button in OriginWatersBadge
    document.getElementById('btn-ship-reset')?.addEventListener('click', () => {
      this.updateShipInspectReadout(this.onShipInspect?.({ reset: true }));
    });
  }

  public updateShipInspectReadout(res?: { zoom: number; yawDeg: number }): void {
    const el = document.getElementById('ship-inspect-readout');
    if (el && res) el.textContent = `${res.zoom.toFixed(1)}x · ${res.yawDeg}°`;
  }

  public switchView(mode: CameraViewMode, shipId?: string): void {
    const s = this.getState();
    this.viewMode = mode;
    if (shipId) {
      this.activeShipId = shipId;
    } else if (!this.activeShipId || !s.ships.some((sh) => sh.id === this.activeShipId)) {
      this.activeShipId = s.ships[0]?.id ?? null;
    }

    if (mode === 'ship') {
      this.selectedPortId = null;
      document.getElementById('port-card')?.classList.add('hidden');
    }

    this.onViewChange(this.viewMode, this.activeShipId ?? undefined);
    this.renderAll();
  }

  public selectPort(portId: PortId): void {
    this.selectedPortId = portId;
    this.renderPortCard();
    this.onLayoutChange?.();
  }

  public showToast(msg: string): void {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.classList.add('hidden');
    }, 3600);
  }

  public renderAll(): void {
    this.renderTopHud();
    this.renderShipViewOverlays();
    this.renderPanel();
    if (this.selectedPortId && this.viewMode === 'chart') this.renderPortCard();
  }

  private renderShipViewOverlays(): void {
    const s = this.getState();
    const isShip = this.viewMode === 'ship';
    const toggleBtn = document.getElementById('btn-view-toggle');
    const camBar = document.getElementById('ship-cam-bar');
    const camSel = document.getElementById('ship-camera-select') as HTMLSelectElement | null;
    const badge = document.getElementById('origin-waters-badge');
    const minimap = document.getElementById('origin-minimap-panel');
    const helm = document.getElementById('origin-helm');
    const chartCtrls = document.getElementById('chart-controls');
    const layerPop = document.getElementById('chart-layer-popover');
    const canvasWrap = document.getElementById('canvas-wrap');

    chartCtrls?.classList.toggle('hidden', isShip);
    if (isShip) layerPop?.classList.add('hidden');

    if (canvasWrap) {
      canvasWrap.dataset.devModule = isShip
        ? 'src/render/shipView.ts · ShipViewLayer'
        : 'src/render/mapScene.ts · MapScene (WorldChart)';
    }

    if (toggleBtn) {
      toggleBtn.textContent = isShip ? '🧭 世界海圖' : '⛵ 船隻視角';
    }
    camBar?.classList.toggle('hidden', !isShip);
    badge?.classList.toggle('hidden', !isShip);
    minimap?.classList.toggle('hidden', !isShip);
    helm?.classList.toggle('hidden', !isShip);

    if (!isShip) return;

    if (!this.activeShipId || !s.ships.some((sh) => sh.id === this.activeShipId)) {
      this.activeShipId = s.ships[0]?.id ?? null;
    }
    const activeShip = s.ships.find((sh) => sh.id === this.activeShipId) ?? s.ships[0];

    if (camSel) {
      camSel.innerHTML = s.ships
        .map((sh) => {
          const dest = s.ports[sh.assignedPortId]?.name ?? '';
          return `<option value="${sh.id}" ${
            sh.id === activeShip?.id ? 'selected' : ''
          }>${sh.name} (→ ${dest})</option>`;
        })
        .join('');
    }

    if (!activeShip) return;
    const targetPort = s.ports[activeShip.assignedPortId];
    const isRisky = (targetPort?.baseRisk ?? 0) >= 0.16;

    badge?.classList.toggle('risky', isRisky);
    const statusText = document.getElementById('waters-status-text');
    const subText = document.getElementById('waters-subtext');
    if (statusText) statusText.textContent = isRisky ? 'High-Risk Waters' : 'Safe Waters';
    if (subText) {
      subText.textContent = `${activeShip.name} → ${targetPort?.name ?? ''} · ${s.year} Q${s.quarter}`;
    }

    const seasonEl = document.getElementById('minimap-season');
    if (seasonEl) seasonEl.textContent = `Q${s.quarter} · Daytime`;

    // Approximate current ship map position along waypoints
    const pts = targetPort?.waypoints ?? [];
    let sx = s.ports.lisbon.x;
    let sy = s.ports.lisbon.y;
    if (pts.length >= 2) {
      const pingPong = activeShip.progress < 0.5 ? activeShip.progress * 2 : (1 - activeShip.progress) * 2;
      const segFloat = pingPong * (pts.length - 1);
      const idx = Math.min(pts.length - 2, Math.floor(segFloat));
      const frac = segFloat - idx;
      sx = pts[idx].x + (pts[idx + 1].x - pts[idx].x) * frac;
      sy = pts[idx].y + (pts[idx + 1].y - pts[idx].y) * frac;
    }

    const svgEl = document.getElementById('minimap-svg');
    if (svgEl) {
      const dots = Object.values(s.ports)
        .map((p) => {
          const dx = 50 + (p.x - sx) * 0.14;
          const dy = 50 + (p.y - sy) * 0.14;
          if (dx < 4 || dx > 96 || dy < 4 || dy > 96) return '';
          const color = p.unlocked ? '#f0c46d' : '#64748b';
          return `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="3.2" fill="${color}" />`;
        })
        .join('');
      svgEl.innerHTML = `
        <circle cx="50" cy="50" r="32" fill="none" stroke="rgba(186,230,253,0.22)" stroke-width="1" />
        <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(186,230,253,0.16)" stroke-width="1" />
        <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(186,230,253,0.16)" stroke-width="1" />
        ${dots}
        <polygon points="50,44 54,54 50,52 46,54" fill="#38bdf8" stroke="#ffffff" stroke-width="0.8" />
      `;
    }

    const distEl = document.getElementById('minimap-distances');
    if (distEl) {
      const nearest = Object.values(s.ports)
        .map((p) => ({
          name: p.name.split(' ')[0],
          km: Math.round(Math.hypot(p.x - sx, p.y - sy) * 14.5)
        }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);
      distEl.innerHTML = nearest
        .map(
          (n) =>
            `<div class="minimap-row"><span>⚓ ${n.name}</span><span>${n.km.toLocaleString()} km</span></div>`
        )
        .join('');
    }
  }

  private renderTopHud(): void {
    const s = this.getState();
    const ducatsEl = document.getElementById('stat-ducats');
    const netEl = document.getElementById('stat-net');
    const favorEl = document.getElementById('stat-favor');
    const techEl = document.getElementById('stat-tech');
    const dateEl = document.getElementById('stat-date');
    const apEl = document.getElementById('stat-ap');
    const shipsEl = document.getElementById('stat-ships');

    if (ducatsEl) ducatsEl.textContent = s.ducats.toLocaleString();
    if (netEl) {
      const net = s.lastReport?.netProfit ?? 0;
      netEl.textContent = `${net >= 0 ? '+' : ''}${net}`;
      netEl.className = `stat-val ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}`;
    }
    if (favorEl) favorEl.textContent = String(s.favor);
    if (techEl) techEl.textContent = `Lv.${s.techLevel}`;
    if (dateEl) dateEl.textContent = `${s.year}年 Q${s.quarter}`;
    if (apEl) apEl.textContent = `總督令: ${s.ap}/${s.maxAp}`;
    if (shipsEl) shipsEl.textContent = `艦隊: ${s.ships.length}/${getMaxFleet(s)}`;
  }

  private renderPortCard(): void {
    const card = document.getElementById('port-card');
    const nameEl = document.getElementById('port-name');
    const metaEl = document.getElementById('port-meta');
    const bodyEl = document.getElementById('port-body');
    if (!card || !nameEl || !metaEl || !bodyEl || !this.selectedPortId) return;

    const s = this.getState();
    const p = s.ports[this.selectedPortId];
    card.classList.remove('hidden');
    nameEl.textContent = p.unlocked ? p.name : `🔒 ${p.name}`;
    metaEl.textContent = `${p.region} · ${p.goodName}`;

    if (!p.unlocked) {
      bodyEl.innerHTML = `
        <p class="muted" style="margin-bottom:8px;">
          基礎毛利 ${p.baseProfit} · 中間稅 ${(p.middlemanTax * 100).toFixed(0)}% · 風險 ${(p.baseRisk * 100).toFixed(0)}%<br/>
          開通需求：航海術 Lv.${p.unlockTech}、王室聲望 ${p.unlockFavor}、資金 ${p.unlockCost}
        </p>
        <button id="btn-unlock-port" class="btn-sm" type="button">開通航線 (${p.unlockCost} 杜卡特 / 1 令)</button>
      `;
      document.getElementById('btn-unlock-port')?.addEventListener('click', () => {
        const res = unlockPort(s, p.id);
        if (!res.ok) this.showToast(res.reason ?? '無法開通');
        else this.showToast(`成功開通 ${p.name}！`);
        this.onMutate();
      });
      return;
    }

    const buildingList =
      p.buildings.length > 0
        ? p.buildings.map((b) => `<span class="badge ok">${BUILDING_DEFS[b].name}</span>`).join(' ')
        : '<span class="badge">尚無建築</span>';

    bodyEl.innerHTML = `
      <div style="margin-bottom:8px;font-size:12px;">
        <div>飽和度：${(p.saturation * 100).toFixed(0)}% · 中間稅：${(p.middlemanTax * 100).toFixed(0)}%</div>
        <div style="margin-top:4px;">設施 (${p.buildings.length}/${p.maxSlots})：${buildingList}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        ${(Object.keys(BUILDING_DEFS) as BuildingType[])
          .map((bt) => {
            const def = BUILDING_DEFS[bt];
            const disabled = p.buildings.length >= p.maxSlots || s.ap < 1 || s.ducats < def.cost;
            return `<button class="btn-sm build-port-btn" data-b="${bt}" ${disabled ? 'disabled' : ''}>
              建${def.name} (${def.cost})
            </button>`;
          })
          .join('')}
      </div>
    `;

    bodyEl.querySelectorAll<HTMLButtonElement>('.build-port-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bt = btn.dataset.b as BuildingType;
        const res = buildAtPort(s, p.id, bt);
        if (!res.ok) this.showToast(res.reason ?? '建造失敗');
        else this.showToast(`已在 ${p.name} 建造${BUILDING_DEFS[bt].name}`);
        this.onMutate();
      });
    });
  }

  private renderPanel(): void {
    const panel = document.getElementById('panel-content');
    if (!panel) return;
    const panelModuleMap: Record<TabName, string> = {
      routes: 'src/ui/hud.ts · RoutesPanel',
      ports: 'src/ui/hud.ts · PortsPanel',
      tech: 'src/ui/hud.ts · TechPanel',
      ledger: 'src/ui/hud.ts · LedgerPanel'
    };
    panel.dataset.devModule = panelModuleMap[this.activeTab];
    this.onLayoutChange?.();
    const s = this.getState();

    if (this.activeTab === 'routes') {
      const unlockedTargets = Object.values(s.ports).filter(
        (p) => p.unlocked && p.id !== 'lisbon'
      );
      const nextShipCost = getNextShipCost(s);
      const estUpkeep = getEstimatedShipUpkeep(s);

      panel.innerHTML = `
        <div class="list-card list-row">
          <div>
            <div style="font-size:13px;font-weight:700;">艦隊調度（預估維護 ${estUpkeep}/季）</div>
            <div class="muted">同港多船會觸發市場飽和；點擊地圖港口可開通新航線</div>
          </div>
          <button id="btn-buy-ship" class="btn-sm" ${
            s.ap < 1 || s.ships.length >= getMaxFleet(s) || s.ducats < nextShipCost ? 'disabled' : ''
          }>造新船 (${nextShipCost})</button>
        </div>
        ${s.ships
          .map((ship) => {
            const options = unlockedTargets
              .map(
                (p) =>
                  `<option value="${p.id}" ${
                    ship.assignedPortId === p.id ? 'selected' : ''
                  }>${p.name} (利${p.baseProfit}/稅${(p.middlemanTax * 100).toFixed(0)}%)</option>`
              )
              .join('');
            return `
              <div class="list-card list-row">
                <div>
                  <div style="font-size:13px;font-weight:700;">⛵ ${ship.name}</div>
                  <div class="muted">免費指派航線</div>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <select class="mobile-select ship-route-select" data-ship="${ship.id}">
                    ${options}
                  </select>
                  <button class="btn-sm secondary track-ship-btn" data-ship="${ship.id}" type="button">視角</button>
                </div>
              </div>
            `;
          })
          .join('')}
      `;

      document.getElementById('btn-buy-ship')?.addEventListener('click', () => {
        const res = buyShip(s);
        if (!res.ok) this.showToast(res.reason ?? '購船失敗');
        else this.showToast('新商船已下水！');
        this.onMutate();
      });

      panel.querySelectorAll<HTMLSelectElement>('.ship-route-select').forEach((sel) => {
        sel.addEventListener('change', () => {
          assignShip(s, sel.dataset.ship!, sel.value as PortId);
          this.onMutate();
        });
      });

      panel.querySelectorAll<HTMLButtonElement>('.track-ship-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.switchView('ship', btn.dataset.ship);
        });
      });
      return;
    }

    if (this.activeTab === 'ports') {
      panel.innerHTML = Object.values(s.ports)
        .map((p) => {
          const status = p.unlocked
            ? `<span class="badge ok">已開通 · 設施 ${p.buildings.length}/${p.maxSlots}</span>`
            : `<span class="badge warn">需 Lv.${p.unlockTech} · 聲望 ${p.unlockFavor} · ${p.unlockCost}金</span>`;
          return `
            <div class="list-card list-row">
              <div>
                <div style="font-size:13px;font-weight:700;">${p.name}</div>
                <div class="muted">${p.goodName}</div>
                <div style="margin-top:3px;">${status}</div>
              </div>
              <button class="btn-sm secondary inspect-port-btn" data-port="${p.id}">管理</button>
            </div>
          `;
        })
        .join('');

      panel.querySelectorAll<HTMLButtonElement>('.inspect-port-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectPort(btn.dataset.port as PortId);
        });
      });
      return;
    }

    if (this.activeTab === 'tech') {
      const nextLv = s.techLevel + 1;
      const techCost = getTechResearchCost(s);
      const nextDef = TECH_DEFS[nextLv];
      panel.innerHTML = `
        <div class="list-card list-row">
          <div>
            <div style="font-size:13px;font-weight:700;">
              ${
                nextDef
                  ? `研發 Lv.${nextLv}：${nextDef.name}`
                  : `已達最高航海科技 (Lv.${MAX_TECH_LEVEL})`
              }
            </div>
            <div class="muted">${nextDef ? nextDef.desc : '你已掌握全球遠洋貿易霸權！'}</div>
          </div>
          ${
            techCost !== null
              ? `<button id="btn-research" class="btn-sm" ${
                  s.ap < 1 || s.ducats < techCost ? 'disabled' : ''
                }>研發 (${techCost})</button>`
              : ''
          }
        </div>
        <div class="list-card list-row">
          <div>
            <div style="font-size:13px;font-weight:700;">進貢王室與教宗特許</div>
            <div class="muted">花費 180 杜卡特與 1 總督令，換取 +12 王室聲望</div>
          </div>
          <button id="btn-crown" class="btn-sm secondary" ${
            s.ap < 1 || s.ducats < 180 ? 'disabled' : ''
          }>進貢 (+12 聲望)</button>
        </div>
      `;

      document.getElementById('btn-research')?.addEventListener('click', () => {
        const res = researchTech(s);
        if (!res.ok) this.showToast(res.reason ?? '研發失敗');
        else this.showToast(`航海技術突破至 Lv.${s.techLevel}！`);
        this.onMutate();
      });

      document.getElementById('btn-crown')?.addEventListener('click', () => {
        const res = crownAudience(s);
        if (!res.ok) this.showToast(res.reason ?? '進貢失敗');
        else this.showToast('王室對你的遠洋進度大為讚賞 (+12 聲望)');
        this.onMutate();
      });
      return;
    }

    // Ledger tab
    if (s.history.length === 0) {
      panel.innerHTML =
        '<div class="list-card muted">尚未結算任何季度。點擊下方「揚帆推進一季」開始第一趟航程！</div>';
      return;
    }

    panel.innerHTML = s.history
      .map(
        (r) => `
        <div class="list-card">
          <div class="list-row">
            <strong>${r.year}年 Q${r.quarter}</strong>
            <strong style="color:${r.netProfit >= 0 ? 'var(--green)' : 'var(--red)'}">
              ${r.netProfit >= 0 ? '+' : ''}${r.netProfit} 杜卡特
            </strong>
          </div>
          <div class="muted" style="margin-top:4px;">
            貿易毛利 +${r.grossTrade} · 商館抽成 +${r.passiveIncome} · 中間稅 -${r.middlemanPaid}<br/>
            艦隊維護 -${r.shipUpkeep} · 建築維護 -${r.buildingUpkeep} · 海損 -${r.hazardLoss}
          </div>
        </div>
      `
      )
      .join('');
  }
}
