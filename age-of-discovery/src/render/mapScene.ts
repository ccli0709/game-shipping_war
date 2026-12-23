import { Application, Container, FillGradient, Graphics, Text } from 'pixi.js';
import { BuildingType, GameState, PortId } from '../sim/types';
import { ShipViewLayer } from './shipView';

export type CameraViewMode = 'chart' | 'ship';
export type MapStyleMode = 'parchment' | 'oceanic';

export interface MapLayerVisibility {
  routes: boolean;
  ports: boolean;
  buildings: boolean;
  ships: boolean;
  grid: boolean;
}

interface WorkerAgent {
  g: Graphics;
  baseX: number;
  baseY: number;
  phase: number;
  speed: number;
}

interface FloatingBurst {
  text: Text;
  vy: number;
  life: number;
}

const BUILDING_COLORS: Record<BuildingType, number> = {
  feitoria: 0xf0c46d,
  shipyard: 0x38bdf8,
  school: 0xa78bfa,
  fort: 0xf87171
};

export class MapScene {
  public app: Application;
  private world = new Container();
  private bgBaseLayer = new Container();
  private bgGridLayer = new Graphics();
  private routesLayer = new Graphics();
  private portsLayer = new Container();
  private buildingsLayer = new Container();
  private workersLayer = new Container();
  private shipsLayer = new Container();
  private fxLayer = new Container();

  private shipSprites = new Map<string, Graphics>();
  private workers: WorkerAgent[] = [];
  private bursts: FloatingBurst[] = [];
  private onSelectPort: (portId: PortId) => void;
  private getState: () => GameState;
  private onShipInspectChange?: (res: { zoom: number; yawDeg: number }) => void;
  private shipView = new ShipViewLayer();
  private viewMode: CameraViewMode = 'chart';
  private mapStyle: MapStyleMode = 'parchment';
  private activeShipId: string | null = null;

  constructor(
    app: Application,
    getState: () => GameState,
    onSelectPort: (portId: PortId) => void,
    onShipInspectChange?: (res: { zoom: number; yawDeg: number }) => void
  ) {
    this.app = app;
    this.getState = getState;
    this.onSelectPort = onSelectPort;
    this.onShipInspectChange = onShipInspectChange;
  }

  public init(wrap: HTMLElement): void {
    wrap.appendChild(this.app.canvas);
    this.shipView.mount(wrap);
    this.app.stage.addChild(this.world);
    this.shipView.setVisible(false);
    this.app.stage.addChild(this.shipView.container);
    this.shipView.resize(this.app.screen.width, this.app.screen.height);
    window.addEventListener('resize', () => {
      this.shipView.resize(this.app.screen.width, this.app.screen.height);
    });

    this.world.addChild(
      this.bgBaseLayer,
      this.bgGridLayer,
      this.routesLayer,
      this.buildingsLayer,
      this.workersLayer,
      this.portsLayer,
      this.shipsLayer,
      this.fxLayer
    );
    this.drawChartBackground();

    this.fitWorldToViewport();
    this.setupPanAndZoom();
    this.syncWorld();

    this.app.ticker.add((ticker) => {
      const dt = Math.min(0.05, ticker.deltaMS / 1000);
      this.updateAnimations(dt);
      if (this.viewMode === 'ship') {
        const state = this.getState();
        const ship = state.ships.find((s) => s.id === this.activeShipId) ?? state.ships[0];
        this.shipView.update(dt, state, ship);
      }
    });
  }

  public setViewMode(mode: CameraViewMode, shipId?: string): void {
    this.viewMode = mode;
    if (shipId) this.activeShipId = shipId;
    this.world.visible = mode === 'chart';
    this.shipView.setVisible(mode === 'ship');
    if (mode === 'ship') {
      this.shipView.resize(this.app.screen.width, this.app.screen.height);
    }
  }

  public setSteer(deltaNormalized: number): void {
    this.shipView.setSteer(deltaNormalized);
  }

  public adjustShipInspect(opts: { yawDelta?: number; zoomDelta?: number; reset?: boolean }): {
    zoom: number;
    yawDeg: number;
  } {
    return this.shipView.adjustInspect(opts);
  }

  public setMapStyle(style: MapStyleMode): void {
    if (this.mapStyle === style) return;
    this.mapStyle = style;
    this.drawChartBackground();
    // Rebuild ship sprites so sail/hull colors match the active style
    for (const sprite of this.shipSprites.values()) {
      sprite.destroy();
    }
    this.shipSprites.clear();
    this.syncWorld();
  }

  public setLayerVisibility(layers: MapLayerVisibility): void {
    this.routesLayer.visible = layers.routes;
    this.portsLayer.visible = layers.ports;
    this.buildingsLayer.visible = layers.buildings;
    this.workersLayer.visible = layers.buildings;
    this.shipsLayer.visible = layers.ships;
    this.bgGridLayer.visible = layers.grid;
  }

  private fitWorldToViewport(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    // Focus initially on Europe + West Africa + Cape for portrait mobile
    const scale = Math.max(0.55, Math.min(1.05, w / 620));
    this.world.scale.set(scale);
    this.world.position.set(w * 0.5 - 300 * scale, h * 0.36 - 300 * scale);
  }

  private setupPanAndZoom(): void {
    const stage = this.app.stage;
    stage.eventMode = 'static';
    stage.hitArea = this.app.screen;

    let drag: { id: number; startX: number; startY: number; worldX: number; worldY: number } | null =
      null;
    const shipPointers = new Map<number, { x: number; y: number }>();
    let prevPinchDist: number | null = null;

    const getPinchDist = () => {
      const pts = Array.from(shipPointers.values());
      if (pts.length < 2) return null;
      return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    };

    stage.on('pointerdown', (e) => {
      if (this.viewMode === 'ship') {
        shipPointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
        if (shipPointers.size === 2) {
          prevPinchDist = getPinchDist();
        }
        return;
      }
      if (this.viewMode !== 'chart' || drag) return;
      drag = {
        id: e.pointerId,
        startX: e.global.x,
        startY: e.global.y,
        worldX: this.world.x,
        worldY: this.world.y
      };
    });

    stage.on('globalpointermove', (e) => {
      if (this.viewMode === 'ship') {
        const prev = shipPointers.get(e.pointerId);
        if (!prev) return;
        const dx = e.global.x - prev.x;
        shipPointers.set(e.pointerId, { x: e.global.x, y: e.global.y });

        if (shipPointers.size === 1) {
          const res = this.shipView.adjustInspect({ yawDelta: dx * 0.012 });
          this.onShipInspectChange?.(res);
        } else if (shipPointers.size >= 2) {
          const dist = getPinchDist();
          if (dist !== null && prevPinchDist !== null) {
            const res = this.shipView.adjustInspect({ zoomDelta: (dist - prevPinchDist) * 0.005 });
            this.onShipInspectChange?.(res);
          }
          prevPinchDist = dist;
        }
        return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.global.x - drag.startX;
      const dy = e.global.y - drag.startY;
      this.world.position.set(drag.worldX + dx, drag.worldY + dy);
    });

    const endDrag = (e: { pointerId: number }) => {
      if (drag?.id === e.pointerId) drag = null;
      if (shipPointers.has(e.pointerId)) {
        shipPointers.delete(e.pointerId);
        prevPinchDist = getPinchDist();
      }
    };
    stage.on('pointerup', endDrag).on('pointerupoutside', endDrag);
    this.app.canvas.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', () => {
      drag = null;
      shipPointers.clear();
      prevPinchDist = null;
    });

    this.app.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.viewMode === 'ship') {
          const res = this.shipView.adjustInspect({ zoomDelta: e.deltaY < 0 ? 0.14 : -0.14 });
          this.onShipInspectChange?.(res);
          return;
        }
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        const nextScale = Math.max(0.42, Math.min(1.8, this.world.scale.x * factor));
        this.world.scale.set(nextScale);
      },
      { passive: false }
    );
  }

  private drawChartBackground(): void {
    this.bgBaseLayer.removeChildren();
    this.bgGridLayer.clear();

    const isParchment = this.mapStyle === 'parchment';
    const bg = new Graphics();

    // 1. Base ocean / parchment gradient
    const baseGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: isParchment ? { x: 1, y: 1 } : { x: 0, y: 1 },
      colorStops: isParchment
        ? [
            { offset: 0, color: 0xe6d2ab },
            { offset: 0.5, color: 0xdcc08e },
            { offset: 1, color: 0xc9a56e }
          ]
        : [
            { offset: 0, color: 0x0b2239 },
            { offset: 0.48, color: 0x113858 },
            { offset: 1, color: 0x0a2540 }
          ]
    });
    bg.rect(-140, -120, 1280, 960).fill(baseGrad);

    if (isParchment) {
      const blotches = [
        { x: 120, y: 140, r: 95, a: 0.12 },
        { x: 860, y: 540, r: 120, a: 0.14 },
        { x: 520, y: 610, r: 110, a: 0.1 },
        { x: 760, y: 130, r: 85, a: 0.11 },
        { x: 310, y: 490, r: 75, a: 0.08 }
      ];
      for (const bl of blotches) {
        bg.circle(bl.x, bl.y, bl.r).fill({ color: 0x9e7540, alpha: bl.a });
      }
      bg.rect(8, 8, 984, 684).stroke({ color: 0x5c3a1e, width: 2.4, alpha: 0.72 });
      bg.rect(14, 14, 972, 672).stroke({ color: 0x8a5a2b, width: 1, alpha: 0.55 });
    }

    // 2. Portolan rhumb lines & Compass roses (in bgGridLayer so it can be toggled)
    const grid = this.bgGridLayer;
    const drawCompassRose = (cx: number, cy: number, r: number) => {
      for (let i = 0; i < 16; i++) {
        const ang = (i * Math.PI) / 8;
        const len = i % 2 === 0 ? 520 : 320;
        grid.moveTo(cx, cy).lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
        grid.stroke({
          color: isParchment ? (i % 4 === 0 ? 0x8c2d19 : 0x6b4423) : 0xd6ad60,
          width: isParchment ? (i % 4 === 0 ? 0.85 : 0.6) : 0.7,
          alpha: isParchment ? 0.22 : 0.14
        });
      }

      grid.circle(cx, cy, r).stroke({
        color: isParchment ? 0x4a2c16 : 0xd6ad60,
        width: 1.35,
        alpha: isParchment ? 0.7 : 0.48
      });
      grid.circle(cx, cy, r * 0.72).stroke({
        color: isParchment ? 0x7a4b2a : 0xd6ad60,
        width: 0.85,
        alpha: isParchment ? 0.55 : 0.35
      });
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const tip = i % 2 === 0 ? r * 0.95 : r * 0.68;
        const left = a - 0.18;
        const right = a + 0.18;
        grid.poly([
          cx,
          cy,
          cx + Math.cos(left) * (r * 0.22),
          cy + Math.sin(left) * (r * 0.22),
          cx + Math.cos(a) * tip,
          cy + Math.sin(a) * tip,
          cx + Math.cos(right) * (r * 0.22),
          cy + Math.sin(right) * (r * 0.22)
        ]).fill({
          color: isParchment ? (i % 2 === 0 ? 0x9e2a2b : 0x3b2314) : i % 2 === 0 ? 0xe6be6a : 0x8fb3cc,
          alpha: isParchment ? 0.68 : 0.42
        });
      }
    };
    drawCompassRose(82, 485, 34);
    drawCompassRose(615, 535, 28);

    for (let x = 0; x <= 1000; x += 100) {
      grid.moveTo(x, 0).lineTo(x, 700);
    }
    for (let y = 0; y <= 700; y += 100) {
      grid.moveTo(0, y).lineTo(1000, y);
    }
    grid.stroke({
      color: isParchment ? 0x7a542e : 0x3b6e94,
      width: 0.75,
      alpha: isParchment ? 0.24 : 0.28
    });

    grid
      .moveTo(0, 430)
      .lineTo(1000, 430)
      .stroke({ color: isParchment ? 0x8c2d19 : 0xd6ad60, width: 1.2, alpha: isParchment ? 0.36 : 0.3 });
    grid
      .moveTo(0, 295)
      .lineTo(1000, 295)
      .stroke({ color: isParchment ? 0x6b4423 : 0x7aa7c7, width: 0.8, alpha: 0.24 });
    grid
      .moveTo(0, 560)
      .lineTo(1000, 560)
      .stroke({ color: isParchment ? 0x6b4423 : 0x7aa7c7, width: 0.8, alpha: 0.24 });

    // 4. Detailed geographical landmasses (coords aligned to port positions)
    const landmasses: number[][] = [
      // Iberia, France, Central Europe, Italy boot, Balkans & Anatolia
      [
        118, 95, 200, 88, 285, 92, 385, 85, 455, 115, 470, 175, 435, 215, 378, 224, 360, 206, 372,
        186, 338, 192, 318, 208, 326, 228, 314, 246, 296, 232, 284, 202, 266, 206, 242, 222, 208,
        228, 172, 246, 150, 240, 146, 212, 162, 188, 188, 180, 172, 154, 142, 145
      ],
      // British Isles
      [148, 108, 168, 102, 176, 128, 152, 136],
      [130, 118, 142, 114, 144, 132, 130, 130],
      // Sicily & Crete
      [288, 244, 304, 244, 298, 256],
      [352, 244, 374, 244, 372, 252, 352, 251],
      // Africa (Morocco -> Guinea Gulf Elmina(215,425) -> Cape(365,590) -> Mombasa(495,455) -> Horn -> Red Sea)
      [
        172, 258, 212, 252, 262, 255, 304, 268, 348, 274, 392, 278, 412, 288, 428, 324, 448, 358,
        466, 384, 526, 386, 534, 408, 502, 448, 492, 476, 466, 512, 434, 558, 394, 588, 365, 594,
        346, 578, 328, 536, 306, 488, 286, 448, 258, 426, 215, 427, 174, 422, 146, 394, 142, 356,
        158, 320, 164, 284
      ],
      // Madagascar
      [458, 512, 476, 502, 478, 538, 462, 556, 450, 536],
      // Arabian Peninsula, Levant, Persia, Mesopotamia
      [
        416, 232, 456, 224, 515, 228, 572, 248, 608, 274, 582, 294, 556, 288, 540, 314, 508, 338,
        466, 346, 438, 302, 418, 264
      ],
      // Indian Subcontinent (Calicut on Malabar coast 685,350)
      [
        610, 236, 675, 225, 742, 238, 760, 274, 732, 296, 706, 336, 692, 362, 678, 344, 664, 304,
        646, 282, 622, 276
      ],
      // Sri Lanka
      [708, 358, 718, 356, 720, 374, 708, 374],
      // Mainland SE Asia & Malay Peninsula (Malacca 845,420)
      [
        762, 242, 825, 236, 888, 246, 912, 288, 898, 334, 872, 348, 856, 332, 836, 366, 854, 416,
        844, 430, 822, 396, 804, 348, 780, 314, 762, 282
      ],
      // Sumatra
      [804, 408, 824, 424, 846, 458, 832, 468, 806, 436],
      // Java
      [848, 474, 896, 476, 898, 488, 848, 486],
      // Borneo
      [878, 394, 922, 386, 932, 424, 904, 444, 876, 430],
      // Sulawesi & Spice Islands (Moluccas)
      [942, 404, 962, 408, 954, 436, 938, 430],
      [974, 412, 986, 416, 982, 432, 970, 426],
      // Philippines
      [924, 306, 944, 312, 946, 356, 926, 350]
    ];

    // Coastal hachure / shelf glow
    for (const poly of landmasses) {
      bg.poly(poly);
    }
    bg.stroke({ color: isParchment ? 0x8a6436 : 0x2c82a8, width: isParchment ? 14 : 18, alpha: 0.16 });
    for (const poly of landmasses) {
      bg.poly(poly);
    }
    bg.stroke({ color: isParchment ? 0x6b4722 : 0x4ca6c8, width: isParchment ? 5 : 7, alpha: 0.22 });

    // Landmass fill + crisp coastline
    for (const poly of landmasses) {
      bg.poly(poly)
        .fill({ color: isParchment ? 0xc2b285 : 0x455f3d, alpha: 0.96 })
        .stroke({ color: isParchment ? 0x422813 : 0xd6b36e, width: 1.5, alpha: isParchment ? 0.88 : 0.78 });
    }

    // 5. Biome overlays & mountain peaks
    const deserts: number[][] = [
      [172, 286, 398, 288, 418, 336, 356, 356, 224, 352, 162, 330],
      [444, 266, 548, 264, 536, 316, 472, 324],
      [564, 250, 646, 248, 636, 284, 578, 282]
    ];
    for (const d of deserts) {
      bg.poly(d).fill({ color: isParchment ? 0xd9b372 : 0xc4a468, alpha: isParchment ? 0.5 : 0.42 });
    }

    const mountainRanges = [
      [178, 194, 220, 194],
      [248, 166, 312, 158],
      [184, 268, 254, 268],
      [436, 386, 456, 468],
      [632, 238, 732, 246],
      [774, 264, 804, 324]
    ];
    for (const [x1, y1, x2, y2] of mountainRanges) {
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const px = x1 + ((x2 - x1) * (i + 0.5)) / steps;
        const py = y1 + ((y2 - y1) * (i + 0.5)) / steps;
        bg.moveTo(px - 6, py + 4)
          .lineTo(px, py - 5)
          .lineTo(px + 6, py + 4);
      }
    }
    bg.stroke({ color: isParchment ? 0x5c3a1e : 0x263522, width: 1.5, alpha: 0.68 });

    this.bgBaseLayer.addChild(bg);

    // 6. Ocean & Sea labels
    const seaLabels: Array<{ text: string; x: number; y: number }> = isParchment
      ? [
          { text: 'MARE ATLANTICUM', x: 94, y: 360 },
          { text: 'MARE MEDITERRANEUM', x: 266, y: 236 },
          { text: 'OCEANUS INDICUS', x: 615, y: 472 },
          { text: 'MARE SINARUM', x: 896, y: 368 }
        ]
      : [
          { text: 'ATLANTIC OCEAN', x: 94, y: 360 },
          { text: 'MEDITERRANEAN SEA', x: 266, y: 236 },
          { text: 'INDIAN OCEAN', x: 615, y: 472 },
          { text: 'SOUTH CHINA SEA', x: 896, y: 368 }
        ];
    for (const sl of seaLabels) {
      const label = new Text({
        text: sl.text,
        style: {
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: 10,
          fontStyle: 'italic',
          letterSpacing: 1.4,
          fill: isParchment ? '#5a3b20' : '#89b7d6'
        }
      });
      label.alpha = isParchment ? 0.68 : 0.48;
      label.anchor.set(0.5);
      label.position.set(sl.x, sl.y);
      this.bgBaseLayer.addChild(label);
    }
  }

  public syncWorld(): void {
    const state = this.getState();
    const isParchment = this.mapStyle === 'parchment';

    // 1. Routes (glowing track for unlocked, dashed chart line for locked)
    this.routesLayer.clear();
    for (const port of Object.values(state.ports)) {
      if (port.waypoints.length < 2) continue;
      if (port.unlocked) {
        for (let i = 0; i < port.waypoints.length - 1; i++) {
          const a = port.waypoints[i];
          const b = port.waypoints[i + 1];
          this.routesLayer.moveTo(a.x, a.y).lineTo(b.x, b.y);
        }
        this.routesLayer.stroke({ color: isParchment ? 0x9e2a2b : 0xf0c46d, width: 5, alpha: 0.16 });
        for (let i = 0; i < port.waypoints.length - 1; i++) {
          const a = port.waypoints[i];
          const b = port.waypoints[i + 1];
          this.routesLayer.moveTo(a.x, a.y).lineTo(b.x, b.y);
        }
        this.routesLayer.stroke({ color: isParchment ? 0x9e2a2b : 0xf7d788, width: 2, alpha: 0.85 });
      } else {
        for (let i = 0; i < port.waypoints.length - 1; i++) {
          const a = port.waypoints[i];
          const b = port.waypoints[i + 1];
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          const steps = Math.max(2, Math.floor(dist / 12));
          for (let s = 0; s < steps; s += 2) {
            const t0 = s / steps;
            const t1 = Math.min(1, (s + 1) / steps);
            this.routesLayer
              .moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
              .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
          }
        }
        this.routesLayer.stroke({ color: isParchment ? 0x6b4722 : 0x7ba1c2, width: 1.2, alpha: 0.48 });
      }
    }

    // 2. Ports & Buildings & Workers
    this.portsLayer.removeChildren();
    this.buildingsLayer.removeChildren();
    this.workersLayer.removeChildren();
    this.workers = [];

    for (const port of Object.values(state.ports)) {
      const node = new Container();
      node.position.set(port.x, port.y);
      node.eventMode = 'static';
      node.cursor = 'pointer';
      node.on('pointertap', () => this.onSelectPort(port.id));

      const ring = new Graphics();
      ring.circle(0, 0, port.id === 'lisbon' ? 14 : 11).fill({
        color: isParchment
          ? port.unlocked
            ? 0x9e2a2b
            : 0x7c6a56
          : port.unlocked
            ? 0xf0c46d
            : 0x475569,
        alpha: port.unlocked ? 0.92 : 0.72
      });
      ring.circle(0, 0, port.id === 'lisbon' ? 19 : 15).stroke({
        color: isParchment
          ? port.unlocked
            ? 0x422813
            : 0x5c4734
          : port.unlocked
            ? 0xfff3d1
            : 0x94a3b8,
        width: 1.6,
        alpha: 0.85
      });
      node.addChild(ring);

      const label = new Text({
        text: port.unlocked ? port.name : `🔒 ${port.name}`,
        style: {
          fontFamily: 'Georgia, "Noto Serif TC", serif',
          fontSize: 12,
          fontWeight: '700',
          fill: isParchment
            ? port.unlocked
              ? '#2b180a'
              : '#5e4b38'
            : port.unlocked
              ? '#fef3c7'
              : '#94a3b8',
          stroke: { color: isParchment ? '#f3e3c3' : '#0b1622', width: 3 }
        }
      });
      label.anchor.set(0.5, 0);
      label.position.set(0, 18);
      node.addChild(label);
      this.portsLayer.addChild(node);

      // Render port buildings + animated dockworkers
      port.buildings.forEach((bType, idx) => {
        const bx = port.x + (idx === 0 ? -24 : 24);
        const by = port.y - 22;
        const bGraphic = new Graphics();
        bGraphic
          .roundRect(bx - 7, by - 7, 14, 14, 3)
          .fill({ color: BUILDING_COLORS[bType] })
          .stroke({ color: 0x0b1622, width: 1.5 });
        this.buildingsLayer.addChild(bGraphic);

        // Spawn 2 animated sailors/dockworkers moving between building and dock
        for (let w = 0; w < 2; w++) {
          const wg = new Graphics().circle(0, 0, 2.8).fill({ color: 0xfef08a });
          this.workersLayer.addChild(wg);
          this.workers.push({
            g: wg,
            baseX: (port.x + bx) * 0.5,
            baseY: (port.y + by) * 0.5,
            phase: idx * 1.7 + w * Math.PI,
            speed: 1.8 + w * 0.5
          });
        }
      });
    }

    // 3. Ships
    const activeIds = new Set(state.ships.map((s) => s.id));
    for (const [id, sprite] of this.shipSprites.entries()) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.shipSprites.delete(id);
      }
    }

    for (const ship of state.ships) {
      if (!this.shipSprites.has(ship.id)) {
        const sg = new Graphics();
        if (isParchment) {
          sg.poly([-9, 2, 9, 2, 6, 7, -6, 7]).fill({ color: 0x4a2810 });
          sg.poly([0, -11, 8, 1, -4, 1]).fill({ color: 0xf7ebd2 }).stroke({ color: 0x9e2a2b, width: 1 });
        } else {
          sg.poly([-9, 2, 9, 2, 6, 7, -6, 7]).fill({ color: 0x8b5a2b });
          sg.poly([0, -11, 8, 1, -4, 1]).fill({ color: 0xf8fafc });
        }
        this.shipsLayer.addChild(sg);
        this.shipSprites.set(ship.id, sg);
      }
    }
  }

  public spawnQuarterBurst(netProfit: number): void {
    const lisbon = this.getState().ports.lisbon;
    const t = new Text({
      text: netProfit >= 0 ? `+${netProfit} 杜卡特` : `${netProfit} 杜卡特`,
      style: {
        fontSize: 16,
        fontWeight: '800',
        fill: netProfit >= 0 ? '#4ade80' : '#f87171',
        stroke: { color: '#09111a', width: 3 }
      }
    });
    t.anchor.set(0.5);
    t.position.set(lisbon.x, lisbon.y - 24);
    this.fxLayer.addChild(t);
    this.bursts.push({ text: t, vy: -28, life: 1.5 });
  }

  private updateAnimations(dt: number): void {
    const state = this.getState();

    // Animate ships along their assigned route waypoints
    for (const ship of state.ships) {
      const sprite = this.shipSprites.get(ship.id);
      const port = state.ports[ship.assignedPortId];
      if (!sprite || !port || port.waypoints.length < 2) continue;

      ship.progress = (ship.progress + dt * 0.14) % 1;
      // Ping-pong 0 -> 1 -> 0 (outward & return voyage)
      const pingPong = ship.progress < 0.5 ? ship.progress * 2 : (1 - ship.progress) * 2;
      const pts = port.waypoints;
      const segFloat = pingPong * (pts.length - 1);
      const idx = Math.min(pts.length - 2, Math.floor(segFloat));
      const frac = segFloat - idx;
      const a = pts[idx];
      const b = pts[idx + 1];

      sprite.position.set(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac);
      sprite.scale.x = b.x >= a.x ? 1 : -1;
    }

    // Animate dockworkers patrolling around port buildings
    for (const w of this.workers) {
      w.phase += dt * w.speed;
      w.g.position.set(w.baseX + Math.sin(w.phase) * 9, w.baseY + Math.cos(w.phase * 0.8) * 5);
    }

    // Animate floating profit/loss bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      b.text.y += b.vy * dt;
      b.text.alpha = Math.max(0, b.life / 1.5);
      if (b.life <= 0) {
        b.text.destroy();
        this.bursts.splice(i, 1);
      }
    }
  }
}
