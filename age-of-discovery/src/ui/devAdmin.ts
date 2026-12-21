import { GameState } from '../sim/types';
import { MAX_TECH_LEVEL } from '../sim/world';

const DEV_MODULE_PREF_KEY = 'aod_dev_show_modules';

export class DevAdminController {
  private modalEl: HTMLElement | null;
  private checkboxEl: HTMLInputElement | null;
  private summaryEl: HTMLElement | null;
  private overlayEl: HTMLElement;

  constructor(
    private getState: () => GameState,
    private onMutate: () => void,
    private onToast: (msg: string) => void
  ) {
    this.modalEl = document.getElementById('dev-admin-modal');
    this.checkboxEl = document.getElementById('chk-dev-modules') as HTMLInputElement | null;
    this.summaryEl = document.getElementById('dev-state-summary');
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'dev-module-overlay';
    document.body.appendChild(this.overlayEl);

    this.initPrefs();
    this.bindEvents();
    this.syncModuleOverlay();
    window.addEventListener('resize', () => this.syncModuleOverlay());
  }

  private initPrefs(): void {
    const saved = localStorage.getItem(DEV_MODULE_PREF_KEY) === '1';
    if (this.checkboxEl) this.checkboxEl.checked = saved;
    document.body.classList.toggle('dev-show-modules', saved);
  }

  private bindEvents(): void {
    document.getElementById('btn-dev-admin')?.addEventListener('click', () => {
      this.renderSummary();
      this.modalEl?.classList.remove('hidden');
    });

    document.getElementById('dev-close')?.addEventListener('click', () => {
      this.modalEl?.classList.add('hidden');
    });

    this.checkboxEl?.addEventListener('change', () => {
      const enabled = Boolean(this.checkboxEl?.checked);
      document.body.classList.toggle('dev-show-modules', enabled);
      localStorage.setItem(DEV_MODULE_PREF_KEY, enabled ? '1' : '0');
      this.syncModuleOverlay();
      this.onToast(enabled ? '已開啟畫面程式模組標示（點擊標籤可複製）' : '已關閉畫面程式模組標示');
    });

    document.getElementById('dev-add-1k')?.addEventListener('click', () => {
      this.getState().ducats += 1000;
      this.afterCheat('已注入 +1,000 杜卡特');
    });

    document.getElementById('dev-add-10k')?.addEventListener('click', () => {
      this.getState().ducats += 10000;
      this.afterCheat('已注入 +10,000 杜卡特');
    });

    document.getElementById('dev-add-favor')?.addEventListener('click', () => {
      this.getState().favor += 20;
      this.afterCheat('已增加 +20 王室聲望');
    });

    document.getElementById('dev-refill-ap')?.addEventListener('click', () => {
      const s = this.getState();
      s.ap = s.maxAp;
      this.afterCheat('已補滿總督令 (AP)');
    });

    document.getElementById('dev-max-tech')?.addEventListener('click', () => {
      this.getState().techLevel = MAX_TECH_LEVEL;
      this.afterCheat(`航海科技已升至 Lv.${MAX_TECH_LEVEL}`);
    });

    document.getElementById('dev-unlock-all')?.addEventListener('click', () => {
      const s = this.getState();
      for (const port of Object.values(s.ports)) {
        port.unlocked = true;
      }
      this.afterCheat('已解鎖全部歐亞非港口');
    });

    document.getElementById('dev-clear-sat')?.addEventListener('click', () => {
      const s = this.getState();
      for (const port of Object.values(s.ports)) {
        port.saturation = 0;
      }
      this.afterCheat('已清空全港口市場飽和度');
    });

    document.getElementById('dev-copy-json')?.addEventListener('click', async () => {
      const json = JSON.stringify(this.getState(), null, 2);
      try {
        await navigator.clipboard.writeText(json);
        this.onToast('已複製 GameState JSON 至剪貼簿');
      } catch {
        this.onToast('無法寫入剪貼簿，請見主控台');
        console.log('GameState JSON:', json);
      }
    });
  }

  private afterCheat(msg: string): void {
    this.renderSummary();
    this.onMutate();
    this.onToast(`[DEV] ${msg}`);
  }

  public syncModuleOverlay(): void {
    this.overlayEl.innerHTML = '';
    if (!document.body.classList.contains('dev-show-modules')) return;

    const targets = document.querySelectorAll<HTMLElement>('[data-dev-module]');
    targets.forEach((el) => {
      if (el.classList.contains('hidden')) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const label = el.dataset.devModule ?? '';
      if (!label) return;

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'dev-module-pill';
      pill.textContent = label;
      pill.title = `點擊複製：${label}`;

      if (el.id === 'canvas-wrap') {
        pill.style.top = '116px';
        pill.style.left = '50%';
        pill.style.transform = 'translateX(-50%)';
      } else if (el.id === 'bottom-dock') {
        pill.style.top = `${Math.max(4, rect.top - 18)}px`;
        pill.style.left = `${rect.left + 6}px`;
      } else if (el.id === 'panel-content') {
        pill.style.top = `${rect.top + 4}px`;
        pill.style.right = `${Math.max(6, window.innerWidth - rect.right + 6)}px`;
      } else {
        pill.style.top = `${rect.top + 2}px`;
        pill.style.left = `${rect.left + 4}px`;
      }

      pill.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(label);
          this.onToast(`已複製模組名稱：${label}`);
        } catch {
          this.onToast(`模組名稱：${label}`);
        }
      });

      this.overlayEl.appendChild(pill);
    });
  }

  public renderSummary(): void {
    if (!this.summaryEl) return;
    const s = this.getState();
    const unlockedCount = Object.values(s.ports).filter((p) => p.unlocked).length;
    this.summaryEl.textContent =
      `v${s.version} | Seed:${s.seed} | ${s.year}Q${s.quarter} | ` +
      `港口:${unlockedCount}/7 | 艦隊:${s.ships.length} | 科技:Lv.${s.techLevel}`;
  }
}
