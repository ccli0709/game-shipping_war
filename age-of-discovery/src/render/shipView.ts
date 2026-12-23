import { Container, FillGradient, Graphics, Text } from 'pixi.js';
import { GameState, ShipState } from '../sim/types';
import { Ship3DViewer } from './ship3d';

interface CloudItem {
  g: Graphics;
  x: number;
  y: number;
  speed: number;
  scale: number;
}

interface WaveStreak {
  g: Graphics;
  x: number;
  y: number;
  speed: number;
  len: number;
}

export class ShipViewLayer {
  public container = new Container();
  private skyG = new Graphics();
  private sunRaysG = new Graphics();
  private cloudsLayer = new Container();
  private cloudReflectionsLayer = new Container();
  private coastG = new Graphics();
  private seaG = new Graphics();
  private wavesLayer = new Container();
  private wakeG = new Graphics();
  private shipReflection = new Container();
  private shipReflectionG = new Graphics();
  private shipBody = new Container();
  private shipBodyG = new Graphics();
  private deckCrew: Array<{ g: Graphics; baseZ: number; phase: number }> = [];
  private nameTag: Text;

  private clouds: CloudItem[] = [];
  private waves: WaveStreak[] = [];
  private time = 0;
  private steerOffset = 0;
  private width = 390;
  private height = 844;

  // Orbit inspect state
  private targetYaw = 0.28; // slight 3/4 view by default
  private currentYaw = 0.28;
  private targetZoom = 1.0;
  private currentZoom = 1.0;
  private ship3d = new Ship3DViewer();
  private use3D = true;

  constructor() {
    this.nameTag = new Text({
      text: '聖瑪麗亞號',
      style: {
        fontSize: 12,
        fontWeight: '700',
        fill: '#ffffff',
        stroke: { color: '#0a2540', width: 3 }
      }
    });
    this.nameTag.anchor.set(0.5);

    this.shipBody.addChild(this.shipBodyG);
    for (let i = 0; i < 3; i++) {
      const sg = new Graphics().circle(0, 0, 2.6).fill({ color: 0xfef08a });
      this.shipBody.addChild(sg);
      this.deckCrew.push({ g: sg, baseZ: -14 + i * 14, phase: i * 2.1 });
    }

    this.shipReflection.addChild(this.shipReflectionG);
    this.shipReflection.alpha = 0.32;

    this.container.addChild(
      this.skyG,
      this.sunRaysG,
      this.cloudsLayer,
      this.coastG,
      this.seaG,
      this.cloudReflectionsLayer,
      this.wavesLayer,
      this.shipReflection,
      this.wakeG,
      this.shipBody,
      this.nameTag
    );

    this.buildClouds();
    this.buildWaves();
    if (this.use3D) {
      this.shipBody.visible = false;
      this.shipReflection.visible = false;
    } else {
      this.redrawProjectedShip(this.currentYaw);
    }
  }

  public mount(wrap: HTMLElement): void {
    this.ship3d.mount(wrap);
    void this.ship3d.loadModel(`${import.meta.env.BASE_URL}models/ship.glb`);
  }

  public setVisible(visible: boolean): void {
    this.container.visible = visible;
    this.ship3d.setVisible(visible && this.use3D);
  }

  public async loadShipModel(url: string): Promise<boolean> {
    return this.ship3d.loadModel(url);
  }

  public setSteer(deltaNormalized: number): void {
    this.steerOffset = Math.max(-1, Math.min(1, deltaNormalized));
  }

  public adjustInspect(opts: { yawDelta?: number; zoomDelta?: number; reset?: boolean }): {
    zoom: number;
    yawDeg: number;
  } {
    if (opts.reset) {
      this.targetYaw = 0.28;
      this.targetZoom = 1.0;
    } else {
      if (opts.yawDelta !== undefined) {
        this.targetYaw += opts.yawDelta;
      }
      if (opts.zoomDelta !== undefined) {
        this.targetZoom = Math.max(0.65, Math.min(2.2, this.targetZoom + opts.zoomDelta));
      }
    }
    const deg = Math.round(((this.targetYaw * 180) / Math.PI) % 360);
    return { zoom: Number(this.targetZoom.toFixed(2)), yawDeg: deg < 0 ? deg + 360 : deg };
  }

  public resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.ship3d.resize(width, height);
    const horizonY = height * 0.44;

    const skyGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x1664bd },
        { offset: 0.55, color: 0x4ca9ea },
        { offset: 1, color: 0xb7e7ff }
      ]
    });
    this.skyG.clear().rect(0, 0, width, horizonY + 2).fill(skyGrad);

    this.sunRaysG.clear();
    const sunX = width * 0.52;
    this.sunRaysG
      .poly([sunX - 24, 0, sunX + 24, 0, sunX + 140, horizonY, sunX - 140, horizonY])
      .fill({ color: 0xffffff, alpha: 0.11 });
    this.sunRaysG
      .poly([sunX - 10, 0, sunX + 10, 0, sunX + 65, horizonY, sunX - 65, horizonY])
      .fill({ color: 0xfff8dc, alpha: 0.14 });

    const seaGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x1979a9 },
        { offset: 0.35, color: 0x0f5685 },
        { offset: 1, color: 0x072b4a }
      ]
    });
    this.seaG.clear().rect(0, horizonY, width, height - horizonY).fill(seaGrad);

    this.coastG.clear();
    const cw = width * 1.6;
    const startX = -width * 0.3;
    this.coastG
      .poly([
        startX,
        horizonY,
        startX + cw * 0.12,
        horizonY - 14,
        startX + cw * 0.22,
        horizonY - 8,
        startX + cw * 0.34,
        horizonY - 20,
        startX + cw * 0.48,
        horizonY - 6,
        startX + cw * 0.62,
        horizonY - 12,
        startX + cw * 0.78,
        horizonY - 4,
        startX + cw,
        horizonY
      ])
      .fill({ color: 0x6286a6, alpha: 0.52 });

    const shipX = width * 0.5;
    const shipY = horizonY + Math.min(115, height * 0.16);
    this.shipBody.position.set(shipX, shipY);
    this.shipReflection.position.set(shipX, shipY + 26);
    this.nameTag.position.set(shipX, shipY - 126);
  }

  private buildClouds(): void {
    const specs = [
      { x: 0.22, y: 0.14, s: 1.05, spd: 6 },
      { x: 0.72, y: 0.19, s: 0.78, spd: 4.5 },
      { x: 0.48, y: 0.28, s: 0.58, spd: 3.5 }
    ];
    for (const sp of specs) {
      const cg = new Graphics();
      cg.circle(0, 0, 26).fill({ color: 0xffffff, alpha: 0.92 });
      cg.circle(-24, 6, 19).fill({ color: 0xffffff, alpha: 0.88 });
      cg.circle(26, 7, 21).fill({ color: 0xffffff, alpha: 0.88 });
      cg.circle(10, -10, 20).fill({ color: 0xffffff, alpha: 0.94 });
      cg.scale.set(sp.s);
      this.cloudsLayer.addChild(cg);

      const rg = new Graphics();
      rg.ellipse(0, 0, 44 * sp.s, 14 * sp.s).fill({ color: 0xd9f2ff, alpha: 0.22 });
      this.cloudReflectionsLayer.addChild(rg);

      this.clouds.push({ g: cg, x: sp.x, y: sp.y, speed: sp.spd, scale: sp.s });
    }
  }

  private buildWaves(): void {
    for (let i = 0; i < 22; i++) {
      const wg = new Graphics();
      const len = 26 + (i % 5) * 16;
      wg.roundRect(-len / 2, -1, len, 2.4, 1.2).fill({ color: 0x9fe3ff, alpha: 0.34 });
      this.wavesLayer.addChild(wg);
      this.waves.push({
        g: wg,
        x: (i * 0.17) % 1,
        y: 0.06 + ((i * 0.13) % 0.85),
        speed: 0.03 + (i % 4) * 0.018,
        len
      });
    }
  }

  private redrawProjectedShip(yaw: number): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const projX = (lx: number, lz: number) => lx * cos + lz * sin;
    const depth = (lx: number, lz: number) => -lx * sin + lz * cos;

    const drawInto = (g: Graphics) => {
      g.clear();

      // Hull 2.5D polygon (stern at z=-30, bowsprit at z=+36)
      const bowX = projX(0, 34);
      const bowTipX = projX(0, 46);
      const sternL = projX(-16, -28);
      const sternR = projX(16, -28);
      const midL = projX(-19, 2);
      const midR = projX(19, 2);

      // Lower hull
      g.poly([sternL, 4, midL, 8, bowX, 6, midR, 8, sternR, 4, sternR, 19, midR, 22, bowX, 17, midL, 22, sternL, 19])
        .fill({ color: 0x5c3618 });
      // Upper bulwark & deck rail
      g.poly([sternL, -4, midL, 1, bowX, -2, midR, 1, sternR, -4, sternR, 6, midR, 9, bowX, 7, midL, 9, sternL, 6])
        .fill({ color: 0x855027 });
      // Gold trim line
      g.moveTo(sternL, 5).lineTo(midL, 8).lineTo(bowX, 6).lineTo(midR, 8).lineTo(sternR, 5)
        .stroke({ color: 0xe6b85c, width: 2.2 });

      // Bowsprit
      g.moveTo(bowX, -1).lineTo(bowTipX, -11).stroke({ color: 0x3b2310, width: 2.8 });

      // Sort masts back-to-front by projected depth
      const masts = [
        { z: -20, h: 72, tiers: [20, 24], baseY: -50, label: 'mizzen' },
        { z: 0, h: 102, tiers: [34, 46, 52], baseY: -92, label: 'main' },
        { z: 20, h: 78, tiers: [22, 28], baseY: -66, label: 'fore' }
      ].sort((a, b) => depth(0, a.z) - depth(0, b.z));

      for (const m of masts) {
        const mx = projX(0, m.z);
        g.rect(mx - 1.8, -m.h, 3.6, m.h + 2).fill({ color: 0x3b2310 });

        m.tiers.forEach((w, idx) => {
          const sy = m.baseY + idx * 28;
          const sh = m.label === 'main' ? 23 : 19;
          const halfW = (w * (0.45 + 0.55 * Math.abs(cos))) / 2;
          const billow = sin * 7;

          // Crimson left & cream right sail panels
          g.poly([mx - halfW, sy, mx, sy - 2, mx + billow, sy + sh, mx - halfW + billow - 2, sy + sh - 3])
            .fill({ color: 0x8f1d1d });
          g.poly([mx, sy - 2, mx + halfW, sy, mx + halfW + billow + 2, sy + sh - 3, mx + billow, sy + sh])
            .fill({ color: 0xf4efe6 });
          g.rect(mx - halfW - 2, sy - 2, halfW * 2 + 4, 2.4).fill({ color: 0x2b1a0c });
        });

        if (m.label === 'main') {
          const dir = cos >= 0 ? 1 : -1;
          g.poly([mx, -m.h - 2, mx + 15 * dir, -m.h + 2, mx, -m.h + 6]).fill({ color: 0xd93838 });
        }
      }
    };

    drawInto(this.shipBodyG);
    drawInto(this.shipReflectionG);
  }

  public update(dt: number, state: GameState, activeShip: ShipState | undefined): void {
    this.time += dt;

    // Smoothly interpolate inspect yaw & zoom
    const yawDiff = this.targetYaw - this.currentYaw;
    const zoomDiff = this.targetZoom - this.currentZoom;
    if (Math.abs(yawDiff) > 0.002 || Math.abs(zoomDiff) > 0.002) {
      this.currentYaw += yawDiff * Math.min(1, dt * 10);
      this.currentZoom += zoomDiff * Math.min(1, dt * 10);
      if (!this.use3D) {
        this.redrawProjectedShip(this.currentYaw + this.steerOffset * 0.25);
      }
    } else if (!this.use3D && Math.abs(this.steerOffset) > 0.01) {
      this.redrawProjectedShip(this.currentYaw + this.steerOffset * 0.25);
    }

    const horizonY = this.height * 0.44;
    const panX = -this.steerOffset * 48;
    const bgZoom = 1 + (this.currentZoom - 1) * 0.28;
    const waveZoom = 1 + (this.currentZoom - 1) * 0.55;
    const cx = this.width * 0.5;

    // Parallax scale for distant coastline, sunbeams, clouds & cloud reflections
    this.coastG.pivot.set(cx, horizonY);
    this.coastG.position.set(cx + panX * 0.45, horizonY);
    this.coastG.scale.set(bgZoom);

    this.sunRaysG.pivot.set(cx, horizonY);
    this.sunRaysG.position.set(cx, horizonY);
    this.sunRaysG.scale.set(bgZoom);

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x = (c.x + (c.speed * dt) / Math.max(300, this.width)) % 1.25;
      const rawX = (c.x - 0.12) * this.width + panX * 0.6;
      const rawY = c.y * this.height;
      const drawX = cx + (rawX - cx) * bgZoom;
      const drawY = horizonY + (rawY - horizonY) * bgZoom;
      c.g.position.set(drawX, drawY);
      c.g.scale.set(c.scale * bgZoom);

      const refl = this.cloudReflectionsLayer.children[i];
      if (refl) {
        refl.position.set(drawX, horizonY + (horizonY - drawY) * 0.72);
        refl.scale.set(bgZoom);
      }
    }

    const seaH = this.height - horizonY;
    for (const w of this.waves) {
      w.y += w.speed * dt;
      if (w.y > 0.96) w.y = 0.03;
      const perspectiveScale = (0.35 + w.y * 1.1) * waveZoom;
      w.g.scale.set(perspectiveScale, waveZoom);
      const rawWx = w.x * this.width + panX * (0.5 + w.y * 0.5);
      const wx = cx + (rawWx - cx) * waveZoom;
      w.g.position.set(wx, horizonY + w.y * seaH * (0.9 + 0.1 * waveZoom));
    }

    const baseScale = Math.max(0.85, Math.min(1.25, this.width / 390)) * this.currentZoom;
    const baseShipY = horizonY + Math.min(115, this.height * 0.16);
    const bob = Math.sin(this.time * 2.1) * 3.2;
    const roll = Math.sin(this.time * 1.4) * 0.025 + this.steerOffset * 0.06;

    this.shipBody.scale.set(baseScale);
    this.shipBody.y = baseShipY + bob;
    this.shipBody.rotation = roll;

    this.shipReflection.scale.set(baseScale, -0.82 * baseScale);
    this.shipReflection.y = baseShipY + 26 * baseScale - bob * 0.6;
    this.shipReflection.rotation = -roll;

    this.wakeG.clear();
    const sx = this.shipBody.x;
    const sy = this.shipBody.y + 20 * baseScale;
    const wakeSpread = 22 + Math.sin(this.time * 3) * 3;
    this.wakeG
      .moveTo(sx - 12 * baseScale, sy)
      .lineTo(sx - wakeSpread * baseScale, sy + 42 * baseScale)
      .moveTo(sx + 12 * baseScale, sy)
      .lineTo(sx + wakeSpread * baseScale, sy + 42 * baseScale)
      .stroke({ color: 0xe0f7ff, width: 2.2, alpha: 0.48 });

    const sin = Math.sin(this.currentYaw);
    for (const crew of this.deckCrew) {
      crew.phase += dt * 1.7;
      crew.g.position.set(crew.baseZ * sin + Math.sin(crew.phase) * 5, 2);
    }

    if (this.use3D) {
      this.ship3d.update(dt, {
        yaw: this.currentYaw,
        zoom: this.currentZoom,
        steerOffset: this.steerOffset,
        bob,
        roll
      });
    }

    if (activeShip) {
      const targetPort = state.ports[activeShip.assignedPortId];
      this.nameTag.text = `${activeShip.name} → ${targetPort?.name ?? ''}`;
      this.nameTag.y = this.shipBody.y - 126 * baseScale;
    }
  }
}
