import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

export interface Ship3DFrameParams {
  yaw: number;
  zoom: number;
  steerOffset: number;
  bob: number;
  roll: number;
}

export class Ship3DViewer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private shipPivot = new THREE.Group();
  private currentModel: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;

  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private ktx2Loader: KTX2Loader;
  private envTarget: THREE.WebGLRenderTarget;

  private width = 390;
  private height = 844;
  private visible = false;
  private isUsingFallback = true;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);

    const canvas = this.renderer.domElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '1';
    canvas.style.display = 'none';

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.1, 100);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xc8ecff, 0x18344e, 0.95);
    const sun = new THREE.DirectionalLight(0xfff1d0, 2.3);
    sun.position.set(6, 10, 7);
    const rim = new THREE.DirectionalLight(0x6ecbff, 0.75);
    rim.position.set(-6, 4, -5);
    this.scene.add(hemi, sun, rim, this.shipPivot);

    this.dracoLoader = new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG);
    this.ktx2Loader = new KTX2Loader().detectSupport(this.renderer);
    this.gltfLoader = new GLTFLoader()
      .setDRACOLoader(this.dracoLoader)
      .setKTX2Loader(this.ktx2Loader)
      .setMeshoptDecoder(MeshoptDecoder);

    this.setModelObject(this.createProceduralGalleon(), true);
  }

  public mount(wrap: HTMLElement): void {
    if (!this.renderer.domElement.parentElement) {
      wrap.appendChild(this.renderer.domElement);
    }
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  public async loadModel(url: string): Promise<boolean> {
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      const root = gltf.scene;
      this.normalizeModelTransform(root);
      this.setModelObject(root, false);

      if (gltf.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(root);
        this.mixer.clipAction(gltf.animations[0]).play();
      }
      return true;
    } catch (err) {
      console.info(`[Ship3DViewer] 未載入外部模型 (${url})，使用內建 3D 帆船模型。`, err);
      if (!this.currentModel) {
        this.setModelObject(this.createProceduralGalleon(), true);
      }
      return false;
    }
  }

  public get usingFallback(): boolean {
    return this.isUsingFallback;
  }

  public update(dt: number, params: Ship3DFrameParams): void {
    if (!this.visible) return;

    if (this.mixer) {
      this.mixer.update(dt);
    }

    const totalYaw = params.yaw + params.steerOffset * 0.25;
    const dist = 6.2 / Math.max(0.55, Math.min(2.4, params.zoom));
    const pitch = 0.24;

    const targetY = 0.52;
    this.camera.position.set(
      Math.sin(totalYaw) * Math.cos(pitch) * dist,
      targetY + Math.sin(pitch) * dist,
      Math.cos(totalYaw) * Math.cos(pitch) * dist
    );
    this.camera.lookAt(0, targetY, 0);

    // Align ship slightly below viewport center to match the PixiJS horizon & wake
    this.shipPivot.position.y = -0.22 + params.bob * 0.015;
    this.shipPivot.rotation.z = params.roll;
    this.shipPivot.rotation.x = Math.sin(params.bob * 0.5) * 0.018;

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.clearCurrentModel();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
    this.envTarget.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private normalizeModelTransform(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 3.2 / maxDim;
    root.scale.setScalar(scale);

    root.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(root);
    const center = scaledBox.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -scaledBox.min.y - 0.12, -center.z);
  }

  private setModelObject(obj: THREE.Object3D, fallback: boolean): void {
    this.clearCurrentModel();
    this.currentModel = obj;
    this.isUsingFallback = fallback;
    this.shipPivot.add(obj);
  }

  private clearCurrentModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    if (!this.currentModel) return;
    this.shipPivot.remove(this.currentModel);
    this.currentModel.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m) m.dispose();
      }
    });
    this.currentModel = null;
  }

  private createProceduralGalleon(): THREE.Group {
    const group = new THREE.Group();

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1d, roughness: 0.78 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x9c6635, roughness: 0.82 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b85c, roughness: 0.35, metalness: 0.7 });
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x3b2310, roughness: 0.85 });
    const creamSailMat = new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      roughness: 0.9,
      side: THREE.DoubleSide
    });
    const crimsonSailMat = new THREE.MeshStandardMaterial({
      color: 0x9a2020,
      roughness: 0.85,
      side: THREE.DoubleSide
    });

    // Lower hull + tapered bow
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 2.2), hullMat);
    hull.position.set(0, 0.14, 0);
    group.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.75, 4), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1, 1, 0.48);
    bow.position.set(0, 0.14, 1.45);
    group.add(bow);

    // Deck & stern castle
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 2.05), deckMat);
    deck.position.set(0, 0.34, 0);
    group.add(deck);

    const sternCastle = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 0.58), hullMat);
    sternCastle.position.set(0, 0.46, -0.78);
    group.add(sternCastle);

    // Gold trim along hull
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.04, 2.22), goldMat);
    trim.position.set(0, 0.24, 0);
    group.add(trim);

    // Bowsprit
    const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.9, 8), mastMat);
    bowsprit.rotation.x = Math.PI * 0.36;
    bowsprit.position.set(0, 0.45, 1.55);
    group.add(bowsprit);

    // Three masts with yards & curved sails
    const mastSpecs = [
      { z: -0.72, h: 1.45, tiers: [0.5, 0.62], baseY: 0.72, flag: false },
      { z: 0.02, h: 2.05, tiers: [0.72, 0.94, 1.05], baseY: 0.72, flag: true },
      { z: 0.74, h: 1.55, tiers: [0.54, 0.68], baseY: 0.68, flag: false }
    ];

    for (const m of mastSpecs) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, m.h, 8), mastMat);
      mast.position.set(0, 0.34 + m.h / 2, m.z);
      group.add(mast);

      m.tiers.forEach((w, idx) => {
        const y = m.baseY + idx * 0.46;
        const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, w + 0.14, 6), mastMat);
        yard.rotation.z = Math.PI / 2;
        yard.position.set(0, y + 0.18, m.z + 0.03);
        group.add(yard);

        // Billowing sail (half-cylinder arc)
        const sailGeo = new THREE.CylinderGeometry(w * 0.55, w * 0.55, 0.36, 10, 1, true, -0.55, 1.1);
        const sail = new THREE.Mesh(sailGeo, idx % 2 === 0 ? crimsonSailMat : creamSailMat);
        sail.position.set(0, y, m.z - w * 0.42);
        group.add(sail);
      });

      if (m.flag) {
        const flagGeo = new THREE.ConeGeometry(0.09, 0.34, 4);
        const flag = new THREE.Mesh(flagGeo, crimsonSailMat);
        flag.rotation.z = -Math.PI / 2;
        flag.scale.set(1, 1, 0.2);
        flag.position.set(0.17, 0.34 + m.h - 0.06, m.z);
        group.add(flag);
      }
    }

    return group;
  }
}
