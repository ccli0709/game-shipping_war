import './style.css';
import { Application } from 'pixi.js';
import { MapScene } from './render/mapScene';
import { loadGame, resetSave, saveGame } from './save/storage';
import { GameState } from './sim/types';
import { DevAdminController } from './ui/devAdmin';
import { HudController } from './ui/hud';

async function bootstrap(): Promise<void> {
  let state: GameState = await loadGame();

  const wrap = document.getElementById('canvas-wrap');
  if (!wrap) throw new Error('Missing #canvas-wrap');

  const app = new Application();
  await app.init({
    background: '#0e2438',
    resizeTo: wrap,
    antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true
  });

  const getState = () => state;
  let hud: HudController;
  let devAdmin: DevAdminController;
  const mapScene = new MapScene(
    app,
    getState,
    (portId) => {
      hud.selectPort(portId);
    },
    (res) => {
      hud.updateShipInspectReadout(res);
    }
  );

  hud = new HudController(
    getState,
    async (opts) => {
      mapScene.syncWorld();
      hud.renderAll();
      devAdmin.syncModuleOverlay();
      if (opts?.quarterReportNet !== undefined) {
        mapScene.spawnQuarterBurst(opts.quarterReportNet);
      }
      await saveGame(state);
    },
    async () => {
      state = await resetSave();
      mapScene.syncWorld();
      hud.renderAll();
      devAdmin.syncModuleOverlay();
    },
    (mode, shipId) => {
      mapScene.setViewMode(mode, shipId);
      requestAnimationFrame(() => devAdmin.syncModuleOverlay());
    },
    (deltaNormalized) => {
      mapScene.setSteer(deltaNormalized);
    },
    () => {
      devAdmin?.syncModuleOverlay();
    },
    (style) => {
      mapScene.setMapStyle(style);
    },
    (layers) => {
      mapScene.setLayerVisibility(layers);
    },
    (opts) => mapScene.adjustShipInspect(opts)
  );

  mapScene.init(wrap);
  devAdmin = new DevAdminController(
    getState,
    async () => {
      mapScene.syncWorld();
      hud.renderAll();
      devAdmin.syncModuleOverlay();
      await saveGame(state);
    },
    (msg) => hud.showToast(msg)
  );
  hud.renderAll();
  devAdmin.syncModuleOverlay();

  Object.assign(window, { app, getGameState: getState });
}

bootstrap().catch((err) => {
  console.error('Failed to boot game:', err);
});
