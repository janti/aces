import {
  AI_DIFFICULTY_LABELS,
  chooseEnemyOrders,
  createAiRng,
  formatAiDebug,
  isAiDifficulty,
  planEnemyTurn,
  tuningForDifficulty,
  type AiDifficulty,
} from "@aces/game-ai";
import {
  aircraftAt,
  calculateManeuverPath,
  createRng,
  evaluateFiringOpportunities,
  evaluateBattle,
  firingArcHexes,
  frontLineRows,
  getAircraft,
  hasCompleteOrders,
  hexEquals,
  isOnBattleBoard,
  livingAircraft,
  getManeuver,
  oddQOffsetToAxial,
  orderFor,
  resolveTurn,
  type AircraftOrder,
  type AircraftState,
  type BattleEvent,
  type BattleResult,
  type BattleState,
  type Hex,
  type ManeuverDefinition,
  type ManeuverResult,
} from "@aces/game-core";
import { getAircraftCapabilities, getAircraftType } from "@aces/game-data";
import { Input, Scene } from "phaser";
import type { GameObjects } from "phaser";
import {
  applyShadowForAltitude,
  applySpriteTransform,
  bankForHeadingChange,
  createAircraftView,
  flashAircraftHit,
  paintAircraftView,
  placeAircraftView,
  aircraftCallsign,
  shortestRotation,
  type AircraftView,
} from "../aircraft-view";
import { headingRotation } from "../aircraft-art";
import { AIRCRAFT_TEXTURE_MANIFEST } from "../aircraft-visual-registry";
import {
  interpolateSpriteScale,
  spriteScaleForAltitude,
} from "../altitude-presentation";
import { AudioManager } from "../audio";
import { drawBattlefield, NML_OVERLAY_TEXTURE, paintNoMansLandOverlay } from "../battlefield";
import {
  CAMERA_TUNING,
  cameraLookAt,
  canPan,
  clampScroll,
  clampZoom,
  fitZoom,
  isPanGesture,
  lerp,
  scrollForViewCenter,
  viewCenterFromScroll,
  zoomAt,
} from "../camera-controls";
import { CombatEffects, isCombatPlaybackEvent, type CombatPlaybackEvent } from "../combat-effects";
import {
  BOARD_COLUMNS,
  BOARD_ROWS,
  COLORS,
  HEX_SIZE,
  PLAYER_SIDE,
} from "../config";
import {
  bindDebugOverlay,
  debugAircraftLine,
  emptyDebugFlags,
  initialDebugFlags,
  type DebugFlags,
  type DebugOverlayHandles,
} from "../debug-overlay";
import {
  boardPixelBounds,
  createRectangularBoard,
  hexCorners,
  hexToPixel,
  isOnRectangularBoard,
  pixelToHex,
  visualTerrainBounds,
  type PixelBounds,
} from "../hex-layout";
import { renderDockOrder, renderDockPrimary, renderFiringCopy, renderManeuverPreviewCopy, renderSelectedStats } from "../hud-copy";
import { applyChromeCollapsed, applyHudCollapsed, applyLayoutMode, cameraFitStrategy, cameraInsets, readChromeCollapsed, readHudCollapsed } from "../layout";
import { maneuverFromSwipe } from "../maneuver-gestures";
import { listManeuverOptions, maneuverSlot, type ManeuverOption } from "../maneuver-options";
import { paintManeuverPreview } from "../maneuver-preview";
import { layoutManeuverSelector, maneuverRingRadii, positionManeuverSelector, renderManeuverSelector, worldToScreen } from "../maneuver-selector";
import { isTacticallyNearby, pickNearestAircraft } from "../pointer-pick";
import { PRESENTATION, prefersReducedMotion } from "../presentation-tuning";
import {
  createAltitudeDemoBattle,
  createCombatFeelDemoBattle,
  createEmptyBoard,
  createPrototypeBattle,
  nextBattleSeed,
  type DebugBattleKind,
  type ScenarioKind,
} from "../prototype-battle";
import { smokeSeverity, SmokeSystem } from "../smoke-system";
import { presentationSeed } from "../visual-rng";

export class BattleScene extends Scene {
  private scenario: ScenarioKind | undefined;
  private aiDifficulty: AiDifficulty = 3;
  private battle: BattleState = createEmptyBoard();
  private playerOrders: AircraftOrder[] = [];
  private executing = false;
  private readonly boardHexes: Hex[] = createRectangularBoard(BOARD_COLUMNS, BOARD_ROWS);
  private readonly bounds: PixelBounds = boardPixelBounds(this.boardHexes, HEX_SIZE);
  private readonly aircraftViews = new Map<string, AircraftView>();
  private selectedHex: Hex | undefined;
  private selectedAircraftId: string | undefined;
  private selectedManeuverId: string | undefined;
  private terrain!: GameObjects.Graphics;
  private grassLayer: GameObjects.TileSprite | undefined;
  private dirtLayer: GameObjects.TileSprite | undefined;
  private nmlOverlay: GameObjects.Image | undefined;
  private haze!: GameObjects.Graphics;
  private hexHighlight!: GameObjects.Graphics;
  private firingArcLayer!: GameObjects.Graphics;
  private tracerLayer!: GameObjects.Graphics;
  private ghostLayer!: GameObjects.Graphics;
  private aircraftHighlight!: GameObjects.Graphics;
  private combatEffects: CombatEffects | undefined;
  private smoke: SmokeSystem | undefined;
  private readonly audio = new AudioManager();
  private debugBattle: DebugBattleKind | undefined;
  private phaseChip: HTMLElement | null = null;
  private readout: HTMLElement | null = null;
  private turnReadout: HTMLElement | null = null;
  private aircraftNameEl: HTMLElement | null = null;
  private aircraftStatsEl: HTMLElement | null = null;
  private maneuverPreviewEl: HTMLElement | null = null;
  private firingReadoutEl: HTMLElement | null = null;
  private battleStatusEl: HTMLElement | null = null;
  private orderRosterEl: HTMLElement | null = null;
  private maneuverSelectorEl: HTMLElement | null = null;
  private lastSelectorKey = "";
  private dockPrimaryEl: HTMLElement | null = null;
  private dockOrderEl: HTMLElement | null = null;
  private executeBtn: HTMLButtonElement | null = null;
  private resetBtn: HTMLButtonElement | null = null;
  private changeBattleBtn: HTMLButtonElement | null = null;
  private debugFlags: DebugFlags = emptyDebugFlags();
  private debugOverlay: DebugOverlayHandles | undefined;
  private hexLabels: GameObjects.Text[] = [];
  private cameraUserAdjusted = false;
  private panStart:
    | { x: number; y: number; scrollX: number; scrollY: number }
    | undefined;
  private panning = false;
  private pinch:
    | { distance: number; zoom: number }
    | undefined;
  private executionStepText = "";
  /** Skip the board tap that would otherwise follow closing the scenario picker. */
  private suppressBoardSelect = false;

  public constructor() {
    super("battle");
  }

  public preload(): void {
    for (const item of AIRCRAFT_TEXTURE_MANIFEST) {
      this.load.image(item.key, item.url);
    }
    this.load.image("tex-grass", "assets/battlefield/grass.jpg");
    this.load.image("tex-dirt", "assets/battlefield/dirt.jpg");
    this.load.image("tex-mud", "assets/battlefield/mud.jpg");
    this.load.image("tex-nml", "assets/battlefield/nml-reference.jpg");
  }

  public create(): void {
    this.paintTerrainTextures();
    this.terrain = this.add.graphics().setDepth(0.12);
    this.haze = this.add.graphics().setDepth(0.4);
    this.firingArcLayer = this.add.graphics().setDepth(1);
    this.hexHighlight = this.add.graphics().setDepth(1.5);
    this.ghostLayer = this.add.graphics().setDepth(6);
    this.tracerLayer = this.add.graphics().setDepth(8);
    this.aircraftHighlight = this.add.graphics().setDepth(4);
    this.combatEffects = new CombatEffects(this, this.tracerLayer);
    this.smoke = new SmokeSystem(this);
    this.readout = document.getElementById("selection-readout");
    this.turnReadout = document.getElementById("turn-readout");
    this.phaseChip = document.getElementById("phase-chip");
    this.aircraftNameEl = document.getElementById("aircraft-name");
    this.aircraftStatsEl = document.getElementById("aircraft-stats");
    this.maneuverPreviewEl = document.getElementById("maneuver-preview");
    this.firingReadoutEl = document.getElementById("firing-readout");
    this.battleStatusEl = document.getElementById("battle-status");
    this.orderRosterEl = document.getElementById("order-roster");
    this.maneuverSelectorEl = document.getElementById("maneuver-selector");
    this.dockPrimaryEl = document.getElementById("dock-primary");
    this.dockOrderEl = document.getElementById("dock-order");
    const executeEl = document.getElementById("execute-btn");
    this.executeBtn = executeEl instanceof HTMLButtonElement ? executeEl : null;
    const resetEl = document.getElementById("reset-btn");
    this.resetBtn = resetEl instanceof HTMLButtonElement ? resetEl : null;
    const changeBattleEl = document.getElementById("change-battle-btn");
    this.changeBattleBtn = changeBattleEl instanceof HTMLButtonElement ? changeBattleEl : null;

    this.drawBoard();
    applyHudCollapsed(readHudCollapsed());
    applyChromeCollapsed(readChromeCollapsed());
    this.bindHudToggle();
    this.bindChromeToggle();
    this.fitCamera();
    this.bindDifficultyButtons();
    this.showScenarioPicker();
    this.debugFlags = initialDebugFlags();
    this.debugOverlay = bindDebugOverlay(this.debugFlags, (flags) => {
      this.debugFlags = flags;
      this.refreshDebugPresentation();
    });
    this.bindCameraButtons();
    this.bindDebugDemos();
    this.refreshDebugPresentation();

    if (this.executeBtn !== null) {
      this.executeBtn.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        void this.executeTurn();
      };
    }
    if (this.resetBtn !== null) {
      this.resetBtn.onclick = (event) => {
        event.stopPropagation();
        this.resetBattle();
      };
    }
    if (this.changeBattleBtn !== null) {
      this.changeBattleBtn.onclick = (event) => {
        event.stopPropagation();
        this.showScenarioPicker();
      };
    }
    const oneVOneBtn = document.getElementById("scenario-1v1-btn");
    if (oneVOneBtn instanceof HTMLButtonElement) {
      oneVOneBtn.onclick = (event) => {
        event.stopPropagation();
        this.startScenario("1v1");
      };
    }
    const twoVTwoBtn = document.getElementById("scenario-2v2-btn");
    if (twoVTwoBtn instanceof HTMLButtonElement) {
      twoVTwoBtn.onclick = (event) => {
        event.stopPropagation();
        this.startScenario("2v2");
      };
    }

    const picker = document.getElementById("scenario-picker");
    if (picker !== null) {
      picker.onclick = (event) => {
        event.stopPropagation();
        if (event.target === picker && this.scenario !== undefined) {
          this.suppressBoardSelect = true;
          document.body.classList.remove("picking-scenario");
        }
      };
    }

    this.input.addPointer(2);
    this.input.on(Input.Events.POINTER_DOWN, (pointer: Input.Pointer) => {
      this.onPointerDown(pointer);
    });
    this.input.on(Input.Events.POINTER_MOVE, (pointer: Input.Pointer) => {
      this.onPointerMove(pointer);
    });
    this.input.on(Input.Events.POINTER_UP, (pointer: Input.Pointer) => {
      this.onPointerUp(pointer);
    });
    this.input.on("wheel", (pointer: Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
      if (isHudPointer(pointer)) {
        return;
      }
      this.cameraUserAdjusted = true;
      this.zoomCamera(
        this.cameras.main.zoom * (1 - dy * CAMERA_TUNING.wheelZoom),
      );
    });

    this.scale.on("resize", this.fitCamera, this);
    this.bootDebugQuery();
  }

  public override update(_time: number, delta: number): void {
    this.smoke?.update(
      delta,
      this.aircraftViews,
      (id) => getAircraft(this.battle, id)?.damage,
      new Set(
        this.battle.aircraft.filter((aircraft) => aircraft.destroyed).map((aircraft) => aircraft.id),
      ),
    );
    if (this.debugFlags.particles) {
      this.updateDebugMeta();
    }
    this.syncManeuverSelector();
  }

  private onPointerDown(pointer: Input.Pointer): void {
    if (isHudPointer(pointer)) {
      return;
    }
    if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
      this.pinch = {
        distance: pinchDistance(this.input.pointer1, this.input.pointer2),
        zoom: this.cameras.main.zoom,
      };
      this.panStart = undefined;
      this.panning = false;
      return;
    }
    this.panning = false;
    this.panStart = {
      x: pointer.x,
      y: pointer.y,
      scrollX: this.cameras.main.scrollX,
      scrollY: this.cameras.main.scrollY,
    };
  }

  private onPointerMove(pointer: Input.Pointer): void {
    if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
      this.applyPinch();
      return;
    }
    if (this.panStart === undefined || !pointer.isDown) {
      return;
    }
    const dx = pointer.x - this.panStart.x;
    const dy = pointer.y - this.panStart.y;
    if (!this.panning && !isPanGesture(dx, dy)) {
      return;
    }
    this.panning = true;
    if (!canPan(this.cameras.main.zoom, this.overviewZoom())) {
      return;
    }
    this.cameraUserAdjusted = true;
    const zoom = this.cameras.main.zoom;
    this.cameras.main.setScroll(this.panStart.scrollX - dx / zoom, this.panStart.scrollY - dy / zoom);
    this.constrainCamera();
  }

  private onPointerUp(pointer: Input.Pointer): void {
    const wasPinch = this.pinch !== undefined;
    if (!this.input.pointer1.isDown || !this.input.pointer2.isDown) {
      this.pinch = undefined;
    }
    if (this.panning || wasPinch) {
      if (this.panning && !wasPinch) {
        this.tryManeuverSwipe(pointer);
      }
      this.panning = false;
      this.panStart = undefined;
      return;
    }
    this.panStart = undefined;
    if (this.suppressBoardSelect) {
      this.suppressBoardSelect = false;
      return;
    }
    if (this.executing || this.scenario === undefined || isHudPointer(pointer)) {
      return;
    }
    pointer.updateWorldPoint(this.cameras.main);
    void this.unlockAudio();
    this.selectAt(pointer.worldX, pointer.worldY);
  }

  private async unlockAudio(): Promise<void> {
    await this.audio.unlock();
    this.audio.setEngine(this.scenario !== undefined && !this.matchFinished(), false);
  }

  private tryManeuverSwipe(pointer: Input.Pointer): void {
    if (
      this.panStart === undefined ||
      this.executing ||
      canPan(this.cameras.main.zoom, this.overviewZoom())
    ) {
      return;
    }
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined || aircraft.side !== PLAYER_SIDE) {
      return;
    }
    const legal = this.playerManeuverOptions()
      .filter((option) => option.blocked === undefined)
      .map((option) => option.definition.id);
    const id = maneuverFromSwipe(
      pointer.x - this.panStart.x,
      pointer.y - this.panStart.y,
      aircraft.heading,
      legal,
    );
    if (id !== undefined) {
      this.selectManeuver(id);
    }
  }

  private applyPinch(): void {
    if (this.pinch === undefined) {
      return;
    }
    const distance = pinchDistance(this.input.pointer1, this.input.pointer2);
    if (this.pinch.distance <= 0 || distance <= 0) {
      return;
    }
    this.cameraUserAdjusted = true;
    this.zoomCamera(this.pinch.zoom * (distance / this.pinch.distance));
  }

  private bindHudToggle(): void {
    const toggle = document.getElementById("hud-toggle");
    if (!(toggle instanceof HTMLButtonElement)) {
      return;
    }
    toggle.onclick = (event) => {
      event.stopPropagation();
      applyHudCollapsed(!document.body.classList.contains("hud-collapsed"));
    };
  }

  private bindChromeToggle(): void {
    const toggle = document.getElementById("chrome-toggle");
    if (!(toggle instanceof HTMLButtonElement)) {
      return;
    }
    toggle.onclick = (event) => {
      event.stopPropagation();
      applyChromeCollapsed(!document.body.classList.contains("chrome-collapsed"));
    };
  }

  private bindCameraButtons(): void {
    const zoomIn = document.getElementById("zoom-in-btn");
    const zoomOut = document.getElementById("zoom-out-btn");
    const zoomFit = document.getElementById("zoom-fit-btn");
    if (zoomIn instanceof HTMLButtonElement) {
      zoomIn.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = true;
        this.zoomCamera(zoomAt(this.cameras.main.zoom, CAMERA_TUNING.buttonZoomFactor, this.overviewZoom()));
      };
    }
    if (zoomOut instanceof HTMLButtonElement) {
      zoomOut.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = true;
        this.zoomCamera(zoomAt(this.cameras.main.zoom, 1 / CAMERA_TUNING.buttonZoomFactor, this.overviewZoom()));
      };
    }
    if (zoomFit instanceof HTMLButtonElement) {
      zoomFit.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = false;
        this.fitCamera();
      };
    }
  }

  private refreshDebugPresentation(): void {
    this.drawTerrain();
    this.syncHexLabels();
    this.drawFiringArc();
    this.drawGhost();
    this.drawAircraftHighlight();
    this.updateHud();
  }

  private bindDebugDemos(): void {
    const altBtn = document.getElementById("alt-demo-btn");
    if (altBtn instanceof HTMLButtonElement) {
      altBtn.onclick = (event) => {
        event.stopPropagation();
        this.debugBattle = "altitude";
        this.scenario = "1v1";
        document.body.classList.remove("picking-scenario");
        this.loadBattle();
      };
    }
    const combatBtn = document.getElementById("combat-demo-btn");
    if (combatBtn instanceof HTMLButtonElement) {
      combatBtn.onclick = (event) => {
        event.stopPropagation();
        this.debugBattle = "combat";
        this.scenario = "1v1";
        document.body.classList.remove("picking-scenario");
        this.loadBattle();
      };
    }
  }

  private bootDebugQuery(): void {
    const params = new URLSearchParams(window.location.search);
    if (params.has("altDemo")) {
      this.debugBattle = "altitude";
      this.scenario = "1v1";
      document.body.classList.remove("picking-scenario");
      this.loadBattle();
    } else if (params.has("combatDemo")) {
      this.debugBattle = "combat";
      this.scenario = "1v1";
      document.body.classList.remove("picking-scenario");
      this.loadBattle();
    }
  }

  private showScenarioPicker(): void {
    if (this.executing) {
      return;
    }
    document.body.classList.add("picking-scenario");
    document.body.classList.remove("phase-executing", "match-victory", "match-defeat", "match-draw");
    const oneVOneBtn = document.getElementById("scenario-1v1-btn");
    const twoVTwoBtn = document.getElementById("scenario-2v2-btn");
    oneVOneBtn?.classList.toggle("selected", this.scenario === "1v1");
    twoVTwoBtn?.classList.toggle("selected", this.scenario === "2v2");
    this.syncDifficultyButtons();
  }

  private bindDifficultyButtons(): void {
    const stored = sessionStorage.getItem("aces-ai-difficulty");
    const parsed = stored === null ? Number.NaN : Number(stored);
    if (isAiDifficulty(parsed)) {
      this.aiDifficulty = parsed;
    }
    const buttons = document.querySelectorAll("[data-ai-difficulty]");
    for (const button of buttons) {
      if (!(button instanceof HTMLButtonElement)) {
        continue;
      }
      button.onclick = (event) => {
        event.stopPropagation();
        const level = Number(button.dataset.aiDifficulty);
        if (!isAiDifficulty(level)) {
          return;
        }
        this.aiDifficulty = level;
        sessionStorage.setItem("aces-ai-difficulty", String(level));
        this.syncDifficultyButtons();
      };
    }
    this.syncDifficultyButtons();
  }

  private syncDifficultyButtons(): void {
    const buttons = document.querySelectorAll("[data-ai-difficulty]");
    for (const button of buttons) {
      if (!(button instanceof HTMLButtonElement)) {
        continue;
      }
      const level = Number(button.dataset.aiDifficulty);
      button.classList.toggle("selected", level === this.aiDifficulty);
    }
  }

  private aiTuning() {
    return tuningForDifficulty(this.aiDifficulty);
  }

  private startScenario(kind: ScenarioKind): void {
    if (this.executing) {
      return;
    }
    this.scenario = kind;
    this.debugBattle = undefined;
    this.suppressBoardSelect = true;
    document.body.classList.remove("picking-scenario");
    this.loadBattle();
  }

  private resetBattle(): void {
    if (this.executing) {
      return;
    }
    if (this.scenario === undefined) {
      this.showScenarioPicker();
      return;
    }
    this.loadBattle();
  }

  private loadBattle(): void {
    if (this.scenario === undefined) {
      this.showScenarioPicker();
      return;
    }

    this.tracerLayer.clear();
    this.ghostLayer.clear();
    this.combatEffects?.clear();
    this.smoke?.clear();
    for (const view of this.aircraftViews.values()) {
      view.container.destroy(true);
    }
    this.aircraftViews.clear();

    this.battle =
      this.debugBattle === "altitude"
        ? createAltitudeDemoBattle(nextBattleSeed())
        : this.debugBattle === "combat"
          ? createCombatFeelDemoBattle(nextBattleSeed())
          : createPrototypeBattle(this.scenario, nextBattleSeed());
    this.playerOrders = [];
    this.selectPlayerAircraft();

    this.createAircraftViews();
    this.drawTerrain();
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private selectPlayerAircraft(): void {
    const player =
      livingAircraft(this.battle, PLAYER_SIDE)[0] ??
      this.battle.aircraft.find((aircraft) => aircraft.side === PLAYER_SIDE);
    this.selectedAircraftId = player?.id;
    this.selectedHex = player === undefined ? undefined : { q: player.hex.q, r: player.hex.r };
    this.selectedManeuverId = undefined;
  }

  private matchFinished(): boolean {
    return this.battle.phase === "finished" || evaluateBattle(this.battle, PLAYER_SIDE).outcome !== "ongoing";
  }

  private selectAt(worldX: number, worldY: number): void {
    const nearby = pickNearestAircraft(
      worldX,
      worldY,
      livingAircraft(this.battle),
      this.cameras.main.zoom,
    );
    const tapped = pixelToHex({ x: worldX, y: worldY }, HEX_SIZE);
    if (nearby === undefined && !isOnRectangularBoard(tapped, this.battle.columns, this.battle.rows)) {
      return;
    }

    this.selectedAircraftId = nearby?.id ?? aircraftAt(this.battle, tapped)?.id;
    const selected = this.selectedAircraft();
    this.selectedHex = selected === undefined ? tapped : { q: selected.hex.q, r: selected.hex.r };
    this.selectedManeuverId = orderFor(this.playerOrders, this.selectedAircraftId ?? "")?.maneuverId;
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private drawTerrain(): void {
    this.paintTerrainTextures();
    drawBattlefield(
      this.terrain,
      this.haze,
      this.boardHexes,
      this.battle.seed,
      {
        grid: this.debugFlags.hex,
        front: this.debugFlags.front,
        terrain: this.debugFlags.terrain,
      },
      this.textures.exists("tex-grass"),
    );
  }

  private paintTerrainTextures(): void {
    const visual = visualTerrainBounds(this.bounds);
    const width = visual.maxX - visual.minX;
    const height = visual.maxY - visual.minY;
    const cx = (visual.minX + visual.maxX) / 2;
    const cy = (visual.minY + visual.maxY) / 2;
    const front = frontLineRows(BOARD_ROWS);
    const northY = hexToPixel(oddQOffsetToAxial(0, front.northTrench), HEX_SIZE).y;
    const southY = hexToPixel(oddQOffsetToAxial(0, front.southTrench), HEX_SIZE).y;
    if (this.textures.exists("tex-dirt")) {
      if (this.dirtLayer === undefined) {
        this.dirtLayer = this.add.tileSprite(cx, cy, width, height, "tex-dirt").setDepth(0).setAlpha(0.22);
      } else {
        this.dirtLayer.setPosition(cx, cy).setSize(width, height);
      }
    }
    if (this.textures.exists("tex-grass")) {
      if (this.grassLayer === undefined) {
        this.grassLayer = this.add.tileSprite(cx, cy, width, height, "tex-grass").setDepth(0.02).setAlpha(0.36);
      } else {
        this.grassLayer.setPosition(cx, cy).setSize(width, height);
      }
    }
    this.rebuildNoMansLandOverlay(visual, northY, southY);
  }

  private rebuildNoMansLandOverlay(visual: PixelBounds, northY: number, southY: number): void {
    const pad =
      PRESENTATION.terrain.trenchWander + PRESENTATION.terrain.nmlFeather + PRESENTATION.terrain.nmlOvershoot * 1.6;
    const band = {
      minX: visual.minX,
      maxX: visual.maxX,
      minY: Math.min(northY, southY) - pad,
      maxY: Math.max(northY, southY) + pad,
    };
    const { width, height } = NML_OVERLAY_TEXTURE;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (ctx === null) {
      return;
    }
    paintNoMansLandOverlay(
      ctx,
      { width, height },
      {
        minX: band.minX,
        minY: band.minY,
        maxX: band.maxX,
        maxY: band.maxY,
        northY,
        southY,
        seed: this.battle.seed,
      },
      sourceImage(this, "tex-mud"),
      sourceImage(this, "tex-nml"),
    );
    const key = "tex-nml-overlay";
    this.nmlOverlay?.destroy();
    this.nmlOverlay = undefined;
    if (this.textures.exists(key)) {
      this.textures.remove(key);
    }
    if (this.textures.addCanvas(key, canvas) === null) {
      return;
    }
    this.nmlOverlay = this.add
      .image((band.minX + band.maxX) / 2, (band.minY + band.maxY) / 2, key)
      .setDisplaySize(band.maxX - band.minX, band.maxY - band.minY)
      .setDepth(0.08)
      .setAlpha(0.5);
  }

  private drawBoard(): void {
    this.drawTerrain();
  }

  private drawHexHighlight(): void {
    this.hexHighlight.clear();
    if (this.selectedHex === undefined || this.executing) {
      return;
    }
    this.drawHex(
      this.hexHighlight,
      this.selectedHex,
      COLORS.selectedFill,
      COLORS.selectedStroke,
      2,
      0.12,
    );
  }

  private drawFiringArc(): void {
    this.firingArcLayer.clear();
    if (this.executing) {
      return;
    }
    const selected = this.selectedAircraft();
    const subjects = this.debugFlags.arcs
      ? livingAircraft(this.battle)
      : [selected].filter(
          (aircraft): aircraft is AircraftState =>
            aircraft !== undefined && aircraft.side === PLAYER_SIDE,
        );
    for (const aircraft of subjects) {
      if (aircraft.destroyed || aircraft.disengaged) {
        continue;
      }
      const shots = evaluateFiringOpportunities(aircraft, this.battle.aircraft);
      for (const cell of firingArcHexes(aircraft.hex, aircraft.heading)) {
        const occupant = aircraftAt(this.battle, cell);
        const shot = shots.find((entry) => entry.targetId === occupant?.id);
        if (shot !== undefined) {
          const color = shot.altitudeDelta === 0 ? COLORS.firingSame : COLORS.firingOffset;
          this.drawHex(this.firingArcLayer, cell, color, color, 1, shot.altitudeDelta === 0 ? 0.22 : 0.1);
          continue;
        }
        if (occupant !== undefined && occupant.side !== aircraft.side && !occupant.destroyed) {
          this.drawHex(this.firingArcLayer, cell, COLORS.firingBlocked, COLORS.firingBlocked, 1, 0.05);
          continue;
        }
        if (this.debugFlags.arcs) {
          this.drawHex(this.firingArcLayer, cell, COLORS.firingSame, COLORS.firingSame, 1, 0.08);
        } else if (selected?.id === aircraft.id) {
          this.drawHex(this.firingArcLayer, cell, COLORS.firingSame, COLORS.firingSame, 1, 0.05);
        }
      }
    }
  }

  private createAircraftViews(): void {
    for (const aircraft of this.battle.aircraft) {
      this.aircraftViews.set(aircraft.id, createAircraftView(this, aircraft));
    }
  }

  private syncAircraftViews(): void {
    for (const aircraft of this.battle.aircraft) {
      const view = this.aircraftViews.get(aircraft.id);
      if (view === undefined) {
        continue;
      }
      placeAircraftView(view, aircraft.hex);
      const selected = this.selectedAircraft();
      const extras =
        this.debugFlags.ids ||
        this.debugFlags.heading ||
        this.debugFlags.altitude ||
        this.debugFlags.energy;
      const order = orderFor(this.playerOrders, aircraft.id);
      paintAircraftView(
        view,
        aircraft,
        aircraftCallsign(aircraft, this.battle.aircraft),
        {
          selected: aircraft.id === this.selectedAircraftId && !this.executing,
          ordered:
            aircraft.side === PLAYER_SIDE &&
            order !== undefined &&
            !this.executing,
          orderIcon: order === undefined ? undefined : maneuverSlot(order.maneuverId).icon,
          showRelative:
            !this.executing &&
            selected !== undefined &&
            selected.id !== aircraft.id &&
            isTacticallyNearby(selected, aircraft),
          relativeAltitude:
            selected === undefined ? undefined : aircraft.altitude - selected.altitude,
          ...(extras
            ? {
                labelText: debugAircraftLine(
                  this.debugFlags,
                  aircraft,
                  aircraftCallsign(aircraft, this.battle.aircraft),
                  spriteScaleForAltitude(aircraft.altitude),
                ),
              }
            : {}),
        },
      );
    }
  }

  private drawAircraftHighlight(): void {
    this.aircraftHighlight.clear();
    this.syncAircraftViews();
  }

  private drawHex(
    graphics: GameObjects.Graphics,
    h: Hex,
    fill: number,
    stroke: number,
    lineWidth: number,
    fillAlpha = 1,
  ): void {
    const corners = hexCorners(hexToPixel(h, HEX_SIZE), HEX_SIZE);
    const first = corners[0];
    if (first === undefined) {
      return;
    }

    graphics.fillStyle(fill, fillAlpha);
    graphics.lineStyle(lineWidth, stroke);
    graphics.beginPath();
    graphics.moveTo(first.x, first.y);
    for (let i = 1; i < corners.length; i += 1) {
      const corner = corners[i];
      if (corner === undefined) {
        continue;
      }
      graphics.lineTo(corner.x, corner.y);
    }
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
  }

  private syncHexLabels(): void {
    if (this.debugFlags.hex && this.hexLabels.length === 0) {
      for (const h of this.boardHexes) {
        const center = hexToPixel(h, HEX_SIZE);
        this.hexLabels.push(
          this.add
            .text(center.x, center.y, `${String(h.q)},${String(h.r)}`, {
              fontFamily: "ui-monospace, Consolas, monospace",
              fontSize: "11px",
              color: COLORS.label,
            })
            .setOrigin(0.5)
            .setDepth(2),
        );
      }
    }
    for (const label of this.hexLabels) {
      label.setVisible(this.debugFlags.hex);
    }
  }

  private selectedAircraft(): AircraftState | undefined {
    if (this.selectedAircraftId === undefined) {
      return undefined;
    }
    return getAircraft(this.battle, this.selectedAircraftId);
  }

  private playerManeuverOptions(): ManeuverOption[] {
    const aircraft = this.selectedAircraft();
    if (
      aircraft === undefined ||
      aircraft.side !== PLAYER_SIDE ||
      this.executing ||
      aircraft.destroyed ||
      aircraft.disengaged ||
      this.matchFinished()
    ) {
      return [];
    }
    const aircraftType = getAircraftType(aircraft.typeId);
    if (aircraftType === undefined) {
      return [];
    }
    return listManeuverOptions(aircraft, aircraftType.agility, aircraftType.maneuverIds);
  }

  private selectedPreview():
    { definition: ManeuverDefinition; result: ManeuverResult } | undefined {
    const option = this.playerManeuverOptions().find(
      (entry) => entry.definition.id === this.selectedManeuverId && entry.result !== undefined,
    );
    if (option === undefined || option.result === undefined) {
      return undefined;
    }
    return { definition: option.definition, result: option.result };
  }

  private selectManeuver(id: string): void {
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined || aircraft.side !== PLAYER_SIDE || this.executing) {
      return;
    }
    const option = this.playerManeuverOptions().find((entry) => entry.definition.id === id);
    if (option === undefined || option.blocked !== undefined) {
      return;
    }

    if (this.selectedManeuverId === id) {
      this.selectedManeuverId = undefined;
      this.playerOrders = this.playerOrders.filter((item) => item.aircraftId !== aircraft.id);
    } else {
      this.selectedManeuverId = id;
      this.playerOrders = [
        ...this.playerOrders.filter((item) => item.aircraftId !== aircraft.id),
        { aircraftId: aircraft.id, maneuverId: id },
      ];
      this.selectNextUnordered(aircraft.id);
    }
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private selectNextUnordered(currentId: string): void {
    const next = livingAircraft(this.battle, PLAYER_SIDE).find(
      (entry) => entry.id !== currentId && orderFor(this.playerOrders, entry.id) === undefined,
    );
    if (next === undefined) {
      return;
    }
    this.selectedAircraftId = next.id;
    this.selectedHex = { q: next.hex.q, r: next.hex.r };
    this.selectedManeuverId = undefined;
  }

  private drawGhost(): void {
    this.ghostLayer.clear();
    if (this.executing) {
      return;
    }
    for (const aircraft of livingAircraft(this.battle, PLAYER_SIDE)) {
      const order = orderFor(this.playerOrders, aircraft.id);
      if (order === undefined) {
        continue;
      }
      const preview = this.previewFor(aircraft, order.maneuverId);
      if (preview === undefined) {
        continue;
      }
      const selected = aircraft.id === this.selectedAircraftId;
      this.paintGhostPath(aircraft, preview.result, selected, COLORS.ghostFill, COLORS.ghostStroke);
    }
    if (!this.debugFlags.paths) {
      return;
    }
    const plan = planEnemyTurn(this.battle, "central", createAiRng(this.battle), this.aiTuning());
    for (const entry of plan.debug) {
      const aircraft = getAircraft(this.battle, entry.aircraftId);
      if (aircraft === undefined) {
        continue;
      }
      const preview = this.previewFor(aircraft, entry.chosenManeuverId);
      if (preview === undefined) {
        continue;
      }
      this.paintGhostPath(aircraft, preview.result, false, COLORS.ghostAiFill, COLORS.ghostAiStroke);
    }
  }

  private previewFor(
    aircraft: AircraftState,
    maneuverId: string,
  ): { definition: ManeuverDefinition; result: ManeuverResult } | undefined {
    const aircraftType = getAircraftType(aircraft.typeId);
    const definition = getManeuver(maneuverId);
    if (aircraftType === undefined || definition === undefined) {
      return undefined;
    }
    const result = calculateManeuverPath(aircraft, definition, aircraftType.agility);
    if (result === undefined) {
      return undefined;
    }
    return { definition, result };
  }

  private paintGhostPath(
    aircraft: AircraftState,
    result: ManeuverResult,
    selected: boolean,
    fill: number,
    stroke: number,
  ): void {
    paintManeuverPreview(this.ghostLayer, aircraft, result, selected, fill, stroke);
  }

  private fadeGhosts(): Promise<void> {
    const reduced = prefersReducedMotion();
    const duration = reduced ? 0 : PRESENTATION.animation.pathPreviewFade;
    return new Promise((resolve) => {
      this.tweens.add({
        targets: this.ghostLayer,
        alpha: 0,
        duration,
        onComplete: () => {
          this.ghostLayer.clear();
          this.ghostLayer.setAlpha(1);
          resolve();
        },
      });
    });
  }

  private async executeTurn(): Promise<void> {
    if (this.executing || this.matchFinished() || this.scenario === undefined || !hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders)) {
      return;
    }

    this.executing = true;
    document.body.classList.add("phase-executing");
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.updateHud();
    this.audio.play("execute");
    await this.wait(prefersReducedMotion() ? 0 : PRESENTATION.animation.executeTransitionDuration);
    await this.fadeGhosts();

    const result = resolveTurn(
      this.battle,
      this.playerOrders,
      chooseEnemyOrders(this.battle, "central", createAiRng(this.battle), this.aiTuning()),
      createRng(this.battle.seed + this.battle.turn),
      getAircraftCapabilities,
    );

    this.combatEffects?.setSeed(this.battle.seed + this.battle.turn);
    await this.playMoveEvents(result.events);
    this.battle = result.state;
    this.playerOrders = [];
    this.selectedManeuverId = undefined;
    const selected = this.selectedAircraft();
    if (selected !== undefined && !selected.destroyed && !selected.disengaged) {
      this.selectedHex = selected.hex;
    }
    this.executing = false;
    if (!this.cameraUserAdjusted) {
      this.fitCamera();
    }
    this.syncAircraftViews();
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private async playMoveEvents(events: BattleEvent[]): Promise<void> {
    const wrecked = new Set(
      this.battle.aircraft
        .filter((aircraft) => aircraft.destroyed || aircraft.disengaged)
        .map((aircraft) => aircraft.id),
    );
    const movesByStep = new Map<number, Extract<BattleEvent, { type: "move" }>[]>();
    const combatByStep = new Map<number, CombatPlaybackEvent[]>();
    for (const event of events) {
      if (event.type === "move") {
        const group = movesByStep.get(event.stepIndex) ?? [];
        group.push(event);
        movesByStep.set(event.stepIndex, group);
      } else if (isCombatPlaybackEvent(event)) {
        const group = combatByStep.get(event.stepIndex) ?? [];
        group.push(event);
        combatByStep.set(event.stepIndex, group);
      }
    }

    const stepIndexes = [...new Set([...movesByStep.keys(), ...combatByStep.keys()])].sort(
      (a, b) => a - b,
    );
    const tracks = altitudeTracks(this.battle, events);
    for (const [index, stepIndex] of stepIndexes.entries()) {
      this.executionStepText = `Step ${String(index + 1)}/${String(stepIndexes.length)}`;
      this.updateDebugMeta();
      await this.playStep(movesByStep.get(stepIndex) ?? [], tracks);
      await this.playCombat(combatByStep.get(stepIndex) ?? [], wrecked);
    }
    this.executionStepText = "";
    this.updateDebugMeta();
  }

  private playStep(
    moves: Extract<BattleEvent, { type: "move" }>[],
    tracks: ReadonlyMap<string, AltitudeTrack>,
  ): Promise<void> {
    return new Promise((resolve) => {
      if (moves.length === 0) {
        resolve();
        return;
      }

      let remaining = moves.length;
      let settled = false;
      const finish = (): void => {
        remaining -= 1;
        if (remaining <= 0 && !settled) {
          settled = true;
          resolve();
        }
      };

      const reduced = prefersReducedMotion();
      this.nudgeCamera(moves);

      for (const move of moves) {
        const view = this.aircraftViews.get(move.aircraftId);
        const aircraft = getAircraft(this.battle, move.aircraftId);
        if (view === undefined || aircraft === undefined) {
          finish();
          continue;
        }

        const track = tracks.get(move.aircraftId);
        const t = track === undefined ? 1 : (move.stepIndex + 1) / track.steps;
        const fromScale = view.visualScale;
        const toScale =
          track === undefined
            ? spriteScaleForAltitude(move.altitude)
            : interpolateSpriteScale(track.start, track.end, t);
        const fromRot = headingRotation(view.heading);
        const toRot = shortestRotation(fromRot, headingRotation(move.heading));
        const bank = reduced ? 0 : bankForHeadingChange(view.heading, move.heading);
        const to = hexToPixel(move.to, HEX_SIZE);
        const holding = hexEquals(move.from, move.to);
        const altDelta = (track?.end ?? move.altitude) - (track?.start ?? view.lastAltitude);
        let duration = holding
          ? PRESENTATION.animation.movementHoldDuration
          : PRESENTATION.animation.movementStepDuration;
        if (!reduced && altDelta > 0) {
          duration *= PRESENTATION.animation.climbDurationScale;
        } else if (!reduced && altDelta < 0) {
          duration *= PRESENTATION.animation.diveDurationScale;
        }

        const proxy = {
          x: view.container.x,
          y: view.container.y,
          rot: fromRot,
          scale: fromScale,
        };
        this.tweens.add({
          targets: proxy,
          x: to.x,
          y: to.y,
          rot: toRot,
          scale: toScale,
          duration,
          ease: altDelta < 0 ? "Sine.easeIn" : "Sine.easeInOut",
          onUpdate: (tween) => {
            const progress = tween.progress;
            const bankNow = Math.sin(progress * Math.PI) * bank;
            view.container.setPosition(proxy.x, proxy.y);
            view.heading = move.heading;
            applySpriteTransform(view, move.heading, proxy.scale, bankNow);
            view.sprite.setRotation(proxy.rot + bankNow * 0.15);
            const altNow =
              track === undefined ? move.altitude : track.start + (track.end - track.start) * t;
            applyShadowForAltitude(view, altNow);
          },
          onComplete: () => {
            view.lastAltitude = move.altitude;
            applySpriteTransform(view, move.heading, toScale, 0);
            applyShadowForAltitude(view, move.altitude);
            finish();
          },
        });
      }
    });
  }

  private nudgeCamera(moves: Extract<BattleEvent, { type: "move" }>[]): void {
    if (this.cameraUserAdjusted || prefersReducedMotion() || moves.length === 0) {
      return;
    }
    if (!canPan(this.cameras.main.zoom, this.overviewZoom())) {
      return;
    }
    let x = 0;
    let y = 0;
    for (const move of moves) {
      const point = hexToPixel(move.to, HEX_SIZE);
      x += point.x;
      y += point.y;
    }
    x /= moves.length;
    y /= moves.length;
    const cam = this.cameras.main;
    const mid = cam.worldView;
    const cx = (mid.left + mid.right) / 2;
    const cy = (mid.top + mid.bottom) / 2;
    const strength = PRESENTATION.camera.executionFollow;
    cam.centerOn(lerp(cx, x, strength), lerp(cy, y, strength));
  }

  private async playCombat(events: CombatPlaybackEvent[], wrecked: Set<string>): Promise<void> {
    if (events.length === 0) {
      return;
    }

    this.combatEffects?.clear();
    const lines: string[] = [];
    let currentFire: Extract<BattleEvent, { type: "fire" }> | undefined;
    const effects = this.combatEffects;

    for (const event of events) {
      if (event.type === "fire") {
        currentFire = event;
        const fromView = this.aircraftViews.get(event.shooterId);
        const toView = this.aircraftViews.get(event.targetId);
        if (fromView === undefined || toView === undefined || effects === undefined) {
          continue;
        }
        effects.playFire(fromView, toView, event.quality);
        this.audio.play("gun");
        continue;
      }

      if (event.type === "miss" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        const fromView = this.aircraftViews.get(event.shooterId);
        if (toView !== undefined && fromView !== undefined && effects !== undefined) {
          effects.playFire(fromView, toView, event.quality, true);
          effects.playMiss(toView);
        }
        lines.push(`MISS ${event.shooterId} → ${event.targetId}`);
        continue;
      }

      if (event.type === "hit" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        if (toView !== undefined) {
          effects?.playHit(toView);
          flashAircraftHit(this, toView);
          const damaged = getAircraft(this.battle, event.targetId);
          this.smoke?.burst(toView, event.targetId, Math.max(1, smokeSeverity(damaged?.damage, damaged?.destroyed === true)));
          this.audio.play("impact");
        }
        lines.push(`HIT ${event.shooterId} → ${event.targetId}`);
        continue;
      }

      if (event.type === "damage") {
        lines.push(`${event.aircraftId} ${event.component} +${String(event.amount)}`);
        const toView = this.aircraftViews.get(event.aircraftId);
        if (toView !== undefined) {
          effects?.playDamage(toView, event.component);
          this.audio.play("damage");
        }
        continue;
      }

      if (event.type === "destroyed") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          effects?.playDestroyed(view);
          this.audio.play("destroyed");
          this.playDestruction(view, aircraft);
        }
        lines.push(`DESTROYED ${event.aircraftId} (${event.reason})`);
        continue;
      }

      if (event.type === "disengaged") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          paintAircraftView(view, { ...aircraft, disengaged: true }, aircraftCallsign(aircraft, this.battle.aircraft));
        }
        lines.push(`DISENGAGED ${event.aircraftId}`);
      }
    }

    if (this.firingReadoutEl !== null && lines.length > 0) {
      this.firingReadoutEl.textContent = lines.join("\n");
    }

    await this.wait(PRESENTATION.combat.hitFeedbackDuration);
    this.combatEffects?.clear();
  }

  private playDestruction(view: AircraftView, aircraft: AircraftState): void {
    view.destroying = true;
    const reduced = prefersReducedMotion();
    this.tweens.add({
      targets: view.container,
      alpha: 0.22,
      angle: reduced ? 0 : 260,
      y: view.container.y + (reduced ? 0 : 48),
      scale: reduced ? 1 : 0.78,
      duration: PRESENTATION.combat.destroyedAnimationDuration,
      ease: "Sine.easeIn",
      onComplete: () => {
        view.destroying = false;
        view.container.setAngle(0);
        view.container.setScale(1);
        paintAircraftView(view, { ...aircraft, destroyed: true }, aircraftCallsign(aircraft, this.battle.aircraft));
        view.container.setAlpha(0.4);
      },
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.time.delayedCall(ms, resolve);
    });
  }

  private updateAiDebug(): void {
    if (this.debugOverlay === undefined) {
      return;
    }
    if (!this.debugFlags.ai || this.executing || this.matchFinished()) {
      this.debugOverlay.setAiText("");
      return;
    }
    const plan = planEnemyTurn(this.battle, "central", createAiRng(this.battle), this.aiTuning());
    this.debugOverlay.setAiText(formatAiDebug(plan));
  }

  private updateDebugMeta(): void {
    if (this.debugOverlay === undefined) {
      return;
    }
    const lines: string[] = [];
    if (this.debugFlags.seed) {
      lines.push(
        `Seed ${String(this.battle.seed)}  turn ${String(this.battle.turn)}  AI ${String(this.aiDifficulty)} ${AI_DIFFICULTY_LABELS[this.aiDifficulty].name}`,
      );
    }
    if (this.debugFlags.visual) {
      lines.push(`Visual seed ${String(presentationSeed(this.battle.seed))}`);
    }
    if (this.debugFlags.step) {
      lines.push(this.executing ? (this.executionStepText === "" ? "Executing" : this.executionStepText) : "Planning");
    }
    if (this.debugFlags.particles) {
      lines.push(`Smoke puffs ${String(this.smoke?.puffCount() ?? 0)}`);
    }
    this.debugOverlay.setMeta(lines.join("\n"));
  }

  private updateOrderRoster(): void {
    if (this.orderRosterEl === null) {
      return;
    }
    if (this.executing || this.matchFinished()) {
      this.orderRosterEl.textContent = "";
      return;
    }
    const players = this.battle.aircraft.filter((aircraft) => aircraft.side === PLAYER_SIDE);
    const lines = players.map((aircraft) => {
      const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
      const selected = aircraft.id === this.selectedAircraftId ? "  ●" : "";
      if (aircraft.destroyed) {
        return `${callsign} destroyed${selected}`;
      }
      if (aircraft.disengaged) {
        return `${callsign} left the map${selected}`;
      }
      const order = orderFor(this.playerOrders, aircraft.id);
      if (order === undefined) {
        return `${callsign} needs order${selected}`;
      }
      const maneuver = getManeuver(order.maneuverId);
      return `${callsign} ${maneuver?.name ?? order.maneuverId}${selected}`;
    });
    this.orderRosterEl.textContent = lines.join("\n");
  }

  private updateHud(): void {
    const result = evaluateBattle(this.battle, PLAYER_SIDE);
    const finished = this.matchFinished();
    document.body.classList.toggle("phase-executing", this.executing);
    document.body.classList.toggle("match-victory", result.outcome === "victory");
    document.body.classList.toggle("match-defeat", result.outcome === "defeat");
    document.body.classList.toggle("match-draw", result.outcome === "draw");
    this.audio.setEngine(this.scenario !== undefined && !finished, false);

    if (this.turnReadout !== null) {
      const aiName = AI_DIFFICULTY_LABELS[this.aiDifficulty].name;
      this.turnReadout.textContent = this.executing
        ? `Turn ${String(this.battle.turn)}  Executing · ${aiName}`
        : finished
          ? `Turn ${String(this.battle.turn)}  Finished · ${aiName}`
          : `Turn ${String(this.battle.turn)}  Planning · ${aiName}`;
    }
    if (this.phaseChip !== null) {
      const ready = hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders);
      this.phaseChip.textContent = this.executing
        ? "EXECUTING"
        : finished
          ? "FINISHED"
          : ready
            ? "READY"
            : "PLANNING";
    }
    if (this.battleStatusEl !== null) {
      this.battleStatusEl.textContent = battleStatusText(
        result,
        this.executing,
        livingAircraft(this.battle, PLAYER_SIDE),
        this.playerOrders,
        this.battle.aircraft,
      );
    }
    this.updateOrderRoster();
    this.updateAiDebug();
    this.updateDebugMeta();

    if (this.readout !== null) {
      this.readout.textContent =
        this.selectedHex === undefined
          ? "Tap a hex or aircraft"
          : `Hex  q: ${String(this.selectedHex.q)}  r: ${String(this.selectedHex.r)}`;
    }

    if (this.executeBtn !== null) {
      const ready = hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders);
      this.executeBtn.disabled = this.executing || finished || !ready;
      this.executeBtn.textContent = this.executing ? "EXECUTING…" : "EXECUTE";
    }
    if (this.resetBtn !== null) {
      this.resetBtn.disabled = this.executing;
    }
    if (this.changeBattleBtn !== null) {
      this.changeBattleBtn.disabled = this.executing;
    }

    const aircraft = this.selectedAircraft();
    this.updateDock(aircraft);
    this.syncManeuverSelector();
    if (this.aircraftNameEl === null || this.aircraftStatsEl === null) {
      return;
    }
    if (aircraft === undefined) {
      this.aircraftNameEl.textContent = "";
      this.aircraftStatsEl.textContent = "";
      if (this.maneuverPreviewEl !== null) {
        this.maneuverPreviewEl.textContent = "";
      }
      if (this.firingReadoutEl !== null && !this.executing) {
        this.firingReadoutEl.textContent = "";
      }
      return;
    }

    const definition = getAircraftType(aircraft.typeId);
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    this.aircraftNameEl.textContent = `${callsign}  ${definition?.name ?? aircraft.typeId}`;
    renderSelectedStats(this.aircraftStatsEl, aircraft, document.body.dataset.layout === "phone-landscape");

    const preview = this.selectedPreview();
    if (this.maneuverPreviewEl !== null) {
      if (this.executing) {
        this.maneuverPreviewEl.textContent = "Resolving turn…";
      } else if (this.matchFinished()) {
        this.maneuverPreviewEl.textContent = "Match over — RESTART for another round";
      } else if (aircraft.destroyed) {
        this.maneuverPreviewEl.textContent = "Aircraft destroyed";
      } else if (aircraft.disengaged) {
        this.maneuverPreviewEl.textContent = "Aircraft left the map";
      } else if (preview === undefined) {
        this.maneuverPreviewEl.textContent =
          aircraft.side === PLAYER_SIDE ? "Tap a maneuver around the aircraft" : "";
      } else {
        this.maneuverPreviewEl.textContent = renderManeuverPreviewCopy(
          aircraft,
          preview.definition,
          preview.result,
        );
        if (!isOnBattleBoard(preview.result.final.hex, this.battle.columns, this.battle.rows)) {
          this.maneuverPreviewEl.textContent += "\nLeaves the map — disengages";
        }
      }
    }

    if (this.firingReadoutEl !== null && !this.executing) {
      const names = new Map(
        this.battle.aircraft.map((entry) => [
          entry.id,
          `${aircraftCallsign(entry, this.battle.aircraft)} ${getAircraftType(entry.typeId)?.name ?? entry.typeId}`,
        ]),
      );
      this.firingReadoutEl.textContent =
        aircraft.destroyed || aircraft.disengaged
          ? "No longer in action"
          : aircraft.side !== PLAYER_SIDE
            ? ""
            : renderFiringCopy(evaluateFiringOpportunities(aircraft, this.battle.aircraft), names);
    }
  }

  private updateDock(aircraft: AircraftState | undefined): void {
    if (this.dockPrimaryEl === null || this.dockOrderEl === null) {
      return;
    }
    if (aircraft === undefined) {
      this.dockPrimaryEl.textContent = "Tap a Camel";
      this.dockOrderEl.textContent = "Pick a maneuver on the map";
      return;
    }
    const typeName = getAircraftType(aircraft.typeId)?.name ?? aircraft.typeId;
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    this.dockPrimaryEl.textContent = renderDockPrimary(aircraft, callsign, typeName);
    const preview = this.selectedPreview();
    if (this.executing) {
      this.dockOrderEl.textContent = "Resolving turn…";
      return;
    }
    if (this.matchFinished()) {
      this.dockOrderEl.textContent = "Match over — RESTART";
      return;
    }
    this.dockOrderEl.textContent = renderDockOrder(
      preview?.definition.name.toUpperCase(),
      aircraft.side === PLAYER_SIDE ? undefined : "Inspecting opponent",
    );
  }

  private syncManeuverSelector(): void {
    if (this.maneuverSelectorEl === null) {
      return;
    }
    const options = this.playerManeuverOptions();
    const aircraft = this.selectedAircraft();
    if (options.length === 0 || aircraft === undefined) {
      this.lastSelectorKey = "";
      this.maneuverSelectorEl.replaceChildren();
      this.maneuverSelectorEl.hidden = true;
      return;
    }
    const cam = this.cameras.main;
    const world = hexToPixel(aircraft.hex, HEX_SIZE);
    const canvas = this.sys.game.canvas.getBoundingClientRect();
    const origin = worldToScreen(
      world.x,
      world.y,
      cam.scrollX,
      cam.scrollY,
      cam.zoom,
      cam.width,
      cam.height,
      canvas.left + cam.x,
      canvas.top + cam.y,
    );
    const view = this.aircraftViews.get(aircraft.id);
    const radii = maneuverRingRadii(view?.visualScale ?? spriteScaleForAltitude(aircraft.altitude), cam.zoom);
    const layout = layoutManeuverSelector(
      origin,
      options.map((option) => option.definition.id),
      radii.innerRadius,
      radii.outerRadius,
    );
    const key = `${aircraft.id}|${this.selectedManeuverId ?? ""}|${options
      .map((option) => `${option.definition.id}:${option.blocked ?? ""}`)
      .join(",")}|${this.executing ? "1" : "0"}`;
    if (key !== this.lastSelectorKey) {
      this.lastSelectorKey = key;
      renderManeuverSelector(
        this.maneuverSelectorEl,
        options,
        layout,
        this.selectedManeuverId,
        (id) => {
          this.selectManeuver(id);
        },
        this.executing,
      );
      return;
    }
    positionManeuverSelector(this.maneuverSelectorEl, layout);
  }

  private overviewZoom(): number {
    const { width, height } = this.scale;
    if (width <= 0 || height <= 0) {
      return CAMERA_TUNING.minZoom;
    }
    const mode = applyLayoutMode(width, height);
    return fitZoom(width, height, this.bounds, cameraInsets(mode), cameraFitStrategy(mode));
  }

  private zoomCamera(nextZoom: number): void {
    const cam = this.cameras.main;
    const center = viewCenterFromScroll(cam.scrollX, cam.scrollY, cam.width, cam.height);
    cam.setZoom(clampZoom(nextZoom, this.overviewZoom()));
    const scroll = scrollForViewCenter(center.x, center.y, cam.width, cam.height);
    cam.setScroll(scroll.x, scroll.y);
    this.constrainCamera();
  }

  private constrainCamera(): void {
    const cam = this.cameras.main;
    const overview = this.overviewZoom();
    const zoom = clampZoom(cam.zoom, overview);
    cam.setZoom(zoom);
    const { width, height } = this.scale;
    const insets = cameraInsets(applyLayoutMode(width, height));
    if (!canPan(zoom, overview)) {
      const look = cameraLookAt(this.bounds, insets, zoom);
      cam.centerOn(look.x, look.y);
      return;
    }
    const clamped = clampScroll(cam.scrollX, cam.scrollY, zoom, cam.width, cam.height, this.bounds, insets);
    cam.setScroll(clamped.x, clamped.y);
  }

  private fitCamera(): void {
    const { width, height } = this.scale;
    if (width <= 0 || height <= 0) {
      return;
    }

    const insets = cameraInsets(applyLayoutMode(width, height));
    this.cameras.main.setViewport(0, 0, width, height);
    this.cameras.main.removeBounds();
    if (!this.cameraUserAdjusted) {
      const zoom = this.overviewZoom();
      this.cameras.main.setZoom(zoom);
      const look = cameraLookAt(this.bounds, insets, zoom);
      this.cameras.main.centerOn(look.x, look.y);
      return;
    }
    this.constrainCamera();
  }
}

function battleStatusText(
  result: BattleResult,
  executing: boolean,
  livingPlayers: readonly AircraftState[],
  orders: readonly AircraftOrder[],
  roster: readonly AircraftState[],
): string {
  if (executing) {
    return "Executing — aircraft move and fire together";
  }
  if (result.outcome === "victory") {
    return result.enemy === "disengaged"
      ? "Victory — all enemies left the map"
      : "Victory — all enemies destroyed";
  }
  if (result.outcome === "defeat") {
    return result.player === "disengaged"
      ? "Defeat — all Camels left the map"
      : "Defeat — all Camels destroyed";
  }
  if (result.outcome === "draw") {
    return "Draw — both sides are out";
  }
  const ready = livingPlayers.filter((aircraft) => orderFor(orders, aircraft.id) !== undefined).length;
  const needed = livingPlayers.length;
  if (needed === 0) {
    return "Planning";
  }
  if (ready < needed) {
    const waiting = livingPlayers.filter((aircraft) => orderFor(orders, aircraft.id) === undefined);
    const next = waiting[0];
    const label = next === undefined ? "a Camel" : aircraftCallsign(next, roster);
    return needed === 1
      ? "Planning — pick a maneuver, then EXECUTE"
      : `Planning — ${String(ready)}/${String(needed)} ordered. Pick a maneuver for ${label}`;
  }
  return needed === 1
    ? "Planning — pick a maneuver, then EXECUTE"
    : "Planning — both Camels ordered. EXECUTE or tap to change";
}

function isHudPointer(pointer: Input.Pointer): boolean {
  if (document.body.classList.contains("picking-scenario")) {
    return true;
  }
  const event = pointer.event;
  if (!(event instanceof Event)) {
    return false;
  }
  const target = event.target;
  return target instanceof Element && target.closest("button, #hud, #planning-dock, #scenario-picker, #debug-panel, #chrome, #maneuver-selector") !== null;
}

interface AltitudeTrack {
  start: number;
  end: number;
  steps: number;
}

function altitudeTracks(state: BattleState, events: readonly BattleEvent[]): Map<string, AltitudeTrack> {
  const tracks = new Map<string, AltitudeTrack>();
  for (const aircraft of state.aircraft) {
    tracks.set(aircraft.id, { start: aircraft.altitude, end: aircraft.altitude, steps: 0 });
  }
  for (const event of events) {
    if (event.type !== "move") {
      continue;
    }
    const current = tracks.get(event.aircraftId) ?? { start: event.altitude, end: event.altitude, steps: 0 };
    current.end = event.altitude;
    current.steps += 1;
    tracks.set(event.aircraftId, current);
  }
  for (const track of tracks.values()) {
    track.steps = Math.max(1, track.steps);
  }
  return tracks;
}

function pinchDistance(a: Input.Pointer, b: Input.Pointer): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function sourceImage(scene: Scene, key: string): CanvasImageSource | undefined {
  if (!scene.textures.exists(key)) {
    return undefined;
  }
  const image = scene.textures.get(key).getSourceImage();
  if (image instanceof HTMLImageElement || image instanceof HTMLCanvasElement) {
    return image;
  }
  return undefined;
}
