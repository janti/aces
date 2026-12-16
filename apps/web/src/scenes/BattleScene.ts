import {
  AI_DIFFICULTY_LABELS,
  chooseDuelMove,
  duelAiSettings,
  evaluateDuel,
  isAiDifficulty,
  type AiDifficulty,
} from "@aces/game-ai";
import {
  aircraftAt,
  applyDuelMove,
  createRng,
  duelGunLaneHexes,
  duelMovableAircraft,
  duelMoveOptions,
  duelMovesInARow,
  duelNextReplyTargets,
  duelReachHexes,
  DUEL_TUNING,
  duelSideToMove,
  evaluateBattle,
  frontLineRows,
  getAircraft,
  getManeuver,
  hexEquals,
  isInDuelCloud,
  isOnBattleBoard,
  livingAircraft,
  oddQOffsetToAxial,
  type AircraftState,
  type BattleEvent,
  type BattleResult,
  type BattleState,
  type DuelState,
  type Hex,
} from "@aces/game-core";
import { getAircraftType, getDuelProfile, listAircraftTypes } from "@aces/game-data";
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
  yawBack,
  yawToward,
  type AircraftView,
} from "../aircraft-view";
import { headingRotation } from "../aircraft-art";
import { AIRCRAFT_TEXTURE_MANIFEST, textureUrlForType } from "../aircraft-visual-registry";
import {
  altitudeReach,
  interpolateSpriteScale,
  spriteScaleForAltitude,
} from "../altitude-presentation";
import { AudioManager, panForWorldX } from "../audio";
import { CloudShadows } from "../cloud-shadows";
import { desktopBridge } from "../desktop";
import {
  BATTLE_SPEED_LABELS,
  BATTLE_SPEED_SCALE,
  BATTLE_SPEEDS,
  loadSettings,
  saveSettings,
  type GameSettings,
} from "../settings";
import { TitleMusic } from "../title-music";
import { coachNote, TRAINING_AI_LEVEL, TRAINING_SEED, type TrainingFacts } from "../training";
import { DUEL_CLOUD_STYLE, drawDuelClouds } from "../duel-clouds-view";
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
import {
  CAMPAIGN_SORTIES,
  CAMPAIGN_STORAGE_KEY,
  campaignFinished,
  campaignSummary,
  createCampaign,
  createSortieDuel,
  creditVictories,
  currentSortie,
  defaultFlyers,
  isValidFlight,
  maxHitsFor,
  parseCampaign,
  pilotMaxHits,
  pilotRank,
  promotions,
  RANK_INFO,
  recordSortie,
  type CampaignPilot,
  type CampaignState,
} from "../campaign";
import { PRESENTATION, prefersReducedMotion } from "../presentation-tuning";
import {
  createEmptyBoard,
  createScenarioDuel,
  isScenarioKind,
  nextBattleSeed,
  SCENARIO_KINDS,
  SCENARIOS,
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
/** Search strength behind HINT (Regular: two plies). */
const HINT_AI_LEVEL = 3;
const DUEL_LANE_COLORS = { player: 0xf2d27a, enemy: 0xe0533f, reach: 0xf09a3e } as const;

export class BattleScene extends Scene {
  private scenario: ScenarioKind | undefined;
  /** Saved campaign, if any; `campaignMode` is true while one of its sorties is on the board. */
  private campaign: CampaignState | undefined;
  private campaignMode = false;
  /** Training flight: fixed duel, easiest AI, instructor notes. */
  private trainingMode = false;
  private campaignFlight: string[] = [];
  private sortieVictories: Record<string, number> = {};
  /** "Lt. Hale to Veteran" lines from the last recorded sortie, for the end-of-sortie card. */
  private sortiePromotions: string[] = [];
  private sortieRecorded = false;
  /** Theme song on the title screen and briefings; fades out when a battle starts. */
  private readonly music = new TitleMusic();
  private settings: GameSettings = loadSettings();
  private aiDifficulty: AiDifficulty = 3;
  private battle: BattleState = createEmptyBoard();
  /** Air chess rules state once a battle is loaded. `battle` mirrors `duel.battle`. */
  private duel: DuelState | undefined;
  /** The player's picked move: flown with FLY or a second tap on its ghost. */
  private pendingMove: { aircraftId: string; maneuverId: string } | undefined;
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
  private cloudLayer!: GameObjects.Graphics;
  private combatEffects: CombatEffects | undefined;
  private cloudShadows: CloudShadows | undefined;
  private smoke: SmokeSystem | undefined;
  private readonly audio = new AudioManager();
  private phaseChip: HTMLElement | null = null;
  private turnReadout: HTMLElement | null = null;
  private aircraftNameEl: HTMLElement | null = null;
  private aircraftRoleEl: HTMLElement | null = null;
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
  private hintBtn: HTMLButtonElement | null = null;
  private resetBtn: HTMLButtonElement | null = null;
  private changeBattleBtn: HTMLButtonElement | null = null;
  private debugFlags: DebugFlags = emptyDebugFlags();
  private debugOverlay: DebugOverlayHandles | undefined;
  private hexLabels: GameObjects.Text[] = [];
  private cameraUserAdjusted = false;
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
    this.cloudLayer = this.add.graphics().setDepth(DUEL_CLOUD_STYLE.depth);
    this.combatEffects = new CombatEffects(this, this.tracerLayer);
    this.smoke = new SmokeSystem(this);
    this.cloudShadows = new CloudShadows(this);
    this.turnReadout = document.getElementById("turn-readout");
    this.phaseChip = document.getElementById("phase-chip");
    this.aircraftNameEl = document.getElementById("aircraft-name");
    this.aircraftRoleEl = document.getElementById("aircraft-role");
    this.aircraftStatsEl = document.getElementById("aircraft-stats");
    this.maneuverPreviewEl = document.getElementById("maneuver-preview");
    this.firingReadoutEl = document.getElementById("firing-readout");
    this.battleStatusEl = document.getElementById("battle-status");
    this.orderRosterEl = document.getElementById("order-roster");
    this.ghostChoices = new GhostChoiceView(this);
    this.dockPrimaryEl = document.getElementById("dock-primary");
    this.dockOrderEl = document.getElementById("dock-order");
    const undoEl = document.getElementById("undo-order-btn");
    this.undoOrderBtn = undoEl instanceof HTMLButtonElement ? undoEl : null;
    const hintEl = document.getElementById("hint-btn");
    this.hintBtn = hintEl instanceof HTMLButtonElement ? hintEl : null;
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
    this.bindHelp();
    this.bindMatchBanner();
    this.bindCampaign();
    this.bindMenuPages();
    this.bindQuitButtons();
    this.bindOptions();
    this.renderScenarioRosters();
    this.refreshDebugPresentation();

    if (this.undoOrderBtn !== null) {
      this.undoOrderBtn.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        this.cancelPendingMove();
      };
    }
    if (this.hintBtn !== null) {
      this.hintBtn.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        this.suggestMove();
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
    for (const kind of SCENARIO_KINDS) {
      const button = document.getElementById(`scenario-${kind}-btn`);
      if (button instanceof HTMLButtonElement) {
        button.onclick = (event) => {
          event.stopPropagation();
          this.startScenario(kind);
        };
      }
    }
    const trainingButton = document.getElementById("training-btn");
    if (trainingButton instanceof HTMLButtonElement) {
      trainingButton.onclick = (event) => {
        event.stopPropagation();
        this.startScenario("1v1", true);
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
    this.bootQuery();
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
    const buttons = ["sound-btn", "title-sound-btn"]
      .map((id) => document.getElementById(id))
      .filter((button): button is HTMLButtonElement => button instanceof HTMLButtonElement);
    const sync = (): void => {
      const on = !this.audio.isMuted;
      for (const button of buttons) {
        button.textContent = on ? "SOUND ON" : "SOUND OFF";
        button.setAttribute("aria-pressed", on ? "true" : "false");
      }
      this.music.setMuted(!on);
    };
    sync();
    for (const button of buttons) {
      button.onclick = (event) => {
        event.stopPropagation();
        this.audio.setMuted(!this.audio.isMuted);
        void this.unlockAudio();
        sync();
      };
    }
    this.syncSoundButton = sync;
    // Browsers only allow music after a gesture: any tap or key on the menus starts it.
    const onGesture = (): void => {
      if (document.body.classList.contains("picking-scenario")) {
        this.music.request();
      }
    };
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    this.events.once("shutdown", () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
      this.music.stop();
    });
    if (document.body.classList.contains("picking-scenario")) {
      this.music.request();
    }
  }

  private syncSoundButton: () => void = () => undefined;

  /** Desktop shortcuts: Enter/Space fly, Backspace/Z/Esc cancel, H help, M mute, F refit camera. */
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
      const key = event.key.toLowerCase();
      if (this.optionsOpen()) {
        if (key === "escape") {
          this.setOptionsOpen(false);
        }
        return;
      }
      if (this.helpOpen()) {
        if (key === "escape" || key === "h" || key === "?") {
          this.setHelpOpen(false);
        }
        return;
      }
      if (document.body.classList.contains("picking-scenario")) {
        return;
      }
      if (key === "enter" || key === " ") {
        if (target instanceof HTMLButtonElement) {
          return;
        }
        event.preventDefault();
        void this.unlockAudio();
        void this.executeTurn();
      } else if (key === "backspace" || key === "z" || key === "escape") {
        event.preventDefault();
        this.cancelPendingMove();
      } else if (key === "h" || key === "?") {
        this.setHelpOpen(true);
      } else if (key === "t") {
        void this.unlockAudio();
        this.suggestMove();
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

  private refreshDebugPresentation(): void {
    this.drawTerrain();
    this.syncHexLabels();
    this.drawFiringArc();
    this.drawGhost();
    this.drawAircraftHighlight();
    this.updateHud();
  }

  private bindHelp(): void {
    this.renderAircraftGuide();
    for (const id of ["help-btn", "picker-help-btn"]) {
      const button = document.getElementById(id);
      if (button instanceof HTMLButtonElement) {
        button.onclick = (event) => {
          event.stopPropagation();
          this.setHelpOpen(true);
        };
      }
    }
    const close = document.getElementById("help-close-btn");
    if (close instanceof HTMLButtonElement) {
      close.onclick = (event) => {
        event.stopPropagation();
        this.setHelpOpen(false);
      };
    }
    const panel = document.getElementById("help-panel");
    if (panel !== null) {
      panel.onclick = (event) => {
        event.stopPropagation();
        if (event.target === panel) {
          this.setHelpOpen(false);
        }
      };
    }
  }

  private helpOpen(): boolean {
    return document.getElementById("help-panel")?.hidden === false;
  }

  private setHelpOpen(open: boolean): void {
    const panel = document.getElementById("help-panel");
    if (panel === null) {
      return;
    }
    panel.hidden = !open;
    document.body.classList.toggle("help-open", open);
    if (!open) {
      // The closing tap must not also select on the board underneath.
      this.suppressBoardSelect = true;
      window.setTimeout(() => {
        this.suppressBoardSelect = false;
      }, 300);
    }
  }

  /** One card per flyable type, straight from the aircraft data. */
  private renderAircraftGuide(): void {
    const root = document.getElementById("help-aircraft");
    if (root === null) {
      return;
    }
    root.replaceChildren();
    for (const type of listAircraftTypes()) {
      const profile = getDuelProfile(type.id);
      if (profile === undefined) {
        continue;
      }
      const card = document.createElement("div");
      card.className = "guide-card";
      const url = textureUrlForType(type.id);
      if (url !== undefined) {
        const image = document.createElement("img");
        image.src = url;
        image.alt = "";
        card.append(image);
      }
      const text = document.createElement("div");
      const name = document.createElement("div");
      name.className = "guide-name";
      name.textContent = `${type.name}  ${"♥".repeat(profile.hitPoints)}`;
      const role = document.createElement("div");
      role.className = "guide-role";
      role.textContent = type.role;
      const moves = document.createElement("div");
      moves.className = "guide-moves";
      moves.textContent = profile.maneuverIds.map((id) => getManeuver(id)?.name ?? id).join(" · ");
      text.append(name, role, moves);
      card.append(text);
      root.append(card);
    }
  }

  /** Small sprite rows on the battle buttons, so each battle shows who flies. */
  private renderScenarioRosters(): void {
    for (const kind of SCENARIO_KINDS) {
      const root = document.querySelector(`[data-roster="${kind}"]`);
      if (root === null) {
        continue;
      }
      root.replaceChildren();
      const scenario = SCENARIOS[kind];
      const side = (typeIds: readonly string[], className: string): HTMLElement => {
        const group = document.createElement("span");
        group.className = `roster-side ${className}`;
        for (const typeId of typeIds) {
          const url = textureUrlForType(typeId);
          if (url === undefined) {
            continue;
          }
          const image = document.createElement("img");
          image.src = url;
          image.alt = getAircraftType(typeId)?.shortName ?? typeId;
          image.title = getAircraftType(typeId)?.name ?? typeId;
          group.append(image);
        }
        return group;
      };
      const versus = document.createElement("span");
      versus.className = "roster-vs";
      versus.textContent = "vs";
      root.append(side(scenario.allied, "allied"), versus, side(scenario.central, "central"));
    }
  }

  /** The duel for the next battle: a campaign sortie or the picked scenario. */
  private nextDuel(): DuelState | undefined {
    if (this.campaignMode) {
      const campaign = this.campaign;
      if (campaign === undefined || !isValidFlight(campaign, this.campaignFlight)) {
        return undefined;
      }
      return createSortieDuel(campaign, this.campaignFlight, nextBattleSeed());
    }
    if (this.trainingMode) {
      return createScenarioDuel("1v1", TRAINING_SEED);
    }
    return this.scenario === undefined
      ? undefined
      : createScenarioDuel(this.scenario, nextBattleSeed());
  }

  private pilotOf(aircraftId: string): CampaignPilot | undefined {
    return this.campaignMode
      ? this.campaign?.pilots.find((pilot) => pilot.id === aircraftId)
      : undefined;
  }

  private bindCampaign(): void {
    this.campaign = parseCampaign(localStorage.getItem(CAMPAIGN_STORAGE_KEY));
    const click = (id: string, action: () => void): void => {
      const button = document.getElementById(id);
      if (button instanceof HTMLButtonElement) {
        button.onclick = (event) => {
          event.stopPropagation();
          action();
        };
      }
    };
    click("campaign-new-btn", () => {
      this.startNewCampaign();
    });
    click("campaign-continue-btn", () => {
      this.openCampaignPanel();
    });
    click("campaign-leave-btn", () => {
      this.showScenarioPicker();
    });
    click("campaign-fly-btn", () => {
      const campaign = this.campaign;
      if (campaign === undefined || campaignFinished(campaign)) {
        this.startNewCampaign();
      } else {
        this.startCampaignSortie();
      }
    });
    this.syncCampaignPicker();
  }

  /** Options: music and effects volume, battle speed. Applied at once and saved. */
  private bindOptions(): void {
    this.applySettings();
    for (const id of ["options-btn", "title-options-btn"]) {
      const button = document.getElementById(id);
      if (button instanceof HTMLButtonElement) {
        button.onclick = (event) => {
          event.stopPropagation();
          this.setOptionsOpen(true);
        };
      }
    }
    const close = document.getElementById("options-close-btn");
    if (close instanceof HTMLButtonElement) {
      close.onclick = (event) => {
        event.stopPropagation();
        this.setOptionsOpen(false);
      };
    }
    const panel = document.getElementById("options-panel");
    if (panel !== null) {
      panel.onclick = (event) => {
        event.stopPropagation();
        if (event.target === panel) {
          this.setOptionsOpen(false);
        }
      };
      panel.onkeydown = (event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          this.setOptionsOpen(false);
        }
      };
    }
    for (const key of ["music", "effects"] as const) {
      const input = document.getElementById(`option-${key}`);
      if (input instanceof HTMLInputElement) {
        input.oninput = () => {
          this.settings = { ...this.settings, [key]: Number(input.value) / 100 };
          this.applySettings();
          saveSettings(this.settings);
        };
      }
    }
    const speeds = document.getElementById("option-speeds");
    speeds?.replaceChildren(
      ...BATTLE_SPEEDS.map((speed) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.speed = speed;
        button.textContent = BATTLE_SPEED_LABELS[speed];
        button.onclick = (event) => {
          event.stopPropagation();
          this.settings = { ...this.settings, speed };
          this.applySettings();
          saveSettings(this.settings);
        };
        return button;
      }),
    );
    this.syncOptionsPanel();
  }

  private applySettings(): void {
    this.audio.setEffectsVolume(this.settings.effects);
    this.music.setVolume(this.settings.music);
    // Every playback wait and tween runs on the scene clock, so one scale speeds the whole battle.
    const scale = BATTLE_SPEED_SCALE[this.settings.speed];
    this.tweens.timeScale = scale;
    this.time.timeScale = scale;
    this.syncOptionsPanel();
  }

  private syncOptionsPanel(): void {
    for (const key of ["music", "effects"] as const) {
      const percent = Math.round(this.settings[key] * 100);
      const input = document.getElementById(`option-${key}`);
      if (input instanceof HTMLInputElement && document.activeElement !== input) {
        input.value = String(percent);
      }
      const output = document.getElementById(`option-${key}-value`);
      if (output !== null) {
        output.textContent = `${String(percent)}%`;
      }
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>("#option-speeds button")) {
      const selected = button.dataset.speed === this.settings.speed;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  private optionsOpen(): boolean {
    return document.getElementById("options-panel")?.hidden === false;
  }

  private setOptionsOpen(open: boolean): void {
    const panel = document.getElementById("options-panel");
    if (panel === null) {
      return;
    }
    panel.hidden = !open;
    document.body.classList.toggle("options-open", open);
    if (open) {
      this.syncOptionsPanel();
      document.getElementById("options-close-btn")?.focus();
    } else {
      this.suppressBoardSelect = true;
      window.setTimeout(() => {
        this.suppressBoardSelect = false;
      }, 300);
    }
  }

  /** Desktop app only: QUIT on the title screen, and in the battle MENU after a confirmation. */
  private bindQuitButtons(): void {
    const desktop = desktopBridge();
    for (const id of ["title-quit-btn", "quit-btn"]) {
      const button = document.getElementById(id);
      if (!(button instanceof HTMLButtonElement)) {
        continue;
      }
      button.hidden = desktop === undefined;
      if (desktop === undefined) {
        continue;
      }
      button.onclick = (event) => {
        event.stopPropagation();
        const inBattle = !document.body.classList.contains("picking-scenario");
        const unfinished = inBattle && this.duel !== undefined && !this.matchFinished();
        if (
          unfinished &&
          !window.confirm(
            this.campaignMode
              ? "Quit the game? This sortie will be lost; the campaign is saved up to the last sortie."
              : "Quit the game? This battle will be lost.",
          )
        ) {
          return;
        }
        desktop.quit();
      };
    }
  }

  private bindMenuPages(): void {
    const quick = document.getElementById("quick-battle-btn");
    if (quick instanceof HTMLButtonElement) {
      quick.onclick = (event) => {
        event.stopPropagation();
        this.setMenuPage("battles");
      };
    }
    const back = document.getElementById("menu-back-btn");
    if (back instanceof HTMLButtonElement) {
      back.onclick = (event) => {
        event.stopPropagation();
        this.setMenuPage("main");
      };
    }
    this.setMenuPage("main");
  }

  /** Title screen page: the main menu or the quick-battle cards. */
  private setMenuPage(page: "main" | "battles"): void {
    const picker = document.getElementById("scenario-picker");
    if (picker !== null) {
      picker.dataset.page = page;
    }
    document.body.dataset.menuPage = page;
  }

  /** One sprite per aircraft in the top bar, greyed out once it is out of the fight. */
  private renderScoreboard(): void {
    const board = document.getElementById("scoreboard");
    if (board === null) {
      return;
    }
    board.hidden = false;
    for (const side of ["allied", "central"] as const) {
      const root = document.getElementById(`score-${side}`);
      if (root === null) {
        continue;
      }
      root.replaceChildren(
        ...this.battle.aircraft
          .filter((aircraft) => aircraft.side === side)
          .map((aircraft) => {
            const image = document.createElement("img");
            image.src = textureUrlForType(aircraft.typeId) ?? "";
            image.alt = this.callsignOf(aircraft.id);
            const pilot = this.pilotOf(aircraft.id);
            const rank = pilot === undefined ? "rookie" : pilotRank(pilot);
            image.title =
              pilot === undefined
                ? this.callsignOf(aircraft.id)
                : `${pilot.name}${rank === "rookie" ? "" : ` (${RANK_INFO[rank].label.toLowerCase()})`}`;
            image.classList.toggle(`rank-${rank}`, rank !== "rookie");
            image.dataset.aircraftId = aircraft.id;
            return image;
          }),
      );
    }
    this.updateScoreboard();
  }

  private updateScoreboard(): void {
    for (const image of document.querySelectorAll<HTMLImageElement>("#scoreboard img")) {
      const aircraft = getAircraft(this.battle, image.dataset.aircraftId ?? "");
      image.classList.toggle(
        "out",
        aircraft === undefined || aircraft.destroyed || aircraft.disengaged,
      );
    }
    const round = document.getElementById("score-round");
    if (round !== null) {
      round.textContent = `Round ${String(this.duel?.round ?? 1)}`;
    }
  }

  private startNewCampaign(): void {
    this.campaign = createCampaign(nextBattleSeed(), this.aiDifficulty);
    this.saveCampaign();
    this.openCampaignPanel();
  }

  private saveCampaign(): void {
    if (this.campaign !== undefined) {
      localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(this.campaign));
    }
  }

  private syncCampaignPicker(): void {
    const button = document.getElementById("campaign-continue-btn");
    const detail = document.getElementById("campaign-continue-detail");
    const campaign = this.campaign;
    const resumable = campaign !== undefined && !campaignFinished(campaign);
    if (button !== null) {
      button.hidden = !resumable;
    }
    if (detail !== null && resumable) {
      const sortie = currentSortie(campaign);
      detail.textContent = `Sortie ${String(campaign.nextSortie + 1)} of ${String(CAMPAIGN_SORTIES.length)}: ${sortie?.name ?? ""} · ${AI_DIFFICULTY_LABELS[campaign.difficulty].name} opponents`;
    }
  }

  private setCampaignPanelOpen(open: boolean): void {
    const panel = document.getElementById("campaign-panel");
    if (panel !== null) {
      panel.hidden = !open;
    }
    document.body.classList.toggle("campaign-open", open);
  }

  /** Briefing for the next sortie, or the summary once the last one is flown. */
  private openCampaignPanel(): void {
    if (this.executing || this.campaign === undefined) {
      return;
    }
    this.campaignMode = false;
    document.body.classList.add("picking-scenario");
    this.music.request();
    document.body.classList.remove("match-victory", "match-defeat", "match-draw");
    this.syncMatchBanner();
    this.campaignFlight = defaultFlyers(this.campaign);
    this.setCampaignPanelOpen(true);
    this.renderCampaignPanel();
  }

  private renderCampaignPanel(): void {
    const campaign = this.campaign;
    if (campaign === undefined) {
      return;
    }
    const text = (id: string, value: string): void => {
      const element = document.getElementById(id);
      if (element !== null) {
        element.textContent = value;
      }
    };
    const sortie = currentSortie(campaign);
    const enemyBlock = document.getElementById("campaign-enemy-block");
    const enemy = document.getElementById("campaign-enemy");
    const fly = document.getElementById("campaign-fly-btn");
    const record = campaign.results
      .map(
        (result, index) =>
          `${String(index + 1)}. ${CAMPAIGN_SORTIES[index]?.name ?? ""}: ${result.outcome}, ${String(result.victories)} down, ${String(result.lost)} lost`,
      )
      .join("\n");
    text("campaign-record", record);
    if (sortie === undefined) {
      const summary = campaignSummary(campaign);
      text("campaign-kicker", "Campaign over");
      text("campaign-title", summary.rating);
      text(
        "campaign-brief",
        `${String(summary.wins)} of ${String(CAMPAIGN_SORTIES.length)} sorties won · ${String(summary.victories)} enemy aircraft down · ${String(summary.lost)} pilots lost${summary.best === undefined ? "" : ` · best: ${summary.best.name}, ${String(summary.best.victories)} victories`}`,
      );
      text("campaign-pick-label", "The squadron");
      if (enemyBlock !== null) {
        enemyBlock.hidden = true;
      }
      if (fly instanceof HTMLButtonElement) {
        fly.textContent = "NEW CAMPAIGN";
        fly.disabled = false;
      }
      this.renderPilotCards(campaign, false);
      return;
    }
    text(
      "campaign-kicker",
      `Sortie ${String(campaign.nextSortie + 1)} of ${String(CAMPAIGN_SORTIES.length)} · ${AI_DIFFICULTY_LABELS[campaign.difficulty].name} opponents`,
    );
    text("campaign-title", sortie.name);
    text("campaign-brief", sortie.brief);
    if (enemyBlock !== null) {
      enemyBlock.hidden = false;
    }
    if (enemy !== null) {
      enemy.replaceChildren(this.rosterImages(sortie.central, "central"));
    }
    const chosen = this.campaignFlight.length;
    text(
      "campaign-pick-label",
      `Choose ${String(sortie.flyers)} pilots (${String(chosen)} chosen) · resting pilots are fully repaired`,
    );
    if (fly instanceof HTMLButtonElement) {
      fly.textContent = "TAKE OFF";
      fly.disabled = !isValidFlight(campaign, this.campaignFlight);
    }
    this.renderPilotCards(campaign, true);
  }

  private rosterImages(typeIds: readonly string[], side: "allied" | "central"): HTMLElement {
    const group = document.createElement("span");
    group.className = `roster-side ${side}`;
    for (const typeId of typeIds) {
      const url = textureUrlForType(typeId);
      if (url === undefined) {
        continue;
      }
      const image = document.createElement("img");
      image.src = url;
      image.alt = getAircraftType(typeId)?.shortName ?? typeId;
      image.title = getAircraftType(typeId)?.name ?? typeId;
      group.append(image);
    }
    return group;
  }

  private renderPilotCards(campaign: CampaignState, choosing: boolean): void {
    const root = document.getElementById("campaign-pilots");
    if (root === null) {
      return;
    }
    const sortie = currentSortie(campaign);
    const pilots = [...campaign.pilots].sort((a, b) => Number(a.lost) - Number(b.lost));
    root.replaceChildren(
      ...pilots.map((pilot) => {
        const card = document.createElement("button");
        card.type = "button";
        const selected = this.campaignFlight.includes(pilot.id);
        card.className = `pilot-card${selected && choosing ? " selected" : ""}${pilot.lost ? " lost" : ""}`;
        card.disabled = !choosing || pilot.lost;
        card.setAttribute("aria-pressed", String(selected && choosing));
        const url = textureUrlForType(pilot.typeId);
        if (url !== undefined) {
          const image = document.createElement("img");
          image.src = url;
          image.alt = "";
          card.append(image);
        }
        const body = document.createElement("span");
        const name = document.createElement("div");
        name.className = "pilot-name";
        name.textContent = pilot.name;
        const rank = pilotRank(pilot);
        if (rank !== "rookie") {
          const badge = document.createElement("span");
          badge.className = `pilot-ace rank-${rank}`;
          badge.textContent = RANK_INFO[rank].label;
          badge.title = RANK_INFO[rank].perk;
          name.append(badge);
        }
        const stats = document.createElement("div");
        stats.className = "pilot-stats";
        const max = pilotMaxHits(pilot);
        const type = getAircraftType(pilot.typeId)?.shortName ?? pilot.typeId;
        stats.textContent = pilot.lost
          ? `${type} · shot down · ${String(pilot.victories)} victories`
          : `${type} · ${"♥".repeat(pilot.hits)}${"♡".repeat(Math.max(0, max - pilot.hits))} · ${String(pilot.victories)} victories · ${String(pilot.sorties)} sorties`;
        body.append(name, stats);
        card.append(body);
        if (choosing && !pilot.lost) {
          card.onclick = (event) => {
            event.stopPropagation();
            if (selected) {
              this.campaignFlight = this.campaignFlight.filter((id) => id !== pilot.id);
            } else if (sortie !== undefined) {
              // Full flight: the new pick replaces the earliest one.
              this.campaignFlight = [...this.campaignFlight, pilot.id].slice(-sortie.flyers);
            }
            this.renderCampaignPanel();
          };
        }
        return card;
      }),
    );
  }

  private startCampaignSortie(): void {
    const campaign = this.campaign;
    if (this.executing || campaign === undefined || !isValidFlight(campaign, this.campaignFlight)) {
      return;
    }
    this.campaignMode = true;
    this.trainingMode = false;
    this.aiDifficulty = campaign.difficulty;
    this.syncDifficultyButtons();
    this.suppressBoardSelect = true;
    window.setTimeout(() => {
      this.suppressBoardSelect = false;
    }, 300);
    this.setCampaignPanelOpen(false);
    document.body.classList.remove("picking-scenario");
    this.music.stop();
    this.loadBattle();
    void this.unlockAudio();
  }

  private recordCampaignSortie(): void {
    const campaign = this.campaign;
    const duel = this.duel;
    if (campaign === undefined || duel === undefined) {
      return;
    }
    const outcome = evaluateBattle(duel.battle, PLAYER_SIDE).outcome;
    this.campaign = recordSortie(
      campaign,
      this.campaignFlight,
      duel,
      outcome === "ongoing" ? "draw" : outcome,
      this.sortieVictories,
    );
    this.sortiePromotions = promotions(campaign, this.campaign).map(
      ({ pilot, rank }) => `${pilot.name} made ${RANK_INFO[rank].label.toLowerCase()}`,
    );
    this.sortieRecorded = true;
    this.saveCampaign();
  }

  /** Banner line after a sortie: who scored and who did not come back. */
  private sortieReport(): string {
    const scorers = Object.entries(this.sortieVictories)
      .map(([id, count]) => {
        const pilot = this.campaign?.pilots.find((entry) => entry.id === id);
        return pilot === undefined ? undefined : `${pilot.name} ${String(count)}`;
      })
      .filter((entry): entry is string => entry !== undefined);
    const lost = this.battle.aircraft
      .filter((aircraft) => aircraft.side === PLAYER_SIDE && aircraft.destroyed)
      .map((aircraft) => this.campaign?.pilots.find((pilot) => pilot.id === aircraft.id)?.name)
      .filter((name): name is string => name !== undefined);
    const parts = [
      scorers.length > 0 ? `Victories: ${scorers.join(", ")}` : "No victories",
      lost.length > 0 ? `lost: ${lost.join(", ")}` : "everyone came home",
      ...this.sortiePromotions,
    ];
    const campaign = this.campaign;
    if (campaign !== undefined && campaignFinished(campaign)) {
      parts.push("campaign over");
    } else if (campaign !== undefined) {
      parts.push(`next: ${currentSortie(campaign)?.name ?? ""}`);
    }
    return parts.join(" · ");
  }

  private bindMatchBanner(): void {
    const again = document.getElementById("again-btn");
    if (again instanceof HTMLButtonElement) {
      again.onclick = (event) => {
        event.stopPropagation();
        void this.unlockAudio();
        if (this.campaignMode) {
          this.openCampaignPanel();
          return;
        }
        this.resetBattle();
      };
    }
    const battles = document.getElementById("banner-battles-btn");
    if (battles instanceof HTMLButtonElement) {
      battles.onclick = (event) => {
        event.stopPropagation();
        this.showScenarioPicker();
      };
    }
  }

  private toastTimer: number | undefined;

  /** Brief centre-screen note: whose move it is, or a burst of enemy moves. */
  private showToast(text: string): void {
    const toast = document.getElementById("turn-toast");
    if (toast === null) {
      return;
    }
    toast.textContent = text;
    toast.classList.remove("show");
    // Restart the CSS animation.
    void toast.offsetWidth;
    toast.classList.add("show");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove("show");
    }, 1600);
  }

  /** `?battle=2v2` skips the picker (handy for testing and sharing a battle). */
  private bootQuery(): void {
    const battle = new URLSearchParams(window.location.search).get("battle");
    if (battle !== null && isScenarioKind(battle)) {
      this.scenario = battle;
      document.body.classList.remove("picking-scenario");
      this.music.stop();
      this.loadBattle();
    }
  }

  private showScenarioPicker(): void {
    if (this.executing) {
      return;
    }
    this.campaignMode = false;
    this.trainingMode = false;
    this.setCampaignPanelOpen(false);
    this.syncCampaignPicker();
    this.setMenuPage("main");
    document.body.classList.add("picking-scenario");
    this.music.request();
    document.body.classList.remove(
      "phase-executing",
      "match-victory",
      "match-defeat",
      "match-draw",
    );
    this.syncMatchBanner();
    for (const kind of SCENARIO_KINDS) {
      document
        .getElementById(`scenario-${kind}-btn`)
        ?.classList.toggle("selected", this.scenario === kind);
    }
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

  private startScenario(kind: ScenarioKind, training = false): void {
    if (this.executing) {
      return;
    }
    this.scenario = kind;
    this.campaignMode = false;
    this.trainingMode = training;
    this.suppressBoardSelect = true;
    // The picker click may never reach the canvas; never let the guard swallow a later real tap.
    window.setTimeout(() => {
      this.suppressBoardSelect = false;
    }, 300);
    document.body.classList.remove("picking-scenario");
    this.music.stop();
    this.loadBattle();
    // The scenario tap is a user gesture: start audio right away instead of on the first board tap.
    void this.unlockAudio();
  }

  private resetBattle(): void {
    if (this.executing) {
      return;
    }
    if (this.campaignMode && this.sortieRecorded) {
      this.openCampaignPanel();
      return;
    }
    if (this.scenario === undefined && !this.campaignMode) {
      this.showScenarioPicker();
      return;
    }
    this.loadBattle();
  }

  private loadBattle(): void {
    const duel = this.nextDuel();
    if (duel === undefined) {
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

    this.duel = duel;
    this.sortieVictories = {};
    this.sortiePromotions = [];
    this.sortieRecorded = false;
    this.battle = this.duel.battle;
    this.syncBoardGeometry();
    this.pendingMove = undefined;
    this.maneuverPickerOpen = false;
    this.selectedAircraftId = undefined;
    this.moveLog = [];
    this.renderMoveLog();
    this.selectPlayerAircraft();

    this.createAircraftViews();
    this.renderScoreboard();
    this.drawTerrain();
    drawDuelClouds(this.cloudLayer, this.duel.clouds, HEX_SIZE);
    this.cloudShadows?.rebuild(visualTerrainBounds(this.bounds), this.battle.seed);
    this.cameraUserAdjusted = false;
    this.fitCamera(true);
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
    if (this.duelAiToMove()) {
      void this.runDuelAiTurns();
    } else {
      this.showToast("Your move");
    }
  }

  private selectPlayerAircraft(): void {
    const movable = this.duelPlayerMovableIds();
    const keep =
      this.selectedAircraftId !== undefined && movable.has(this.selectedAircraftId)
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
        const pending = this.pendingMove;
        if (
          pending !== undefined &&
          pending.aircraftId === this.selectedAircraftId &&
          pending.maneuverId === ghost.id
        ) {
          // Second tap on the picked ghost flies it.
          void this.executeTurn();
          return;
        }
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
    if (this.pendingMove !== undefined && this.pendingMove.aircraftId !== hitId) {
      // Another aircraft takes the move: drop the pick made for the previous one.
      const movable = this.duelPlayerMovableIds();
      if (hitId !== undefined && movable.has(hitId)) {
        this.pendingMove = undefined;
      }
    }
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
      this.duelPlayerMovableIds().has(aircraft.id)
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
    if (this.executing || this.duel === undefined) {
      return;
    }
    this.drawDuelLanes();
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
      for (const cell of duelGunLaneHexes(aircraft, profile, this.duel?.clouds)) {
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
      const extras = this.debugFlags.ids || this.debugFlags.heading || this.debugFlags.altitude;
      // ✓ on every aircraft (both sides) that has flown this round: it cannot move again yet.
      const movedThisRound = this.duel?.moved.includes(aircraft.id) === true;
      const pending =
        this.pendingMove?.aircraftId === aircraft.id ? this.pendingMove.maneuverId : undefined;
      paintAircraftView(view, aircraft, aircraftCallsign(aircraft, this.battle.aircraft), {
        selected: aircraft.id === this.selectedAircraftId && !this.executing,
        ordered: (movedThisRound || pending !== undefined) && !this.executing,
        orderIcon: pending === undefined ? undefined : maneuverSlot(pending).icon,
        showRelative:
          !this.executing &&
          selected !== undefined &&
          selected.id !== aircraft.id &&
          isTacticallyNearby(selected, aircraft),
        relativeAltitude:
          selected === undefined ? undefined : aircraft.altitude - selected.altitude,
        // Firing reach is shown on the enemies of the player's selected aircraft.
        ...(selected !== undefined &&
        selected.side === PLAYER_SIDE &&
        aircraft.side !== PLAYER_SIDE &&
        !this.executing
          ? {
              altitudeReach: altitudeReach(
                aircraft.altitude - selected.altitude,
                DUEL_TUNING.maxAltitudeDelta,
              ),
            }
          : {}),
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

  private playerManeuverOptions(): ManeuverOption[] {
    const aircraft = this.selectedAircraft();
    if (
      this.duel === undefined ||
      aircraft === undefined ||
      !this.canOpenManeuverPicker(aircraft)
    ) {
      return [];
    }
    const profile = getDuelProfile(aircraft.typeId);
    if (profile === undefined) {
      return [];
    }
    const allowedIds = duelMoveOptions(this.duel, aircraft.id, getDuelProfile).map(
      (option) => option.maneuverId,
    );
    return listManeuverOptions(aircraft, profile.agility, allowedIds);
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
    this.pendingMove = { aircraftId: aircraft.id, maneuverId: id };
    this.audio.play("ui");
    // The ghosts stay up: tap another to change the pick, or the same one again to fly.
    this.maneuverPickerOpen = true;
    this.refreshPlanning();
  }

  private refreshPlanning(): void {
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  /**
   * HINT: the enemy's own search, run for the player's side at Regular strength,
   * picks an aircraft and a maneuver. It only pre-selects the ghost; the player still flies.
   */
  private suggestMove(): void {
    const duel = this.duel;
    if (duel === undefined || this.executing || this.matchFinished()) {
      return;
    }
    if (this.duelPlayerMovableIds().size === 0) {
      return;
    }
    const choice = chooseDuelMove(
      duel,
      getDuelProfile,
      duelAiSettings(HINT_AI_LEVEL),
      createRng(duel.battle.seed + duel.round * 101 + duel.moved.length + 7),
    );
    if (choice === undefined) {
      return;
    }
    this.selectedAircraftId = choice.aircraftId;
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined) {
      return;
    }
    this.selectedHex = { q: aircraft.hex.q, r: aircraft.hex.r };
    this.maneuverPickerOpen = this.canOpenManeuverPicker(aircraft);
    const option = this.playerManeuverOptions().find(
      (entry) => entry.definition.id === choice.maneuverId,
    );
    if (option === undefined || option.blocked !== undefined) {
      this.refreshPlanning();
      return;
    }
    this.pendingMove = { aircraftId: aircraft.id, maneuverId: choice.maneuverId };
    this.audio.play("ui");
    this.showToast(`Hint: ${option.definition.name} · FLY or pick another`);
    this.refreshPlanning();
  }

  private cancelPendingMove(): void {
    if (this.pendingMove === undefined || this.executing) {
      return;
    }
    this.pendingMove = undefined;
    this.audio.play("undo");
    const aircraft = this.selectedAircraft();
    this.maneuverPickerOpen = aircraft !== undefined && this.canOpenManeuverPicker(aircraft);
    this.refreshPlanning();
  }

  /** The picked move's path, drawn bright so the commitment is unmistakable. */
  private drawGhost(): void {
    this.ghostLayer.clear();
    const pending = this.pendingMove;
    if (this.executing || this.duel === undefined || pending === undefined) {
      return;
    }
    const aircraft = getAircraft(this.battle, pending.aircraftId);
    const option = duelMoveOptions(this.duel, pending.aircraftId, getDuelProfile).find(
      (entry) => entry.maneuverId === pending.maneuverId,
    );
    if (aircraft === undefined || option === undefined) {
      return;
    }
    paintManeuverPreview(
      this.ghostLayer,
      aircraft,
      option.result,
      true,
      COLORS.ghostFill,
      COLORS.ghostStroke,
    );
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

  /** Fly the player's picked move, then let the AI answer until it is the player's move again. */
  private async executeTurn(): Promise<void> {
    if (this.duel === undefined || this.executing || this.matchFinished()) {
      return;
    }
    const pending = this.pendingDuelOrder();
    if (pending === undefined) {
      return;
    }
    await this.beginDuelPlayback();
    await this.playDuelMove(pending.aircraftId, pending.maneuverId);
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
    const pending = this.pendingMove;
    return pending !== undefined && this.duelPlayerMovableIds().has(pending.aircraftId)
      ? pending
      : undefined;
  }

  /** Moves the AI makes in a row in the current playback (more than 1 when it outnumbers the player). */
  private duelAiBurst = 0;

  private async playDuelAiMoves(): Promise<void> {
    this.duelAiBurst =
      this.duel !== undefined && this.duelAiToMove() ? duelMovesInARow(this.duel) : 0;
    if (this.duelAiBurst > 1 && !this.matchFinished()) {
      this.showToast(`Enemy flies ${String(this.duelAiBurst)} in a row`);
    }
    this.updateHud();
    while (this.duel !== undefined && this.duelAiToMove()) {
      const duel = this.duel;
      const choice = chooseDuelMove(
        duel,
        getDuelProfile,
        duelAiSettings(this.enemyLevel()),
        createRng(duel.battle.seed + duel.round * 101 + duel.moved.length),
      );
      if (choice === undefined) {
        return;
      }
      await this.wait(prefersReducedMotion() ? 0 : DUEL_AI_THINK_MS);
      await this.playDuelMove(choice.aircraftId, choice.maneuverId);
    }
  }

  /** "Last move" log in INFO: every move of the current exchange and what it led to. */
  private moveLog: string[] = [];

  private renderMoveLog(): void {
    if (this.firingReadoutEl !== null) {
      this.firingReadoutEl.textContent = this.moveLog.join("\n");
    }
  }

  private async playDuelMove(aircraftId: string, maneuverId: string): Promise<void> {
    const duel = this.duel;
    if (duel === undefined) {
      return;
    }
    this.moveLog.push(
      `${this.callsignOf(aircraftId)} ${getManeuver(maneuverId)?.name ?? maneuverId}`,
    );
    this.renderMoveLog();
    const result = applyDuelMove(duel, aircraftId, maneuverId, getDuelProfile);
    this.combatEffects?.setSeed(duel.battle.seed + duel.round * 7 + duel.moved.length);
    await this.playMoveEvents(result.events);
    this.motionTrail?.clear();
    this.duel = result.state;
    this.battle = result.state.battle;
    if (this.campaignMode) {
      for (const [shooter, count] of Object.entries(creditVictories(result.events))) {
        this.sortieVictories[shooter] = (this.sortieVictories[shooter] ?? 0) + count;
      }
      if (this.matchFinished() && !this.sortieRecorded) {
        this.recordCampaignSortie();
      }
    }
    this.syncAircraftViews();
    this.updateHud();
  }

  private async beginDuelPlayback(): Promise<void> {
    this.moveLog = [];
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
    this.pendingMove = undefined;
    this.executing = false;
    this.audio.setEngineThrottle(0);
    this.selectPlayerAircraft();
    this.syncAircraftViews();
    if (!this.cameraUserAdjusted) {
      this.fitCamera(true);
    }
    this.refreshPlanning();
    if (!this.matchFinished()) {
      const inARow = this.duel === undefined ? 0 : duelMovesInARow(this.duel);
      this.showToast(inARow > 1 ? `Your move: fly ${String(inARow)} in a row` : "Your move");
    }
  }

  /** " · ☁ hidden in cloud" when the move ends inside a cloud, else "". */
  private cloudNote(aircraftId: string, maneuverId: string): string {
    if (this.duel === undefined) {
      return "";
    }
    const option = duelMoveOptions(this.duel, aircraftId, getDuelProfile).find(
      (entry) => entry.maneuverId === maneuverId,
    );
    return option !== undefined && isInDuelCloud(this.duel.clouds, option.result.final.hex)
      ? " · ☁ hidden in cloud, fly out next"
      : "";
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
    return this.pendingDuelOrder() !== undefined;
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
        // Guns are fixed in the nose: swing it onto the target, fire, then swing back.
        const noseAngle = await yawToward(this, fromView, {
          x: toView.container.x,
          y: toView.container.y,
        });
        effects.playFire(fromView, toView, event.quality, false, noseAngle);
        this.audio.play("gun", {
          pan: this.panAt(fromView.container.x),
          intensity: shotIntensity(event.quality),
        });
        await this.wait(reduced ? 0 : PRESENTATION.combat.fireBurstDuration);
        yawBack(this, fromView);
        continue;
      }

      if (event.type === "miss" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        const fromView = this.aircraftViews.get(event.shooterId);
        if (toView !== undefined && fromView !== undefined && effects !== undefined) {
          effects.playFire(fromView, toView, event.quality, true);
          effects.playMiss(toView);
        }
        lines.push(`${this.callsignOf(event.shooterId)} misses ${this.callsignOf(event.targetId)}`);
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
        lines.push(`${this.callsignOf(event.shooterId)} hits ${this.callsignOf(event.targetId)}`);
        await this.wait(reduced ? 0 : PRESENTATION.combat.hitFeedbackDuration);
        continue;
      }

      if (event.type === "damage") {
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
        lines.push(`${this.callsignOf(event.aircraftId)} goes down`);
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
        lines.push(`${this.callsignOf(event.aircraftId)} leaves the fight`);
      }
    }

    if (lines.length > 0) {
      this.moveLog.push(...lines.map((line) => `  ${line}`));
      this.renderMoveLog();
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
    if (!this.debugFlags.ai || this.duel === undefined) {
      this.debugOverlay.setAiText("");
      return;
    }
    const enemy = PLAYER_SIDE === "allied" ? "central" : "allied";
    this.debugOverlay.setAiText(
      `AI evaluation (${enemy}): ${evaluateDuel(this.duel, enemy, getDuelProfile).toFixed(0)}`,
    );
  }

  private callsignOf(aircraftId: string): string {
    const aircraft = getAircraft(this.battle, aircraftId);
    return aircraft === undefined ? aircraftId : aircraftCallsign(aircraft, this.battle.aircraft);
  }

  private heartsFor(aircraft: AircraftState): string {
    const pilot = this.pilotOf(aircraft.id);
    const max =
      pilot === undefined ? (getDuelProfile(aircraft.typeId)?.hitPoints ?? 0) : pilotMaxHits(pilot);
    const left = this.duel?.hits[aircraft.id] ?? 0;
    return "♥".repeat(left) + "♡".repeat(Math.max(0, max - left));
  }

  private updateDebugMeta(): void {
    if (this.debugOverlay === undefined) {
      return;
    }
    const lines: string[] = [];
    if (this.debugFlags.seed) {
      lines.push(
        `Seed ${String(this.battle.seed)}  turn ${String(this.battle.turn)}  AI ${String(this.enemyLevel())} ${AI_DIFFICULTY_LABELS[this.enemyLevel()].name}`,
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

  /** Both sides at a glance: hearts, and who has already flown this round. */
  private updateOrderRoster(): void {
    if (this.orderRosterEl === null) {
      return;
    }
    const lines = this.battle.aircraft.map((aircraft) => {
      const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
      const typeName = getAircraftType(aircraft.typeId)?.shortName ?? aircraft.typeId;
      const pilot = this.pilotOf(aircraft.id);
      const name = pilot === undefined ? typeName : `${pilot.name} (${typeName})`;
      const side = aircraft.side === PLAYER_SIDE ? "" : "enemy ";
      if (aircraft.destroyed) {
        return `${callsign} ${side}${name}  down`;
      }
      if (aircraft.disengaged) {
        return `${callsign} ${side}${name}  left the fight`;
      }
      const flown = this.duel?.moved.includes(aircraft.id) === true ? "  ✓" : "";
      return `${callsign} ${side}${name}  ${this.heartsFor(aircraft)}${flown}`;
    });
    this.orderRosterEl.textContent = lines.join("\n");
  }

  /** The AI level actually flying: training always uses the easiest. */
  private enemyLevel(): AiDifficulty {
    return this.trainingMode ? TRAINING_AI_LEVEL : this.aiDifficulty;
  }

  /** Show the instructor's note for the training flight (hidden in every other battle). */
  private updateCoach(): void {
    const panel = document.getElementById("coach");
    const active =
      this.trainingMode &&
      this.duel !== undefined &&
      !document.body.classList.contains("picking-scenario");
    document.body.classList.toggle("training", active);
    if (panel === null) {
      return;
    }
    panel.hidden = !active;
    const duel = this.duel;
    if (!active || duel === undefined) {
      return;
    }
    const result = evaluateBattle(this.battle, PLAYER_SIDE);
    const player = this.battle.aircraft.find((aircraft) => aircraft.side === PLAYER_SIDE);
    const enemy = this.battle.aircraft.find((aircraft) => aircraft.side !== PLAYER_SIDE);
    const hitsLost = (aircraft: AircraftState | undefined): number =>
      aircraft === undefined ? 0 : maxHitsFor(aircraft.typeId) - (duel.hits[aircraft.id] ?? 0);
    const pending = this.pendingDuelOrder();
    const selected = this.selectedAircraft();
    const facts: TrainingFacts = {
      outcome: result.outcome === "ongoing" ? undefined : result.outcome,
      playerToMove: !this.executing && this.duelPlayerMovableIds().size > 0,
      ownSelected: selected?.side === PLAYER_SIDE && this.maneuverPickerOpen,
      pending:
        pending === undefined
          ? undefined
          : (this.duelHintFor(pending.aircraftId, pending.maneuverId) ?? "none"),
      // Training is a duel: one player move per finished round, plus this round's if flown.
      movesFlown: duel.round - 1 + (player !== undefined && duel.moved.includes(player.id) ? 1 : 0),
      enemyHitsLost: hitsLost(enemy),
      playerHitsLost: hitsLost(player),
    };
    const note = coachNote(facts);
    if (panel.dataset.step === note.step) {
      return;
    }
    panel.dataset.step = note.step;
    const title = panel.querySelector(".coach-title");
    const text = panel.querySelector(".coach-text");
    if (title !== null) {
      title.textContent = note.title;
    }
    if (text !== null) {
      text.textContent = note.text;
    }
    panel.classList.remove("coach-new");
    void panel.offsetWidth;
    panel.classList.add("coach-new");
  }

  private updateHud(): void {
    this.updateScoreboard();
    this.updateCoach();
    const result = evaluateBattle(this.battle, PLAYER_SIDE);
    const finished = this.matchFinished();
    const playerTurn = this.duelPlayerMovableIds().size > 0;
    document.body.classList.toggle("phase-executing", this.executing);
    document.body.classList.toggle("match-victory", result.outcome === "victory");
    document.body.classList.toggle("match-defeat", result.outcome === "defeat");
    document.body.classList.toggle("match-draw", result.outcome === "draw");
    document.body.classList.toggle(
      "turn-enemy",
      this.duel !== undefined && !finished && !playerTurn,
    );
    this.audio.setEngine(this.scenario !== undefined && !finished, false);
    this.syncMatchBanner();

    const aiName = AI_DIFFICULTY_LABELS[this.enemyLevel()].name;
    const battleName = this.trainingMode
      ? "Training"
      : this.scenario === undefined
        ? ""
        : SCENARIOS[this.scenario].name;
    if (this.turnReadout !== null) {
      this.turnReadout.textContent =
        this.duel === undefined
          ? ""
          : `${battleName} · round ${String(this.duel.round)} · vs ${aiName}`;
    }
    if (this.phaseChip !== null) {
      this.phaseChip.textContent = finished
        ? result.outcome === "victory"
          ? "VICTORY"
          : result.outcome === "defeat"
            ? "DEFEAT"
            : "DRAW"
        : !playerTurn
          ? "ENEMY MOVE"
          : this.executing
            ? "FLYING"
            : this.ordersReady()
              ? "READY TO FLY"
              : "YOUR MOVE";
    }
    if (this.battleStatusEl !== null) {
      this.battleStatusEl.textContent = battleStatusText(result, playerTurn);
    }
    this.updateOrderRoster();
    this.updateAiDebug();
    this.updateDebugMeta();

    if (this.executeBtn !== null) {
      this.executeBtn.disabled = this.executing || finished || !this.ordersReady();
      this.executeBtn.textContent = this.executing ? "FLYING…" : "FLY ▶";
    }
    if (this.undoOrderBtn !== null) {
      this.undoOrderBtn.disabled = this.executing || finished || this.pendingMove === undefined;
    }
    if (this.hintBtn !== null) {
      this.hintBtn.disabled = this.executing || finished || this.duelPlayerMovableIds().size === 0;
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
    this.updateAircraftCard(aircraft);
  }

  /** INFO panel card: type, role, hearts and what the picked move will do. */
  private updateAircraftCard(aircraft: AircraftState | undefined): void {
    if (this.aircraftNameEl === null || this.aircraftStatsEl === null) {
      return;
    }
    if (aircraft === undefined) {
      this.aircraftNameEl.textContent = "";
      this.aircraftStatsEl.textContent = "";
      if (this.aircraftRoleEl !== null) {
        this.aircraftRoleEl.textContent = "";
      }
      if (this.maneuverPreviewEl !== null) {
        this.maneuverPreviewEl.textContent = "";
      }
      return;
    }
    const type = getAircraftType(aircraft.typeId);
    const profile = getDuelProfile(aircraft.typeId);
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    const owner = aircraft.side === PLAYER_SIDE ? "" : "Enemy ";
    this.aircraftNameEl.textContent = `${callsign}  ${owner}${type?.name ?? aircraft.typeId}`;
    if (this.aircraftRoleEl !== null) {
      this.aircraftRoleEl.textContent = type?.role ?? "";
    }
    this.aircraftStatsEl.textContent = [
      `ALT ${String(aircraft.altitude)}`,
      this.heartsFor(aircraft),
      profile === undefined
        ? ""
        : `guns ${String(profile.gunRange)} ahead, ${String(profile.gunEdgeRange)} across`,
    ]
      .filter((part) => part !== "")
      .join("  ·  ");

    if (this.maneuverPreviewEl === null) {
      return;
    }
    const pending = this.pendingMove;
    if (this.executing) {
      this.maneuverPreviewEl.textContent = "";
    } else if (this.matchFinished()) {
      this.maneuverPreviewEl.textContent = "Battle over: FLY AGAIN or pick another battle.";
    } else if (aircraft.destroyed || aircraft.disengaged) {
      this.maneuverPreviewEl.textContent = "Out of the fight";
    } else if (pending !== undefined && pending.aircraftId === aircraft.id) {
      const hint = this.duelHintFor(pending.aircraftId, pending.maneuverId);
      this.maneuverPreviewEl.textContent = `${getManeuver(pending.maneuverId)?.name ?? pending.maneuverId}: ${hintText(hint)}${this.cloudNote(pending.aircraftId, pending.maneuverId)}`;
    } else if (aircraft.side === PLAYER_SIDE) {
      this.maneuverPreviewEl.textContent = (profile?.maneuverIds ?? [])
        .map((id) => getManeuver(id)?.name ?? id)
        .join(" · ");
    } else {
      this.maneuverPreviewEl.textContent = "";
    }
  }

  private syncMatchBanner(): void {
    const banner = document.getElementById("match-banner");
    if (banner === null) {
      return;
    }
    const finished =
      this.scenario !== undefined &&
      !document.body.classList.contains("picking-scenario") &&
      !this.executing &&
      this.matchFinished();
    banner.hidden = !finished;
    if (!finished) {
      return;
    }
    const result = evaluateBattle(this.battle, PLAYER_SIDE);
    const title = document.getElementById("match-title");
    const detail = document.getElementById("match-detail");
    const lost = this.battle.aircraft.filter(
      (aircraft) => aircraft.side === PLAYER_SIDE && (aircraft.destroyed || aircraft.disengaged),
    ).length;
    const downed = this.battle.aircraft.filter(
      (aircraft) => aircraft.side !== PLAYER_SIDE && (aircraft.destroyed || aircraft.disengaged),
    ).length;
    if (title !== null) {
      title.textContent =
        result.outcome === "victory" ? "Victory" : result.outcome === "defeat" ? "Defeat" : "Draw";
    }
    if (detail !== null) {
      detail.textContent = this.campaignMode
        ? this.sortieReport()
        : `Enemy aircraft out: ${String(downed)} · yours lost: ${String(lost)} · ${String(this.duel?.round ?? 1)} rounds vs ${AI_DIFFICULTY_LABELS[this.enemyLevel()].name}`;
    }
    const again = document.getElementById("again-btn");
    if (again !== null) {
      again.textContent = this.campaignMode ? "CONTINUE" : "FLY AGAIN";
    }
  }

  private updateDock(aircraft: AircraftState | undefined): void {
    const duel = this.duel;
    if (this.dockPrimaryEl === null || this.dockOrderEl === null) {
      return;
    }
    if (duel === undefined || aircraft === undefined) {
      this.dockPrimaryEl.textContent = "Pick a battle";
      this.dockOrderEl.textContent = "";
      return;
    }
    const type = getAircraftType(aircraft.typeId);
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    this.dockPrimaryEl.textContent = [
      callsign,
      `${aircraft.side === PLAYER_SIDE ? "" : "enemy "}${type?.shortName ?? aircraft.typeId}`,
      `ALT ${String(aircraft.altitude)}`,
      this.heartsFor(aircraft),
    ].join("  ·  ");
    if (this.matchFinished()) {
      this.dockOrderEl.textContent = "Battle over";
      return;
    }
    const movable = this.duelPlayerMovableIds();
    if (movable.size === 0) {
      this.dockOrderEl.textContent =
        this.duelAiBurst > 1
          ? `Enemy flies ${String(this.duelAiBurst)} aircraft in a row: all yours have flown this round`
          : "Enemy is moving…";
      return;
    }
    const pending = this.pendingDuelOrder();
    if (pending !== undefined) {
      const hint = this.duelHintFor(pending.aircraftId, pending.maneuverId);
      this.dockOrderEl.textContent = `${this.callsignOf(pending.aircraftId)} ${getManeuver(pending.maneuverId)?.name ?? pending.maneuverId}: ${hintText(hint)}${this.cloudNote(pending.aircraftId, pending.maneuverId)} · tap it again or FLY`;
      return;
    }
    if (aircraft.side !== PLAYER_SIDE) {
      this.dockOrderEl.textContent = type?.role ?? "";
      return;
    }
    if (duel.moved.includes(aircraft.id)) {
      this.dockOrderEl.textContent = `${callsign} has flown this round: tap another of yours`;
      return;
    }
    const inARow = duelMovesInARow(duel);
    this.dockOrderEl.textContent =
      inARow > 1
        ? `The enemy has flown everything: fly your ${String(inARow)} in a row. Tap a ghost`
        : movable.size > 1
          ? `${String(movable.size)} of yours can fly: tap one, then a ghost`
          : "Tap a ghost to pick the move";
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
    const zoom = this.cameras.main.zoom;
    const picked =
      this.pendingMove?.aircraftId === aircraft.id ? this.pendingMove.maneuverId : undefined;
    // The pose is part of the key: two turns can offer the same list at the same zoom.
    const pose = `${String(aircraft.hex.q)},${String(aircraft.hex.r)},${String(aircraft.heading)},${String(aircraft.altitude)}`;
    // Duel hints depend on where the enemies are, so their moves invalidate the ghosts too.
    const duelStamp =
      this.duel === undefined ? "" : `${String(this.duel.round)}.${String(this.duel.moved.length)}`;
    const key = `${aircraft.id}|${pose}|${duelStamp}|${picked ?? ""}|${options
      .map((option) => option.definition.id)
      .join(",")}|${String(Math.round(zoom * 16))}`;
    if (key === this.lastGhostKey) {
      return;
    }
    this.lastGhostKey = key;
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
    view.show(key, layoutGhostChoices(aircraft, inputs), aircraft.typeId, zoom, picked);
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

function battleStatusText(result: BattleResult, playerTurn: boolean): string {
  if (result.outcome === "victory") {
    return result.enemy === "disengaged"
      ? "Victory: every enemy left the fight"
      : "Victory: every enemy aircraft is down";
  }
  if (result.outcome === "defeat") {
    return result.player === "disengaged"
      ? "Defeat: all your aircraft left the fight"
      : "Defeat: all your aircraft are down";
  }
  if (result.outcome === "draw") {
    return "Draw: both sides are out";
  }
  return playerTurn ? "Your move" : "Enemy move";
}

/** Plain words for a ghost hint, used in the dock and the INFO card. */
function hintText(hint: GhostHint | undefined): string {
  switch (hint) {
    case "shoot":
      return "✛ your guns fire";
    case "danger":
      return "! you will be fired on";
    case "trade":
      return "⇄ both sides fire";
    case "threat":
      return "⚠ safe now, the enemy can hit you next";
    case "shoot-threat":
      return "✛ you fire, ⚠ the enemy can answer";
    case undefined:
      return "safe";
  }
}

function isHudPointer(pointer: Input.Pointer): boolean {
  if (
    document.body.classList.contains("picking-scenario") ||
    document.body.classList.contains("help-open")
  ) {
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
      "button, #hud, #planning-dock, #scenario-picker, #debug-panel, #chrome, #help-panel, #match-banner",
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
