import {
  AI_DIFFICULTY_LABELS,
  chooseDuelMove,
  chooseEnemyOrders,
  duelAiSettings,
  createAiRng,
  formatAiDebug,
  isAiDifficulty,
  planEnemyTurn,
  tuningForDifficulty,
  type AiDifficulty,
} from "@aces/game-ai";
import {
  duelMovableAircraft,
  duelMovesInARow,
  duelNextReplyTargets,
  duelReachHexes,
  duelSideToMove,
  aircraftAt,
  applyDuelMove,
  calculateManeuverPath,
  calculateManeuverQueuePath,
  createDuel,
  createRng,
  duelGunLaneHexes,
  duelMoveOptions,
  evaluateFiringOpportunities,
  evaluateBattle,
  firingArcHexes,
  frontLineRows,
  getAircraft,
  hasCompleteOrders,
  hexEquals,
  isOnBattleBoard,
  isOrderComplete,
  livingAircraft,
  getManeuver,
  oddQOffsetToAxial,
  orderFor,
  orderManeuverCount,
  resolveTurn,
  type AircraftOrder,
  type AircraftState,
  type FireDiscipline,
  type BattleEvent,
  type BattleResult,
  type BattleState,
  type DuelState,
  type Hex,
  type ManeuverDefinition,
  type ManeuverResult,
} from "@aces/game-core";
import { getAircraftCapabilities, getAircraftType, getDuelProfile } from "@aces/game-data";
import { Input, Scene } from "phaser";
import type { GameObjects, Tweens } from "phaser";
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
import { interpolateSpriteScale, spriteScaleForAltitude } from "../altitude-presentation";
import { AudioManager, panForWorldX } from "../audio";
import { CloudShadows } from "../cloud-shadows";
import { drawBattlefield, NML_OVERLAY_TEXTURE, paintNoMansLandOverlay } from "../battlefield";
import {
  actionFrame,
  CAMERA_TUNING,
  cameraLookAt,
  canPan,
  clampScroll,
  clampZoom,
  fitZoom,
  isPanGesture,
  scrollForViewCenter,
  viewCenterFromScroll,
  zoomAt,
} from "../camera-controls";
import { CombatEffects, isCombatPlaybackEvent, type CombatPlaybackEvent } from "../combat-effects";
import { BOARD_COLUMNS, BOARD_ROWS, COLORS, HEX_SIZE, PLAYER_SIDE } from "../config";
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
import {
  formatManeuverQueueSlots,
  renderDockOrder,
  renderDockPrimary,
  renderFiringCopy,
  renderQueuePreviewCopy,
  renderSelectedStats,
} from "../hud-copy";
import { MotionTrail } from "../motion-trail";
import {
  applyChromeCollapsed,
  applyHudCollapsed,
  applyLayoutMode,
  cameraFitStrategy,
  cameraInsets,
  readChromeCollapsed,
  readHudCollapsed,
} from "../layout";
import { maneuverFromSwipe } from "../maneuver-gestures";
import { listManeuverOptions, maneuverSlot, type ManeuverOption } from "../maneuver-options";
import { paintManeuverPreview } from "../maneuver-preview";
import {
  ghostTapRadius,
  GhostChoiceView,
  layoutGhostChoices,
  pickGhostChoice,
  type GhostHint,
} from "../maneuver-ghosts";
import { isTacticallyNearby, pickNearestAircraft } from "../pointer-pick";
import { PRESENTATION, prefersReducedMotion } from "../presentation-tuning";
import {
  createAltitudeDemoBattle,
  createCombatFeelDemoBattle,
  createEmptyBoard,
  createPrototypeBattle,
  isDuelScenario,
  nextBattleSeed,
  type DebugBattleKind,
  type ScenarioKind,
} from "../prototype-battle";
import { smokeSeverity, SmokeSystem } from "../smoke-system";
import { presentationSeed } from "../visual-rng";
import { paintTerrain, terrainScale } from "../terrain-painter";

/** Painted terrain reaches this far past the playable board (fraction of its size). */
const TERRAIN_MARGIN = { x: 0.4, y: 0.55 } as const;
const TERRAIN_FAR_COLOR = 0x4b5232;

/** Pause before each AI move in a duel, so the player can follow whose turn it is. */
const DUEL_AI_THINK_MS = 250;
const DUEL_LANE_COLORS = { player: 0xf2d27a, enemy: 0xe0533f, reach: 0xf09a3e } as const;

export class BattleScene extends Scene {
  private scenario: ScenarioKind | undefined;
  private aiDifficulty: AiDifficulty = 3;
  private battle: BattleState = createEmptyBoard();
  /** Duel ("air chess") rules state; set only in the duel scenario. `battle` mirrors `duel.battle`. */
  private duel: DuelState | undefined;
  private playerOrders: AircraftOrder[] = [];
  private executing = false;
  private boardHexes: Hex[] = createRectangularBoard(BOARD_COLUMNS, BOARD_ROWS);
  private bounds: PixelBounds = boardPixelBounds(this.boardHexes, HEX_SIZE);
  private readonly aircraftViews = new Map<string, AircraftView>();
  private selectedHex: Hex | undefined;
  private selectedAircraftId: string | undefined;
  /** Ghost maneuver choices only while explicitly open for the selected player aircraft. */
  private maneuverPickerOpen = false;
  private terrain!: GameObjects.Graphics;
  private grassLayer: GameObjects.TileSprite | undefined;
  private dirtLayer: GameObjects.TileSprite | undefined;
  private nmlOverlay: GameObjects.Image | undefined;
  /** Canvas-painted terrain (terrain-painter); the tiled layers are only a fallback. */
  private paintedTerrain: GameObjects.Image | undefined;
  private haze!: GameObjects.Graphics;
  private hexHighlight!: GameObjects.Graphics;
  private firingArcLayer!: GameObjects.Graphics;
  private tracerLayer!: GameObjects.Graphics;
  private ghostLayer!: GameObjects.Graphics;
  private trailLayer!: GameObjects.Graphics;
  private motionTrail: MotionTrail | undefined;
  private aircraftHighlight!: GameObjects.Graphics;
  private combatEffects: CombatEffects | undefined;
  private cloudShadows: CloudShadows | undefined;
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
  private ghostChoices: GhostChoiceView | undefined;
  private dockPrimaryEl: HTMLElement | null = null;
  private dockOrderEl: HTMLElement | null = null;
  private undoOrderBtn: HTMLButtonElement | null = null;
  private executeBtn: HTMLButtonElement | null = null;
  private resetBtn: HTMLButtonElement | null = null;
  private changeBattleBtn: HTMLButtonElement | null = null;
  private debugFlags: DebugFlags = emptyDebugFlags();
  private debugOverlay: DebugOverlayHandles | undefined;
  private hexLabels: GameObjects.Text[] = [];
  private cameraUserAdjusted = false;
  /** Player fire discipline per aircraft; persists across turns. */
  private readonly fireDiscipline = new Map<string, FireDiscipline>();
  private fireBtn: HTMLButtonElement | null = null;
  private cameraTween: Tweens.Tween | undefined;
  private panStart: { x: number; y: number; scrollX: number; scrollY: number } | undefined;
  private panning = false;
  private pinch: { distance: number; zoom: number } | undefined;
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
    this.trailLayer = this.add.graphics().setDepth(5.5);
    this.motionTrail = new MotionTrail(this.trailLayer);
    this.tracerLayer = this.add.graphics().setDepth(8);
    this.aircraftHighlight = this.add.graphics().setDepth(4);
    this.combatEffects = new CombatEffects(this, this.tracerLayer);
    this.smoke = new SmokeSystem(this);
    this.cloudShadows = new CloudShadows(this);
    this.readout = document.getElementById("selection-readout");
    this.turnReadout = document.getElementById("turn-readout");
    this.phaseChip = document.getElementById("phase-chip");
    this.aircraftNameEl = document.getElementById("aircraft-name");
    this.aircraftStatsEl = document.getElementById("aircraft-stats");
    this.maneuverPreviewEl = document.getElementById("maneuver-preview");
    this.firingReadoutEl = document.getElementById("firing-readout");
    this.battleStatusEl = document.getElementById("battle-status");
    this.orderRosterEl = document.getElementById("order-roster");
    // The old screen-fixed radial ring is replaced by on-map ghost choices.
    document.getElementById("maneuver-selector")?.setAttribute("hidden", "");
    this.ghostChoices = new GhostChoiceView(this);
    this.dockPrimaryEl = document.getElementById("dock-primary");
    this.dockOrderEl = document.getElementById("dock-order");
    const undoEl = document.getElementById("undo-order-btn");
    this.undoOrderBtn = undoEl instanceof HTMLButtonElement ? undoEl : null;
    const fireEl = document.getElementById("fire-btn");
    this.fireBtn = fireEl instanceof HTMLButtonElement ? fireEl : null;
    if (this.fireBtn !== null) {
      this.fireBtn.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        this.toggleFireDiscipline();
      };
    }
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
    this.bindSoundButton();
    this.bindKeyboard();
    this.bindDebugDemos();
    this.refreshDebugPresentation();

    if (this.undoOrderBtn !== null) {
      this.undoOrderBtn.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        this.undoLastManeuver();
      };
    }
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
    const duelBtn = document.getElementById("scenario-duel-btn");
    if (duelBtn instanceof HTMLButtonElement) {
      duelBtn.onclick = (event) => {
        event.stopPropagation();
        this.startScenario("duel");
      };
    }
    const duel3Btn = document.getElementById("scenario-duel3-btn");
    if (duel3Btn instanceof HTMLButtonElement) {
      duel3Btn.onclick = (event) => {
        event.stopPropagation();
        this.startScenario("duel3");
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
      this.zoomCamera(this.cameras.main.zoom * (1 - dy * CAMERA_TUNING.wheelZoom));
    });

    this.scale.on("resize", () => {
      this.fitCamera();
    });
    this.bootDebugQuery();
  }

  public override update(time: number, delta: number): void {
    this.cloudShadows?.update(delta);
    this.bobAircraft(time);
    this.smoke?.update(
      delta,
      this.aircraftViews,
      (id) => getAircraft(this.battle, id)?.damage,
      new Set(
        this.battle.aircraft
          .filter((aircraft) => aircraft.destroyed)
          .map((aircraft) => aircraft.id),
      ),
    );
    if (this.debugFlags.particles) {
      this.updateDebugMeta();
    }
    this.syncGhostChoices();
    this.ghostChoices?.update(delta);
  }

  /** Gentle lift-and-sway so parked aircraft read as airborne, not as counters. */
  private bobAircraft(time: number): void {
    if (prefersReducedMotion()) {
      return;
    }
    let index = 0;
    for (const [id, view] of this.aircraftViews) {
      index += 1;
      const aircraft = getAircraft(this.battle, id);
      if (view.destroying || aircraft === undefined || aircraft.destroyed || aircraft.disengaged) {
        continue;
      }
      const phase = index * 1.7;
      view.sprite.y = Math.sin(time * 0.0019 + phase) * 1.6;
      view.shadow.setScale(1 + Math.sin(time * 0.0019 + phase) * 0.035);
    }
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
    this.cameras.main.setScroll(
      this.panStart.scrollX - dx / zoom,
      this.panStart.scrollY - dy / zoom,
    );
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
        this.zoomCamera(
          zoomAt(this.cameras.main.zoom, CAMERA_TUNING.buttonZoomFactor, this.overviewZoom()),
        );
      };
    }
    if (zoomOut instanceof HTMLButtonElement) {
      zoomOut.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = true;
        this.zoomCamera(
          zoomAt(this.cameras.main.zoom, 1 / CAMERA_TUNING.buttonZoomFactor, this.overviewZoom()),
        );
      };
    }
    if (zoomFit instanceof HTMLButtonElement) {
      zoomFit.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = false;
        this.fitCamera(true);
      };
    }
  }

  private bindSoundButton(): void {
    const button = document.getElementById("sound-btn");
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }
    const sync = (): void => {
      const on = !this.audio.isMuted;
      button.textContent = on ? "SOUND ON" : "SOUND OFF";
      button.setAttribute("aria-pressed", on ? "true" : "false");
    };
    sync();
    button.onclick = (event) => {
      event.stopPropagation();
      this.audio.setMuted(!this.audio.isMuted);
      void this.unlockAudio();
      sync();
    };
    this.syncSoundButton = sync;
  }

  private syncSoundButton: () => void = () => undefined;

  /** Desktop shortcuts: Enter/Space execute, Backspace/Z undo, M mute, F refit camera. */
  private bindKeyboard(): void {
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (document.body.classList.contains("picking-scenario")) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "enter" || key === " ") {
        if (target instanceof HTMLButtonElement) {
          return;
        }
        event.preventDefault();
        void this.unlockAudio();
        void this.executeTurn();
      } else if (key === "backspace" || key === "z") {
        event.preventDefault();
        void this.unlockAudio();
        this.undoLastManeuver();
      } else if (key === "a") {
        this.toggleFireDiscipline();
      } else if (key === "m") {
        this.audio.setMuted(!this.audio.isMuted);
        void this.unlockAudio();
        this.syncSoundButton();
      } else if (key === "f") {
        this.cameraUserAdjusted = false;
        this.fitCamera(true);
      }
    };
    window.addEventListener("keydown", onKey);
    this.events.once("shutdown", () => {
      window.removeEventListener("keydown", onKey);
    });
  }

  private disciplineFor(aircraftId: string): FireDiscipline {
    return this.fireDiscipline.get(aircraftId) ?? "any";
  }

  private toggleFireDiscipline(): void {
    if (this.duel !== undefined) {
      return;
    }
    const aircraft = this.selectedAircraft();
    if (
      aircraft === undefined ||
      aircraft.side !== PLAYER_SIDE ||
      aircraft.destroyed ||
      aircraft.disengaged ||
      this.executing
    ) {
      return;
    }
    const next: FireDiscipline = this.disciplineFor(aircraft.id) === "any" ? "aimed" : "any";
    this.fireDiscipline.set(aircraft.id, next);
    this.audio.play("ui");
    this.syncFireButton();
  }

  private syncFireButton(): void {
    const button = this.fireBtn;
    if (button === null) {
      return;
    }
    const aircraft = this.selectedAircraft();
    const usable =
      aircraft !== undefined &&
      aircraft.side === PLAYER_SIDE &&
      !aircraft.destroyed &&
      !aircraft.disengaged &&
      !this.executing &&
      !this.matchFinished();
    const aimed = aircraft !== undefined && this.disciplineFor(aircraft.id) === "aimed";
    button.disabled = !usable;
    button.classList.toggle("aimed", aimed);
    button.setAttribute("aria-pressed", aimed ? "true" : "false");
    const mode = button.querySelector("#fire-mode");
    if (mode !== null) {
      mode.textContent = aimed ? "AIMED" : "ALL";
    }
    button.title = aimed
      ? "Aimed: hold snapshots, fire only on good shots (A)"
      : "All: fire at every chance (A)";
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
    document.body.classList.remove(
      "phase-executing",
      "match-victory",
      "match-defeat",
      "match-draw",
    );
    const oneVOneBtn = document.getElementById("scenario-1v1-btn");
    const twoVTwoBtn = document.getElementById("scenario-2v2-btn");
    oneVOneBtn?.classList.toggle("selected", this.scenario === "1v1");
    twoVTwoBtn?.classList.toggle("selected", this.scenario === "2v2");
    document
      .getElementById("scenario-duel-btn")
      ?.classList.toggle("selected", this.scenario === "duel");
    document
      .getElementById("scenario-duel3-btn")
      ?.classList.toggle("selected", this.scenario === "duel3");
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
    // The picker click may never reach the canvas; never let the guard swallow a later real tap.
    window.setTimeout(() => {
      this.suppressBoardSelect = false;
    }, 300);
    document.body.classList.remove("picking-scenario");
    this.loadBattle();
    // The scenario tap is a user gesture: start audio right away instead of on the first board tap.
    void this.unlockAudio();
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
    this.duel =
      isDuelScenario(this.scenario) && this.debugBattle === undefined
        ? createDuel(this.battle, getDuelProfile)
        : undefined;
    if (this.duel !== undefined) {
      this.battle = this.duel.battle;
    }
    document.body.classList.toggle("mode-duel", this.duel !== undefined);
    this.syncBoardGeometry();
    this.playerOrders = [];
    this.fireDiscipline.clear();
    this.maneuverPickerOpen = false;
    this.selectPlayerAircraft();

    this.createAircraftViews();
    this.drawTerrain();
    this.cloudShadows?.rebuild(visualTerrainBounds(this.bounds), this.battle.seed);
    this.cameraUserAdjusted = false;
    this.fitCamera(true);
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
    if (this.duel !== undefined) {
      void this.runDuelAiTurns();
    }
  }

  private selectPlayerAircraft(): void {
    const movable = this.duelPlayerMovableIds();
    const keep =
      this.duel !== undefined &&
      this.selectedAircraftId !== undefined &&
      movable.has(this.selectedAircraftId)
        ? getAircraft(this.battle, this.selectedAircraftId)
        : undefined;
    const player =
      keep ??
      livingAircraft(this.battle, PLAYER_SIDE).find((aircraft) => movable.has(aircraft.id)) ??
      livingAircraft(this.battle, PLAYER_SIDE)[0] ??
      this.battle.aircraft.find((aircraft) => aircraft.side === PLAYER_SIDE);
    this.selectedAircraftId = player?.id;
    this.selectedHex = player === undefined ? undefined : { q: player.hex.q, r: player.hex.r };
    const selected = this.selectedAircraft();
    this.maneuverPickerOpen = selected !== undefined && this.canOpenManeuverPicker(selected);
  }

  private matchFinished(): boolean {
    return (
      this.battle.phase === "finished" ||
      evaluateBattle(this.battle, PLAYER_SIDE).outcome !== "ongoing"
    );
  }

  private selectAt(worldX: number, worldY: number): void {
    if (this.maneuverPickerOpen && this.ghostChoices !== undefined) {
      const ghost = pickGhostChoice(
        this.ghostChoices.current,
        worldX,
        worldY,
        ghostTapRadius(this.cameras.main.zoom),
      );
      if (ghost !== undefined) {
        this.selectManeuver(ghost.id);
        return;
      }
    }
    const nearby = pickNearestAircraft(
      worldX,
      worldY,
      livingAircraft(this.battle),
      this.cameras.main.zoom,
    );
    const tapped = pixelToHex({ x: worldX, y: worldY }, HEX_SIZE);
    if (
      nearby === undefined &&
      !isOnRectangularBoard(tapped, this.battle.columns, this.battle.rows)
    ) {
      return;
    }

    const hitId = nearby?.id ?? aircraftAt(this.battle, tapped)?.id;

    if (hitId !== undefined && hitId === this.selectedAircraftId) {
      const selected = this.selectedAircraft();
      if (selected !== undefined && this.canOpenManeuverPicker(selected)) {
        this.maneuverPickerOpen = true;
      }
      this.drawHexHighlight();
      this.drawFiringArc();
      this.drawAircraftHighlight();
      this.drawGhost();
      this.updateHud();
      return;
    }

    this.selectedAircraftId = hitId;
    const selected = this.selectedAircraft();
    this.selectedHex = selected === undefined ? tapped : { q: selected.hex.q, r: selected.hex.r };
    this.maneuverPickerOpen = selected !== undefined && this.canOpenManeuverPicker(selected);
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private canOpenManeuverPicker(aircraft: AircraftState): boolean {
    return (
      !this.executing &&
      !this.matchFinished() &&
      aircraft.side === PLAYER_SIDE &&
      !aircraft.destroyed &&
      !aircraft.disengaged &&
      (this.duel === undefined || this.duelPlayerMovableIds().has(aircraft.id)) &&
      !isOrderComplete(orderFor(this.playerOrders, aircraft.id), this.maneuversPerTurnFor(aircraft))
    );
  }

  private syncBoardGeometry(): void {
    this.boardHexes = createRectangularBoard(this.battle.columns, this.battle.rows);
    this.bounds = boardPixelBounds(this.boardHexes, HEX_SIZE);
  }

  private drawTerrain(): void {
    const painted = this.paintTerrainCanvas();
    if (!painted) {
      this.paintTerrainTextures();
    }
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
      { columns: this.battle.columns, rows: this.battle.rows },
      painted,
    );
  }

  /** Paint the battlefield into one canvas texture. Returns false if the canvas is unavailable. */
  private paintTerrainCanvas(): boolean {
    const playable = this.bounds;
    const width = playable.maxX - playable.minX;
    const height = playable.maxY - playable.minY;
    const region = {
      minX: playable.minX - width * TERRAIN_MARGIN.x,
      maxX: playable.maxX + width * TERRAIN_MARGIN.x,
      minY: playable.minY - height * TERRAIN_MARGIN.y,
      maxY: playable.maxY + height * TERRAIN_MARGIN.y,
    };
    const scale = terrainScale(region);
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil((region.maxX - region.minX) * scale);
    canvas.height = Math.ceil((region.maxY - region.minY) * scale);
    const ctx = canvas.getContext("2d", { alpha: false });
    if (ctx === null) {
      return false;
    }
    const front = frontLineRows(this.battle.rows);
    paintTerrain(
      ctx,
      region,
      {
        northY: hexToPixel(oddQOffsetToAxial(0, front.northTrench), HEX_SIZE).y,
        southY: hexToPixel(oddQOffsetToAxial(0, front.southTrench), HEX_SIZE).y,
      },
      this.battle.seed,
      scale,
    );
    const key = "tex-terrain-painted";
    this.paintedTerrain?.destroy();
    this.paintedTerrain = undefined;
    if (this.textures.exists(key)) {
      this.textures.remove(key);
    }
    if (this.textures.addCanvas(key, canvas) === null) {
      return false;
    }
    this.paintedTerrain = this.add
      .image((region.minX + region.maxX) / 2, (region.minY + region.maxY) / 2, key)
      .setDisplaySize(region.maxX - region.minX, region.maxY - region.minY)
      .setDepth(0);
    // Beyond the painted area, match its vignetted edge.
    this.cameras.main.setBackgroundColor(TERRAIN_FAR_COLOR);
    this.dirtLayer?.setVisible(false);
    this.grassLayer?.setVisible(false);
    this.nmlOverlay?.destroy();
    this.nmlOverlay = undefined;
    return true;
  }

  private paintTerrainTextures(): void {
    const visual = visualTerrainBounds(this.bounds);
    const width = visual.maxX - visual.minX;
    const height = visual.maxY - visual.minY;
    const cx = (visual.minX + visual.maxX) / 2;
    const cy = (visual.minY + visual.maxY) / 2;
    const front = frontLineRows(this.battle.rows);
    const northY = hexToPixel(oddQOffsetToAxial(0, front.northTrench), HEX_SIZE).y;
    const southY = hexToPixel(oddQOffsetToAxial(0, front.southTrench), HEX_SIZE).y;
    if (this.textures.exists("tex-dirt")) {
      if (this.dirtLayer === undefined) {
        this.dirtLayer = this.add
          .tileSprite(cx, cy, width, height, "tex-dirt")
          .setDepth(0)
          .setAlpha(0.22);
      } else {
        this.dirtLayer.setPosition(cx, cy).setSize(width, height);
      }
    }
    if (this.textures.exists("tex-grass")) {
      if (this.grassLayer === undefined) {
        this.grassLayer = this.add
          .tileSprite(cx, cy, width, height, "tex-grass")
          .setDepth(0.02)
          .setAlpha(0.36);
      } else {
        this.grassLayer.setPosition(cx, cy).setSize(width, height);
      }
    }
    this.rebuildNoMansLandOverlay(visual, northY, southY);
  }

  private rebuildNoMansLandOverlay(visual: PixelBounds, northY: number, southY: number): void {
    const pad =
      PRESENTATION.terrain.trenchWander +
      PRESENTATION.terrain.nmlFeather +
      PRESENTATION.terrain.nmlOvershoot * 1.6;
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
    if (this.duel !== undefined) {
      this.drawDuelLanes();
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
          this.drawHex(
            this.firingArcLayer,
            cell,
            color,
            color,
            1,
            shot.altitudeDelta === 0 ? 0.22 : 0.1,
          );
          continue;
        }
        if (occupant !== undefined && occupant.side !== aircraft.side && !occupant.destroyed) {
          this.drawHex(
            this.firingArcLayer,
            cell,
            COLORS.firingBlocked,
            COLORS.firingBlocked,
            1,
            0.05,
          );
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

  /** Duel: every gun lane is always visible, so the danger zones read like a chess board. */
  private drawDuelLanes(): void {
    this.drawDuelEnemyReach();
    for (const aircraft of livingAircraft(this.battle)) {
      const profile = getDuelProfile(aircraft.typeId);
      if (profile === undefined) {
        continue;
      }
      const color =
        aircraft.side === PLAYER_SIDE ? DUEL_LANE_COLORS.player : DUEL_LANE_COLORS.enemy;
      for (const cell of duelGunLaneHexes(aircraft, profile)) {
        if (!isOnBattleBoard(cell, this.battle.columns, this.battle.rows)) {
          continue;
        }
        const occupant = aircraftAt(this.battle, cell);
        const target =
          occupant !== undefined &&
          occupant.side !== aircraft.side &&
          Math.abs(occupant.altitude - aircraft.altitude) <= 1;
        this.drawHex(this.firingArcLayer, cell, color, color, target ? 2 : 1, target ? 0.3 : 0.12);
      }
    }
  }

  /**
   * On the player's turn, shade every hex the enemy could put a gun lane on with
   * its reply: the "don't end your move here" area. Current lanes stay brighter.
   */
  private drawDuelEnemyReach(): void {
    if (this.duel === undefined || this.duelPlayerMovableIds().size === 0) {
      return;
    }
    const enemySide = PLAYER_SIDE === "allied" ? "central" : "allied";
    for (const cell of duelReachHexes(this.duel, enemySide, getDuelProfile)) {
      if (isOnBattleBoard(cell, this.battle.columns, this.battle.rows)) {
        this.drawHex(
          this.firingArcLayer,
          cell,
          DUEL_LANE_COLORS.reach,
          DUEL_LANE_COLORS.reach,
          0,
          0.09,
        );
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
      const slots = this.maneuversPerTurnFor(aircraft);
      const movedThisRound =
        this.duel !== undefined &&
        aircraft.side === PLAYER_SIDE &&
        this.duel.moved.includes(aircraft.id);
      const complete = isOrderComplete(order, slots) || movedThisRound;
      const lastId = order?.maneuverIds[order.maneuverIds.length - 1];
      paintAircraftView(view, aircraft, aircraftCallsign(aircraft, this.battle.aircraft), {
        selected: aircraft.id === this.selectedAircraftId && !this.executing,
        ordered: aircraft.side === PLAYER_SIDE && complete && !this.executing,
        orderIcon:
          aircraft.side !== PLAYER_SIDE || order === undefined || lastId === undefined
            ? undefined
            : complete
              ? maneuverSlot(lastId).icon
              : `${String(orderManeuverCount(order))}/${String(slots)}`,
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
      });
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

  /** Agility and maneuver list for the current mode (duel profiles differ from the classic set). */
  private maneuverRulesFor(
    aircraft: AircraftState,
  ): { agility: number; maneuverIds: readonly string[] } | undefined {
    if (this.duel !== undefined) {
      return getDuelProfile(aircraft.typeId);
    }
    return getAircraftType(aircraft.typeId);
  }

  private maneuversPerTurnFor(aircraft: AircraftState): number {
    if (this.duel !== undefined) {
      return 1;
    }
    return Math.max(1, getAircraftCapabilities(aircraft.typeId)?.maneuversPerTurn ?? 1);
  }

  private poseAfterQueue(
    aircraft: AircraftState,
    maneuverIds: readonly string[],
  ): AircraftState | undefined {
    if (maneuverIds.length === 0) {
      return aircraft;
    }
    const aircraftType = this.maneuverRulesFor(aircraft);
    if (aircraftType === undefined) {
      return undefined;
    }
    const path = calculateManeuverQueuePath(
      aircraft,
      maneuverIds,
      aircraftType.agility,
      aircraftType.maneuverIds,
    );
    if (path === undefined) {
      return undefined;
    }
    return {
      ...aircraft,
      hex: { q: path.final.hex.q, r: path.final.hex.r },
      heading: path.final.heading,
      altitude: path.final.altitude,
      energy: path.final.energy,
    };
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
    const aircraftType = this.maneuverRulesFor(aircraft);
    if (aircraftType === undefined) {
      return [];
    }
    const slots = this.maneuversPerTurnFor(aircraft);
    const queued = orderFor(this.playerOrders, aircraft.id)?.maneuverIds ?? [];
    if (queued.length >= slots) {
      return [];
    }
    const pose = this.poseAfterQueue(aircraft, queued);
    if (pose === undefined) {
      return [];
    }
    const allowedIds =
      this.duel === undefined
        ? aircraftType.maneuverIds
        : duelMoveOptions(this.duel, aircraft.id, getDuelProfile).map(
            (option) => option.maneuverId,
          );
    return listManeuverOptions(pose, aircraftType.agility, allowedIds);
  }

  private selectedQueuePreview():
    { maneuverIds: readonly string[]; result: ManeuverResult } | undefined {
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined || aircraft.side !== PLAYER_SIDE) {
      return undefined;
    }
    const order = orderFor(this.playerOrders, aircraft.id);
    if (order === undefined || order.maneuverIds.length === 0) {
      return undefined;
    }
    const aircraftType = this.maneuverRulesFor(aircraft);
    if (aircraftType === undefined) {
      return undefined;
    }
    const result = calculateManeuverQueuePath(
      aircraft,
      order.maneuverIds,
      aircraftType.agility,
      aircraftType.maneuverIds,
    );
    if (result === undefined) {
      return undefined;
    }
    return { maneuverIds: order.maneuverIds, result };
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

    const slots = this.maneuversPerTurnFor(aircraft);
    const existing = orderFor(this.playerOrders, aircraft.id)?.maneuverIds ?? [];
    if (existing.length >= slots) {
      return;
    }
    const nextIds = [...existing, id];
    this.playerOrders = [
      // Air chess flies one aircraft per move: picking for another Camel replaces the pick.
      ...this.playerOrders.filter(
        (item) => this.duel === undefined && item.aircraftId !== aircraft.id,
      ),
      { aircraftId: aircraft.id, maneuverIds: nextIds },
    ];
    this.audio.play("ui");
    // Keep the ring open at the end of the queued path so the next slot is one tap away.
    if (this.duel !== undefined) {
      this.maneuverPickerOpen = false;
    } else if (nextIds.length >= slots) {
      this.selectNextUnordered(aircraft.id);
    } else {
      this.maneuverPickerOpen = true;
    }
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private undoLastManeuver(): void {
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined || aircraft.side !== PLAYER_SIDE || this.executing) {
      return;
    }
    const order = orderFor(this.playerOrders, aircraft.id);
    if (order === undefined || order.maneuverIds.length === 0) {
      return;
    }
    const nextIds = order.maneuverIds.slice(0, -1);
    this.audio.play("undo");
    if (nextIds.length === 0) {
      this.playerOrders = this.playerOrders.filter((item) => item.aircraftId !== aircraft.id);
    } else {
      this.playerOrders = [
        ...this.playerOrders.filter((item) => item.aircraftId !== aircraft.id),
        { aircraftId: aircraft.id, maneuverIds: nextIds },
      ];
    }
    this.maneuverPickerOpen = this.canOpenManeuverPicker(aircraft);
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private selectNextUnordered(currentId: string): void {
    const next = livingAircraft(this.battle, PLAYER_SIDE).find((entry) => {
      if (entry.id === currentId) {
        return false;
      }
      return !isOrderComplete(
        orderFor(this.playerOrders, entry.id),
        this.maneuversPerTurnFor(entry),
      );
    });
    this.maneuverPickerOpen = false;
    if (next === undefined) {
      return;
    }
    this.selectedAircraftId = next.id;
    this.selectedHex = { q: next.hex.q, r: next.hex.r };
    this.maneuverPickerOpen = this.canOpenManeuverPicker(next);
  }

  private drawGhost(): void {
    this.ghostLayer.clear();
    if (this.executing) {
      return;
    }
    for (const aircraft of livingAircraft(this.battle, PLAYER_SIDE)) {
      const order = orderFor(this.playerOrders, aircraft.id);
      if (order === undefined || order.maneuverIds.length === 0) {
        continue;
      }
      this.paintQueuedGhost(
        aircraft,
        order.maneuverIds,
        aircraft.id === this.selectedAircraftId,
        COLORS.ghostFill,
        COLORS.ghostStroke,
      );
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
      const previewIds = entry.chosenManeuverIds;
      if (previewIds.length > 1) {
        this.paintQueuedGhost(
          aircraft,
          previewIds,
          false,
          COLORS.ghostAiFill,
          COLORS.ghostAiStroke,
        );
        continue;
      }
      const preview = this.previewFor(aircraft, entry.chosenManeuverId);
      if (preview === undefined) {
        continue;
      }
      this.paintGhostPath(
        aircraft,
        preview.result,
        false,
        COLORS.ghostAiFill,
        COLORS.ghostAiStroke,
      );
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

  private paintQueuedGhost(
    aircraft: AircraftState,
    maneuverIds: readonly string[],
    selected: boolean,
    fill: number,
    stroke: number,
  ): void {
    const aircraftType = getAircraftType(aircraft.typeId);
    if (aircraftType === undefined || maneuverIds.length === 0) {
      return;
    }
    let pose: AircraftState = aircraft;
    const total = maneuverIds.length;
    for (let i = 0; i < total; i += 1) {
      const id = maneuverIds[i];
      if (id === undefined) {
        return;
      }
      const definition = getManeuver(id);
      if (definition === undefined) {
        return;
      }
      const segment = calculateManeuverPath(pose, definition, aircraftType.agility);
      if (segment === undefined) {
        return;
      }
      const opacity = selected ? 0.4 + (0.6 * (i + 1)) / total : 0.22 + (0.4 * (i + 1)) / total;
      paintManeuverPreview(this.ghostLayer, pose, segment, selected, fill, stroke, {
        opacityScale: opacity,
        showAircraftGhost: i === total - 1,
      });
      pose = {
        ...pose,
        hex: { q: segment.final.hex.q, r: segment.final.hex.r },
        heading: segment.final.heading,
        altitude: segment.final.altitude,
        energy: segment.final.energy,
      };
    }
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
    if (this.duel !== undefined) {
      await this.executeDuelMove();
      return;
    }
    if (
      this.executing ||
      this.matchFinished() ||
      this.scenario === undefined ||
      !hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders, getAircraftCapabilities)
    ) {
      return;
    }

    this.executing = true;
    this.maneuverPickerOpen = false;
    document.body.classList.add("phase-executing");
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.updateHud();
    this.audio.play("execute");
    this.audio.setEngineThrottle(1);
    this.motionTrail?.clear();
    await this.wait(prefersReducedMotion() ? 0 : PRESENTATION.animation.executeTransitionDuration);
    await this.fadeGhosts();

    const result = resolveTurn(
      this.battle,
      this.playerOrders.map((order) => ({
        ...order,
        fireDiscipline: this.disciplineFor(order.aircraftId),
      })),
      chooseEnemyOrders(this.battle, "central", createAiRng(this.battle), this.aiTuning()),
      createRng(this.battle.seed + this.battle.turn),
      getAircraftCapabilities,
    );

    this.combatEffects?.setSeed(this.battle.seed + this.battle.turn);
    await this.playMoveEvents(result.events);
    this.motionTrail?.clear();
    this.battle = result.state;
    this.playerOrders = [];
    this.maneuverPickerOpen = false;
    const selected = this.selectedAircraft();
    if (selected !== undefined && !selected.destroyed && !selected.disengaged) {
      this.selectedHex = selected.hex;
    }
    this.executing = false;
    this.audio.setEngineThrottle(0);
    const nextUp = this.selectedAircraft();
    if (nextUp === undefined || !this.canOpenManeuverPicker(nextUp)) {
      this.selectPlayerAircraft();
    } else {
      this.maneuverPickerOpen = true;
    }
    this.syncAircraftViews();
    if (!this.cameraUserAdjusted) {
      this.fitCamera(true);
    }
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  /** Duel: commit the player's queued move, then let the AI answer until it is the player's move again. */
  private async executeDuelMove(): Promise<void> {
    const duel = this.duel;
    if (duel === undefined || this.executing || this.matchFinished()) {
      return;
    }
    const pending = this.pendingDuelOrder();
    if (pending === undefined) {
      return;
    }
    const { aircraftId: activeId, maneuverId } = pending;
    await this.beginDuelPlayback();
    await this.playDuelMove(activeId, maneuverId);
    await this.playDuelAiMoves();
    this.endDuelPlayback();
  }

  /** Duel: the AI may hold the first move of a round (or the whole round start). */
  private async runDuelAiTurns(): Promise<void> {
    if (this.executing || !this.duelAiToMove()) {
      return;
    }
    await this.beginDuelPlayback();
    await this.wait(prefersReducedMotion() ? 0 : PRESENTATION.animation.executeTransitionDuration);
    await this.playDuelAiMoves();
    this.endDuelPlayback();
  }

  private duelAiToMove(): boolean {
    if (this.duel === undefined) {
      return false;
    }
    const side = duelSideToMove(this.duel);
    return side !== undefined && side !== PLAYER_SIDE;
  }

  /** Player aircraft that may fly the next move (empty while the AI is to move). */
  private duelPlayerMovableIds(): Set<string> {
    if (this.duel === undefined || duelSideToMove(this.duel) !== PLAYER_SIDE) {
      return new Set();
    }
    return new Set(duelMovableAircraft(this.duel).map((aircraft) => aircraft.id));
  }

  /** The player's picked move, if it belongs to an aircraft allowed to move now. */
  private pendingDuelOrder(): { aircraftId: string; maneuverId: string } | undefined {
    const movable = this.duelPlayerMovableIds();
    for (const order of this.playerOrders) {
      const maneuverId = order.maneuverIds[0];
      if (movable.has(order.aircraftId) && maneuverId !== undefined) {
        return { aircraftId: order.aircraftId, maneuverId };
      }
    }
    return undefined;
  }

  /** Moves the AI makes in a row in the current playback (more than 1 when it outnumbers the player). */
  private duelAiBurst = 0;

  private async playDuelAiMoves(): Promise<void> {
    this.duelAiBurst =
      this.duel !== undefined && this.duelAiToMove() ? duelMovesInARow(this.duel) : 0;
    this.updateHud();
    while (this.duel !== undefined && this.duelAiToMove()) {
      const duel = this.duel;
      const choice = chooseDuelMove(
        duel,
        getDuelProfile,
        duelAiSettings(this.aiDifficulty),
        createRng(duel.battle.seed + duel.round * 101 + duel.moved.length),
      );
      if (choice === undefined) {
        return;
      }
      await this.wait(prefersReducedMotion() ? 0 : DUEL_AI_THINK_MS);
      await this.playDuelMove(choice.aircraftId, choice.maneuverId);
    }
  }

  private async playDuelMove(aircraftId: string, maneuverId: string): Promise<void> {
    const duel = this.duel;
    if (duel === undefined) {
      return;
    }
    const result = applyDuelMove(duel, aircraftId, maneuverId, getDuelProfile);
    this.combatEffects?.setSeed(duel.battle.seed + duel.round * 7 + duel.moved.length);
    await this.playMoveEvents(result.events);
    this.motionTrail?.clear();
    this.duel = result.state;
    this.battle = result.state.battle;
    this.syncAircraftViews();
    this.updateHud();
  }

  private async beginDuelPlayback(): Promise<void> {
    this.executing = true;
    this.maneuverPickerOpen = false;
    document.body.classList.add("phase-executing");
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.updateHud();
    this.audio.play("execute");
    this.audio.setEngineThrottle(1);
    this.motionTrail?.clear();
    await this.fadeGhosts();
  }

  private endDuelPlayback(): void {
    this.playerOrders = [];
    this.executing = false;
    this.audio.setEngineThrottle(0);
    this.selectPlayerAircraft();
    this.syncAircraftViews();
    if (!this.cameraUserAdjusted) {
      this.fitCamera(true);
    }
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  /**
   * Duel ghost hint: does this move shoot, end in an enemy lane, or both? And if
   * it is safe right now, can the enemy fire on this aircraft with its reply?
   */
  private duelHintFor(aircraftId: string, maneuverId: string): GhostHint | undefined {
    if (this.duel === undefined) {
      return undefined;
    }
    try {
      const { state, events } = applyDuelMove(this.duel, aircraftId, maneuverId, getDuelProfile);
      const shoots = events.some(
        (event) => event.type === "fire" && event.shooterId === aircraftId,
      );
      const shotAt = events.some((event) => event.type === "fire" && event.targetId === aircraftId);
      if (shotAt) {
        return shoots ? "trade" : "danger";
      }
      const mover = getAircraft(state.battle, aircraftId);
      // The enemy's next turn, whenever it comes: right after this move, or after
      // the player's remaining Camels when the enemy has already flown everything.
      // Covers every enemy aircraft that may fly then, so a run of enemy moves is included.
      const threatened =
        mover !== undefined &&
        !mover.destroyed &&
        !mover.disengaged &&
        duelNextReplyTargets(state, PLAYER_SIDE, getDuelProfile).has(aircraftId);
      if (shoots) {
        return threatened ? "shoot-threat" : "shoot";
      }
      return threatened ? "threat" : undefined;
    } catch {
      return undefined;
    }
  }

  private ordersReady(): boolean {
    if (this.duel !== undefined) {
      return this.pendingDuelOrder() !== undefined;
    }
    return hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders, getAircraftCapabilities);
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
    let fromRest = true;
    for (const [index, stepIndex] of stepIndexes.entries()) {
      this.executionStepText = `Step ${String(index + 1)}/${String(stepIndexes.length)}`;
      this.updateDebugMeta();
      const combat = combatByStep.get(stepIndex) ?? [];
      const toRest = combat.length > 0 || index === stepIndexes.length - 1;
      await this.playStep(movesByStep.get(stepIndex) ?? [], tracks, stepEase(fromRest, toRest));
      await this.playCombat(combat, wrecked);
      fromRest = toRest;
    }
    this.executionStepText = "";
    this.updateDebugMeta();
  }

  private playStep(
    moves: Extract<BattleEvent, { type: "move" }>[],
    tracks: ReadonlyMap<string, AltitudeTrack>,
    ease: string,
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
      // One shared duration per step keeps every aircraft in lockstep, so chained
      // steps flow without anyone idling while a slower tween finishes.
      const duration = moves.some((move) => !hexEquals(move.from, move.to))
        ? PRESENTATION.animation.movementStepDuration
        : PRESENTATION.animation.movementHoldDuration;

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
          ease,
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
            if (!reduced && !holding && this.motionTrail !== undefined) {
              this.motionTrail.push(move.aircraftId, proxy.x, proxy.y);
              this.motionTrail.redraw();
            }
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
    if (this.cameraUserAdjusted || moves.length === 0) {
      return;
    }
    // Follow the whole fight: current positions plus where everyone ends this step.
    const destinations = moves.map((move) => hexToPixel(move.to, HEX_SIZE));
    this.frameAction(this.actionPoints(destinations), PRESENTATION.animation.movementStepDuration);
  }

  private actionPoints(
    extra: readonly { x: number; y: number }[] = [],
  ): { x: number; y: number }[] {
    const points = livingAircraft(this.battle).map((aircraft) => {
      const view = this.aircraftViews.get(aircraft.id);
      return view === undefined
        ? hexToPixel(aircraft.hex, HEX_SIZE)
        : { x: view.container.x, y: view.container.y };
    });
    return [...points, ...extra];
  }

  /** Smoothly zoom and pan so the given world points sit inside the usable view. */
  private frameAction(points: readonly { x: number; y: number }[], duration: number): void {
    const { width, height } = this.scale;
    if (width <= 0 || height <= 0) {
      return;
    }
    const insets = cameraInsets(applyLayoutMode(width, height));
    const frame = actionFrame(points, width, height, insets, this.overviewZoom());
    if (frame === undefined) {
      return;
    }
    const cam = this.cameras.main;
    const apply = (zoom: number, x: number, y: number): void => {
      cam.setZoom(zoom);
      cam.centerOn(x, y);
      this.constrainCamera();
    };
    this.cameraTween?.stop();
    this.cameraTween = undefined;
    if (duration <= 0 || prefersReducedMotion()) {
      apply(frame.zoom, frame.x, frame.y);
      return;
    }
    const start = viewCenterFromScroll(cam.scrollX, cam.scrollY, cam.width, cam.height);
    const proxy = { zoom: cam.zoom, x: start.x, y: start.y };
    this.cameraTween = this.tweens.add({
      targets: proxy,
      zoom: frame.zoom,
      x: frame.x,
      y: frame.y,
      duration,
      ease: "Sine.easeInOut",
      onUpdate: () => {
        apply(proxy.zoom, proxy.x, proxy.y);
      },
      onComplete: () => {
        this.cameraTween = undefined;
      },
    });
  }

  private async playCombat(events: CombatPlaybackEvent[], wrecked: Set<string>): Promise<void> {
    if (events.length === 0) {
      return;
    }

    this.combatEffects?.clear();
    const lines: string[] = [];
    let currentFire: Extract<BattleEvent, { type: "fire" }> | undefined;
    const effects = this.combatEffects;
    const reduced = prefersReducedMotion();

    for (const event of events) {
      if (event.type === "fire") {
        currentFire = event;
        const fromView = this.aircraftViews.get(event.shooterId);
        const toView = this.aircraftViews.get(event.targetId);
        if (fromView === undefined || toView === undefined || effects === undefined) {
          continue;
        }
        effects.playFire(fromView, toView, event.quality);
        this.audio.play("gun", {
          pan: this.panAt(fromView.container.x),
          intensity: shotIntensity(event.quality),
        });
        await this.wait(reduced ? 0 : PRESENTATION.combat.fireBurstDuration);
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
        await this.wait(reduced ? 0 : PRESENTATION.combat.hitFeedbackDuration * 0.6);
        continue;
      }

      if (event.type === "hit" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        if (toView !== undefined) {
          effects?.playHit(toView, currentFire.quality);
          flashAircraftHit(this, toView);
          const damaged = getAircraft(this.battle, event.targetId);
          this.smoke?.burst(
            toView,
            event.targetId,
            Math.max(2, smokeSeverity(damaged?.damage, damaged?.destroyed === true) + 1),
          );
          this.audio.play("impact", {
            pan: this.panAt(toView.container.x),
            intensity: shotIntensity(currentFire.quality),
          });
          this.shakeForShot(currentFire.quality);
        }
        lines.push(`HIT ${event.shooterId} → ${event.targetId}`);
        await this.wait(reduced ? 0 : PRESENTATION.combat.hitFeedbackDuration);
        continue;
      }

      if (event.type === "damage") {
        lines.push(`${event.aircraftId} ${event.component} +${String(event.amount)}`);
        const toView = this.aircraftViews.get(event.aircraftId);
        const live = getAircraft(this.battle, event.aircraftId);
        if (toView !== undefined) {
          effects?.playDamage(toView, event.component, event.amount);
          this.audio.play("damage", { pan: this.panAt(toView.container.x) });
          if (live !== undefined) {
            paintAircraftView(
              toView,
              { ...live, damage: event.total },
              aircraftCallsign(live, this.battle.aircraft),
            );
            this.smoke?.burst(
              toView,
              event.aircraftId,
              Math.max(
                1,
                smokeSeverity(event.total, false) + (event.component === "engine" ? 1 : 0),
              ),
            );
          }
        }
        await this.wait(reduced ? 0 : PRESENTATION.combat.damageFeedbackDuration);
        continue;
      }

      if (event.type === "destroyed") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          effects?.playDestroyed(view);
          this.audio.play("destroyed", { pan: this.panAt(view.container.x) });
          this.shakeForShot("excellent");
          this.playDestruction(view, aircraft);
        }
        lines.push(`DESTROYED ${event.aircraftId} (${event.reason})`);
        await this.wait(reduced ? 0 : PRESENTATION.combat.destroyedAnimationDuration * 0.45);
        continue;
      }

      if (event.type === "disengaged") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          paintAircraftView(
            view,
            { ...aircraft, disengaged: true },
            aircraftCallsign(aircraft, this.battle.aircraft),
          );
        }
        lines.push(`DISENGAGED ${event.aircraftId}`);
      }
    }

    if (this.firingReadoutEl !== null && lines.length > 0) {
      this.firingReadoutEl.textContent = lines.join("\n");
    }

    await this.wait(reduced ? 0 : 120);
    this.combatEffects?.clear();
  }

  private shakeForShot(quality: "snapshot" | "good" | "excellent"): void {
    if (prefersReducedMotion()) {
      return;
    }
    const intensity =
      quality === "excellent"
        ? PRESENTATION.combat.cameraShakeExcellent
        : PRESENTATION.combat.cameraShakeHit;
    this.cameras.main.shake(140, intensity);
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
        paintAircraftView(
          view,
          { ...aircraft, destroyed: true },
          aircraftCallsign(aircraft, this.battle.aircraft),
        );
        view.container.setAlpha(0.4);
      },
    });
  }

  private panAt(worldX: number): number {
    const view = this.cameras.main.worldView;
    return panForWorldX(worldX, view.left, view.right);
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
    if (!this.debugFlags.ai || this.executing || this.matchFinished() || this.duel !== undefined) {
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
      lines.push(
        this.executing
          ? this.executionStepText === ""
            ? "Executing"
            : this.executionStepText
          : "Planning",
      );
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
      const slots = this.maneuversPerTurnFor(aircraft);
      if (order === undefined || order.maneuverIds.length === 0) {
        return `${callsign} needs order${selected}`;
      }
      const names = order.maneuverIds.map((id) => getManeuver(id)?.name ?? id).join(" → ");
      const progress = isOrderComplete(order, slots)
        ? names
        : `${names} (${String(order.maneuverIds.length)}/${String(slots)})`;
      return `${callsign} ${progress}${selected}`;
    });
    this.orderRosterEl.textContent = lines.join("\n");
  }

  private playerEngineDamaged(): boolean {
    return this.battle.aircraft.some(
      (aircraft) =>
        aircraft.side === PLAYER_SIDE &&
        !aircraft.destroyed &&
        !aircraft.disengaged &&
        (aircraft.damage.engine ?? 0) > 0,
    );
  }

  private updateHud(): void {
    this.syncFireButton();
    const result = evaluateBattle(this.battle, PLAYER_SIDE);
    const finished = this.matchFinished();
    document.body.classList.toggle("phase-executing", this.executing);
    document.body.classList.toggle("match-victory", result.outcome === "victory");
    document.body.classList.toggle("match-defeat", result.outcome === "defeat");
    document.body.classList.toggle("match-draw", result.outcome === "draw");
    this.audio.setEngine(this.scenario !== undefined && !finished, this.playerEngineDamaged());

    if (this.turnReadout !== null) {
      const aiName = AI_DIFFICULTY_LABELS[this.aiDifficulty].name;
      this.turnReadout.textContent = this.executing
        ? `Turn ${String(this.battle.turn)}  Executing · ${aiName}`
        : finished
          ? `Turn ${String(this.battle.turn)}  Finished · ${aiName}`
          : `Turn ${String(this.battle.turn)}  Planning · ${aiName}`;
    }
    if (this.phaseChip !== null) {
      const ready = this.ordersReady();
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
      const ready = this.ordersReady();
      this.executeBtn.disabled = this.executing || finished || !ready;
      this.executeBtn.textContent = this.executing ? "EXECUTING…" : "EXECUTE";
    }
    if (this.undoOrderBtn !== null) {
      const selected = this.selectedAircraft();
      const queued =
        selected !== undefined && selected.side === PLAYER_SIDE
          ? orderManeuverCount(orderFor(this.playerOrders, selected.id))
          : 0;
      this.undoOrderBtn.disabled = this.executing || finished || queued === 0;
    }
    if (this.resetBtn !== null) {
      this.resetBtn.disabled = this.executing;
    }
    if (this.changeBattleBtn !== null) {
      this.changeBattleBtn.disabled = this.executing;
    }

    const aircraft = this.selectedAircraft();
    this.updateDock(aircraft);
    this.syncGhostChoices();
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
    renderSelectedStats(
      this.aircraftStatsEl,
      aircraft,
      document.body.dataset.layout === "phone-landscape",
    );

    const preview = this.selectedQueuePreview();
    if (this.maneuverPreviewEl !== null) {
      if (this.executing) {
        this.maneuverPreviewEl.textContent = "Resolving turn…";
      } else if (this.matchFinished()) {
        this.maneuverPreviewEl.textContent = "Match over — RESTART for another round";
      } else if (aircraft.destroyed) {
        this.maneuverPreviewEl.textContent = "Aircraft destroyed";
      } else if (aircraft.disengaged) {
        this.maneuverPreviewEl.textContent = "Aircraft left the map";
      } else if (preview === undefined && this.duel !== undefined) {
        this.maneuverPreviewEl.textContent =
          aircraft.side === PLAYER_SIDE
            ? `Round ${String(this.duel.round)}: ${this.duelPlayerMovableIds().size > 1 ? "tap any Camel that has not flown yet, then " : ""}tap a ghost plane, then EXECUTE. Green ✛ = you fire, red ! = you are fired on, amber ⚠ = the enemy can fire on you with its reply (orange shade = where its guns can reach next).`
            : "";
      } else if (preview === undefined) {
        this.maneuverPreviewEl.textContent =
          aircraft.side === PLAYER_SIDE
            ? this.maneuverPickerOpen
              ? `Tap a ghost plane to pick the next maneuver (${String(this.maneuversPerTurnFor(aircraft))} this turn)`
              : `Tap your aircraft to show maneuvers (${String(this.maneuversPerTurnFor(aircraft))} this turn)`
            : "";
      } else {
        this.maneuverPreviewEl.textContent = renderQueuePreviewCopy(
          aircraft,
          preview.maneuverIds,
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
      this.dockOrderEl.textContent = "Tap aircraft to choose maneuvers";
      return;
    }
    const typeName = getAircraftType(aircraft.typeId)?.name ?? aircraft.typeId;
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    if (this.duel !== undefined) {
      this.updateDuelDock(aircraft, callsign, typeName);
      return;
    }
    this.dockPrimaryEl.textContent = renderDockPrimary(aircraft, callsign, typeName);
    if (this.executing) {
      this.dockOrderEl.textContent = "Resolving turn…";
      return;
    }
    if (this.matchFinished()) {
      this.dockOrderEl.textContent = "Match over — RESTART";
      return;
    }
    if (aircraft.side !== PLAYER_SIDE) {
      this.dockOrderEl.textContent = renderDockOrder(undefined, "Inspecting opponent");
      return;
    }
    const slots = this.maneuversPerTurnFor(aircraft);
    const ids = orderFor(this.playerOrders, aircraft.id)?.maneuverIds ?? [];
    this.dockOrderEl.textContent = renderDockOrder(formatManeuverQueueSlots(ids, slots), undefined);
  }

  private updateDuelDock(aircraft: AircraftState, callsign: string, typeName: string): void {
    const duel = this.duel;
    if (duel === undefined || this.dockPrimaryEl === null || this.dockOrderEl === null) {
      return;
    }
    const max = getDuelProfile(aircraft.typeId)?.hitPoints ?? 0;
    const left = duel.hits[aircraft.id] ?? 0;
    const hearts = "♥".repeat(left) + "♡".repeat(Math.max(0, max - left));
    this.dockPrimaryEl.textContent = [
      callsign,
      typeName,
      `ALT ${String(aircraft.altitude)}`,
      hearts,
    ].join("  ·  ");
    if (this.matchFinished()) {
      this.dockOrderEl.textContent = "Match over — RESTART";
      return;
    }
    const movable = this.duelPlayerMovableIds();
    if (movable.size === 0) {
      this.dockOrderEl.textContent =
        this.duelAiBurst > 1
          ? `Enemy flies ${String(this.duelAiBurst)} aircraft in a row: all your Camels have flown this round`
          : "Enemy is moving…";
      return;
    }
    const pending = this.pendingDuelOrder();
    if (pending !== undefined) {
      const flyer = getAircraft(this.battle, pending.aircraftId);
      const who = flyer === undefined ? "" : `${aircraftCallsign(flyer, this.battle.aircraft)}: `;
      this.dockOrderEl.textContent = `${who}${getManeuver(pending.maneuverId)?.name ?? pending.maneuverId} · EXECUTE to fly it`;
      return;
    }
    const round = `Your move · round ${String(duel.round)}`;
    if (aircraft.side === PLAYER_SIDE && duel.moved.includes(aircraft.id)) {
      this.dockOrderEl.textContent = `${round} · ${callsign} has flown this round, tap another Camel`;
      return;
    }
    const inARow = duelMovesInARow(duel);
    this.dockOrderEl.textContent =
      inARow > 1
        ? `${round} · the enemy has flown everything: fly your ${String(inARow)} Camels in a row`
        : movable.size > 1
          ? `${round} · ${String(movable.size)} Camels ready: pick one, then a ghost`
          : `${round} · tap a ghost`;
  }

  /** Show every legal next maneuver as a tappable ghost at its end pose. */
  private syncGhostChoices(): void {
    const view = this.ghostChoices;
    if (view === undefined) {
      return;
    }
    const aircraft = this.selectedAircraft();
    if (
      !this.maneuverPickerOpen ||
      aircraft === undefined ||
      !this.canOpenManeuverPicker(aircraft)
    ) {
      view.hide();
      this.lastGhostKey = "";
      return;
    }
    const options = this.playerManeuverOptions().filter(
      (option) => option.blocked === undefined && option.result !== undefined,
    );
    if (options.length === 0) {
      view.hide();
      this.lastGhostKey = "";
      return;
    }
    const queued = orderFor(this.playerOrders, aircraft.id)?.maneuverIds ?? [];
    const zoom = this.cameras.main.zoom;
    // The pose is part of the key: two turns can offer the same list at the same zoom.
    const pose = `${String(aircraft.hex.q)},${String(aircraft.hex.r)},${String(aircraft.heading)},${String(aircraft.altitude)}`;
    // Duel hints depend on where the enemies are, so their moves invalidate the ghosts too.
    const duelStamp =
      this.duel === undefined ? "" : `${String(this.duel.round)}.${String(this.duel.moved.length)}`;
    const key = `${aircraft.id}|${pose}|${duelStamp}|${queued.join(",")}|${options
      .map((option) => option.definition.id)
      .join(",")}|${String(Math.round(zoom * 16))}`;
    if (key === this.lastGhostKey) {
      return;
    }
    this.lastGhostKey = key;
    const anchor = this.poseAfterQueue(aircraft, queued) ?? aircraft;
    const inputs = options.flatMap((option) => {
      if (option.result === undefined) {
        return [];
      }
      const hint = this.duelHintFor(aircraft.id, option.definition.id);
      return [
        {
          id: option.definition.id,
          result: option.result,
          ...(hint === undefined ? {} : { hint }),
        },
      ];
    });
    view.show(key, layoutGhostChoices(anchor, inputs), aircraft.typeId, zoom);
  }

  private lastGhostKey = "";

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
    const clamped = clampScroll(
      cam.scrollX,
      cam.scrollY,
      zoom,
      cam.width,
      cam.height,
      this.bounds,
      insets,
    );
    cam.setScroll(clamped.x, clamped.y);
  }

  private fitCamera(animate = false): void {
    const { width, height } = this.scale;
    if (width <= 0 || height <= 0) {
      return;
    }

    const insets = cameraInsets(applyLayoutMode(width, height));
    this.cameras.main.setViewport(0, 0, width, height);
    this.cameras.main.removeBounds();
    if (!this.cameraUserAdjusted) {
      if (this.scenario !== undefined && livingAircraft(this.battle).length > 0) {
        this.frameAction(this.actionPoints(), animate ? PRESENTATION.camera.reframeDuration : 0);
        return;
      }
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
  const slotsFor = (aircraft: AircraftState): number =>
    Math.max(1, getAircraftCapabilities(aircraft.typeId)?.maneuversPerTurn ?? 1);
  const ready = livingPlayers.filter((aircraft) =>
    isOrderComplete(orderFor(orders, aircraft.id), slotsFor(aircraft)),
  ).length;
  const needed = livingPlayers.length;
  if (needed === 0) {
    return "Planning";
  }
  if (ready < needed) {
    const waiting = livingPlayers.filter(
      (aircraft) => !isOrderComplete(orderFor(orders, aircraft.id), slotsFor(aircraft)),
    );
    const next = waiting[0];
    const label = next === undefined ? "a Camel" : aircraftCallsign(next, roster);
    const slots = next === undefined ? 3 : slotsFor(next);
    return needed === 1
      ? `Planning — queue ${String(slots)} maneuvers, then EXECUTE`
      : `Planning — ${String(ready)}/${String(needed)} ready. Queue maneuvers for ${label}`;
  }
  return needed === 1
    ? "Planning — queue full. EXECUTE or UNDO to change"
    : "Planning — all aircraft queued. EXECUTE or UNDO to change";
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
  return (
    target instanceof Element &&
    target.closest(
      "button, #hud, #planning-dock, #scenario-picker, #debug-panel, #chrome, #maneuver-selector",
    ) !== null
  );
}

interface AltitudeTrack {
  start: number;
  end: number;
  steps: number;
}

function altitudeTracks(
  state: BattleState,
  events: readonly BattleEvent[],
): Map<string, AltitudeTrack> {
  const tracks = new Map<string, AltitudeTrack>();
  for (const aircraft of state.aircraft) {
    tracks.set(aircraft.id, { start: aircraft.altitude, end: aircraft.altitude, steps: 0 });
  }
  for (const event of events) {
    if (event.type !== "move") {
      continue;
    }
    const current = tracks.get(event.aircraftId) ?? {
      start: event.altitude,
      end: event.altitude,
      steps: 0,
    };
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

function shotIntensity(quality: "snapshot" | "good" | "excellent"): number {
  if (quality === "excellent") {
    return 1;
  }
  return quality === "good" ? 0.7 : 0.45;
}

/**
 * Chain step tweens into one continuous flight: only accelerate out of a pause
 * and decelerate into one (combat or end of turn), instead of stopping every hex.
 */
function stepEase(fromRest: boolean, toRest: boolean): string {
  if (fromRest && toRest) {
    return "Sine.easeInOut";
  }
  if (fromRest) {
    return "Sine.easeIn";
  }
  return toRest ? "Sine.easeOut" : "Linear";
}
