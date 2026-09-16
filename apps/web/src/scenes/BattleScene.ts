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
  availableManeuvers,
  calculateManeuverPath,
  createRng,
  evaluateFiringOpportunities,
  evaluateBattle,
  FIRING_TUNING,
  firingArcHexes,
  getAircraft,
  hasCompleteOrders,
  hexEquals,
  isOnBattleBoard,
  livingAircraft,
  getManeuver,
  orderFor,
  resolveTurn,
  type AircraftOrder,
  type AircraftState,
  type BattleEvent,
  type BattleResult,
  type BattleState,
  type DamageState,
  type Hex,
  type ManeuverDefinition,
  type ManeuverResult,
} from "@aces/game-core";
import { getAircraftCapabilities, getAircraftType } from "@aces/game-data";
import { Input, Scene } from "phaser";
import type { GameObjects } from "phaser";
import { HEADING_LABELS, SIDE_LABELS, aircraftTriangle } from "../aircraft-marker";
import { createAircraftView, paintAircraftView, placeAircraftView, aircraftCallsign, type AircraftView } from "../aircraft-view";
import {
  boardCenter,
  CAMERA_TUNING,
  clampZoom,
  fitZoom,
  isPanGesture,
  zoomAt,
} from "../camera-controls";
import {
  BOARD_COLUMNS,
  BOARD_ROWS,
  COLORS,
  COMBAT_HOLD_MS,
  HEX_SIZE,
  MANEUVER_HOLD_MS,
  MANEUVER_STEP_MS,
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
  axialToOddQOffset,
  boardPixelBounds,
  createRectangularBoard,
  hexCorners,
  hexToPixel,
  isOnRectangularBoard,
  pixelToHex,
  type PixelBounds,
} from "../hex-layout";
import { applyLayoutMode, cameraFitStrategy, cameraInsets } from "../layout";
import { renderManeuverBar } from "../maneuver-bar";
import { createEmptyBoard, createPrototypeBattle, nextBattleSeed, type ScenarioKind } from "../prototype-battle";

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
  private grid!: GameObjects.Graphics;
  private hexHighlight!: GameObjects.Graphics;
  private firingArcLayer!: GameObjects.Graphics;
  private tracerLayer!: GameObjects.Graphics;
  private ghostLayer!: GameObjects.Graphics;
  private aircraftHighlight!: GameObjects.Graphics;
  private readout: HTMLElement | null = null;
  private turnReadout: HTMLElement | null = null;
  private aircraftNameEl: HTMLElement | null = null;
  private aircraftStatsEl: HTMLElement | null = null;
  private maneuverPreviewEl: HTMLElement | null = null;
  private firingReadoutEl: HTMLElement | null = null;
  private battleStatusEl: HTMLElement | null = null;
  private orderRosterEl: HTMLElement | null = null;
  private maneuverBarEl: HTMLElement | null = null;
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

  public create(): void {
    this.grid = this.add.graphics().setDepth(0);
    this.firingArcLayer = this.add.graphics().setDepth(1);
    this.hexHighlight = this.add.graphics().setDepth(1.5);
    this.ghostLayer = this.add.graphics().setDepth(6);
    this.tracerLayer = this.add.graphics().setDepth(8);
    this.aircraftHighlight = this.add.graphics().setDepth(4);
    this.readout = document.getElementById("selection-readout");
    this.turnReadout = document.getElementById("turn-readout");
    this.aircraftNameEl = document.getElementById("aircraft-name");
    this.aircraftStatsEl = document.getElementById("aircraft-stats");
    this.maneuverPreviewEl = document.getElementById("maneuver-preview");
    this.firingReadoutEl = document.getElementById("firing-readout");
    this.battleStatusEl = document.getElementById("battle-status");
    this.orderRosterEl = document.getElementById("order-roster");
    this.maneuverBarEl = document.getElementById("maneuver-bar");
    const executeEl = document.getElementById("execute-btn");
    this.executeBtn = executeEl instanceof HTMLButtonElement ? executeEl : null;
    const resetEl = document.getElementById("reset-btn");
    this.resetBtn = resetEl instanceof HTMLButtonElement ? resetEl : null;
    const changeBattleEl = document.getElementById("change-battle-btn");
    this.changeBattleBtn = changeBattleEl instanceof HTMLButtonElement ? changeBattleEl : null;

    this.drawBoard();
    this.fitCamera();
    this.bindDifficultyButtons();
    this.showScenarioPicker();
    this.debugFlags = initialDebugFlags();
    this.debugOverlay = bindDebugOverlay(this.debugFlags, (flags) => {
      this.debugFlags = flags;
      this.refreshDebugPresentation();
    });
    this.bindCameraButtons();
    this.refreshDebugPresentation();

    if (this.executeBtn !== null) {
      this.executeBtn.onclick = (event) => {
        event.stopPropagation();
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
      this.cameras.main.setZoom(clampZoom(this.cameras.main.zoom * (1 - dy * CAMERA_TUNING.wheelZoom)));
    });

    this.scale.on("resize", this.fitCamera, this);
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
    this.cameraUserAdjusted = true;
    const zoom = this.cameras.main.zoom;
    this.cameras.main.setScroll(this.panStart.scrollX - dx / zoom, this.panStart.scrollY - dy / zoom);
  }

  private onPointerUp(pointer: Input.Pointer): void {
    const wasPinch = this.pinch !== undefined;
    if (!this.input.pointer1.isDown || !this.input.pointer2.isDown) {
      this.pinch = undefined;
    }
    if (this.panning || wasPinch) {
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
    this.selectAt(pointer.worldX, pointer.worldY);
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
    this.cameras.main.setZoom(clampZoom(this.pinch.zoom * (distance / this.pinch.distance)));
  }

  private bindCameraButtons(): void {
    const zoomIn = document.getElementById("zoom-in-btn");
    const zoomOut = document.getElementById("zoom-out-btn");
    const zoomFit = document.getElementById("zoom-fit-btn");
    if (zoomIn instanceof HTMLButtonElement) {
      zoomIn.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = true;
        this.cameras.main.setZoom(zoomAt(this.cameras.main.zoom, CAMERA_TUNING.buttonZoomFactor));
      };
    }
    if (zoomOut instanceof HTMLButtonElement) {
      zoomOut.onclick = (event) => {
        event.stopPropagation();
        this.cameraUserAdjusted = true;
        this.cameras.main.setZoom(zoomAt(this.cameras.main.zoom, 1 / CAMERA_TUNING.buttonZoomFactor));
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
    this.syncHexLabels();
    this.drawFiringArc();
    this.drawGhost();
    this.drawAircraftHighlight();
    this.updateHud();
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
    for (const view of this.aircraftViews.values()) {
      view.container.destroy(true);
    }
    this.aircraftViews.clear();

    this.battle = createPrototypeBattle(this.scenario, nextBattleSeed());
    this.playerOrders = [];
    this.selectPlayerAircraft();

    this.createAircraftViews();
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
    const tapped = pixelToHex({ x: worldX, y: worldY }, HEX_SIZE);
    if (!isOnRectangularBoard(tapped, this.battle.columns, this.battle.rows)) {
      return;
    }

    this.selectedHex = tapped;
    this.selectedAircraftId = aircraftAt(this.battle, tapped)?.id;
    this.selectedManeuverId = orderFor(this.playerOrders, this.selectedAircraftId ?? "")?.maneuverId;
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.drawGhost();
    this.updateHud();
  }

  private drawBoard(): void {
    this.grid.clear();
    for (const h of this.boardHexes) {
      const { col, row } = axialToOddQOffset(h);
      const fill = (col + row) % 2 === 0 ? COLORS.hexEven : COLORS.hexOdd;
      this.drawHex(this.grid, h, fill, COLORS.hexStroke, 2);
    }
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
      3,
    );
  }

  private drawFiringArc(): void {
    this.firingArcLayer.clear();
    if (this.executing) {
      return;
    }
    const subjects = this.debugFlags.arcs
      ? livingAircraft(this.battle)
      : [this.selectedAircraft()].filter((aircraft): aircraft is AircraftState => aircraft !== undefined);
    const alpha = this.debugFlags.arcs ? 0.14 : 0.22;
    for (const aircraft of subjects) {
      if (aircraft.destroyed || aircraft.disengaged) {
        continue;
      }
      for (const cell of firingArcHexes(aircraft.hex, aircraft.heading)) {
        this.drawHex(this.firingArcLayer, cell, COLORS.firingFill, COLORS.firingStroke, 2, alpha);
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
      const extras =
        this.debugFlags.ids ||
        this.debugFlags.heading ||
        this.debugFlags.altitude ||
        this.debugFlags.energy;
      paintAircraftView(
        view,
        aircraft,
        aircraftCallsign(aircraft, this.battle.aircraft),
        {
          selected: aircraft.id === this.selectedAircraftId && !this.executing,
          ordered:
            aircraft.side === PLAYER_SIDE &&
            orderFor(this.playerOrders, aircraft.id) !== undefined,
          ...(extras
            ? {
                labelText: debugAircraftLine(
                  this.debugFlags,
                  aircraft,
                  aircraftCallsign(aircraft, this.battle.aircraft),
                ),
              }
            : {}),
        },
      );
    }
  }

  private drawAircraftHighlight(): void {
    this.aircraftHighlight.clear();
    if (this.executing) {
      this.syncAircraftViews();
      return;
    }
    for (const aircraft of livingAircraft(this.battle, PLAYER_SIDE)) {
      const ordered = orderFor(this.playerOrders, aircraft.id) !== undefined;
      const selected = aircraft.id === this.selectedAircraftId;
      if (!ordered && !selected) {
        continue;
      }
      const center = hexToPixel(aircraft.hex, HEX_SIZE);
      this.aircraftHighlight.lineStyle(
        selected ? 4 : 3,
        selected ? COLORS.selectedStroke : COLORS.orderedStroke,
        1,
      );
      this.aircraftHighlight.strokeCircle(center.x, center.y, HEX_SIZE * (selected ? 0.72 : 0.62));
    }
    const inspected = this.selectedAircraft();
    if (
      inspected !== undefined &&
      inspected.side !== PLAYER_SIDE &&
      !inspected.destroyed &&
      !inspected.disengaged
    ) {
      const center = hexToPixel(inspected.hex, HEX_SIZE);
      this.aircraftHighlight.lineStyle(4, COLORS.selectedStroke, 1);
      this.aircraftHighlight.strokeCircle(center.x, center.y, HEX_SIZE * 0.72);
    }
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

  private playerManeuvers(): { definition: ManeuverDefinition; result: ManeuverResult }[] {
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

    const options: { definition: ManeuverDefinition; result: ManeuverResult }[] = [];
    for (const definition of availableManeuvers(
      aircraft,
      aircraftType.agility,
      aircraftType.maneuverIds,
    )) {
      const result = calculateManeuverPath(aircraft, definition, aircraftType.agility);
      if (result !== undefined) {
        options.push({ definition, result });
      }
    }
    return options;
  }

  private selectedPreview():
    { definition: ManeuverDefinition; result: ManeuverResult } | undefined {
    return this.playerManeuvers().find(
      (option) => option.definition.id === this.selectedManeuverId,
    );
  }

  private selectManeuver(id: string): void {
    const aircraft = this.selectedAircraft();
    if (aircraft === undefined || aircraft.side !== PLAYER_SIDE || this.executing) {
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
    const fillAlpha = selected ? 0.18 : 0.08;
    const lineAlpha = selected ? 0.9 : 0.4;
    for (const step of result.steps) {
      this.drawHex(this.ghostLayer, step.hex, fill, stroke, selected ? 2 : 1, fillAlpha);
    }

    const start = hexToPixel(aircraft.hex, HEX_SIZE);
    this.ghostLayer.lineStyle(selected ? 3 : 2, stroke, lineAlpha);
    this.ghostLayer.beginPath();
    this.ghostLayer.moveTo(start.x, start.y);
    for (const step of result.steps) {
      const point = hexToPixel(step.hex, HEX_SIZE);
      this.ghostLayer.lineTo(point.x, point.y);
    }
    this.ghostLayer.strokePath();

    this.paintAircraftMarker(
      this.ghostLayer,
      result.final.hex,
      result.final.heading,
      fill,
      stroke,
      selected ? 2 : 1,
    );
  }

  private paintAircraftMarker(
    graphics: GameObjects.Graphics,
    hexPos: Hex,
    heading: AircraftState["heading"],
    fill: number,
    stroke: number,
    lineWidth: number,
  ): void {
    const center = hexToPixel(hexPos, HEX_SIZE);
    const triangle = aircraftTriangle(center, heading);
    const first = triangle[0];
    if (first === undefined) {
      return;
    }
    graphics.fillStyle(fill, 0.45);
    graphics.lineStyle(lineWidth, stroke, 1);
    graphics.beginPath();
    graphics.moveTo(first.x, first.y);
    for (let i = 1; i < triangle.length; i += 1) {
      const point = triangle[i];
      if (point === undefined) {
        continue;
      }
      graphics.lineTo(point.x, point.y);
    }
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
  }

  private async executeTurn(): Promise<void> {
    if (this.executing || this.matchFinished() || this.scenario === undefined || !hasCompleteOrders(this.battle, PLAYER_SIDE, this.playerOrders)) {
      return;
    }

    this.executing = true;
    this.drawGhost();
    this.drawHexHighlight();
    this.drawFiringArc();
    this.drawAircraftHighlight();
    this.updateHud();

    const result = resolveTurn(
      this.battle,
      this.playerOrders,
      chooseEnemyOrders(this.battle, "central", createAiRng(this.battle), this.aiTuning()),
      createRng(this.battle.seed + this.battle.turn),
      getAircraftCapabilities,
    );

    await this.playMoveEvents(result.events);
    this.battle = result.state;
    this.playerOrders = [];
    this.selectedManeuverId = undefined;
    const selected = this.selectedAircraft();
    if (selected !== undefined && !selected.destroyed && !selected.disengaged) {
      this.selectedHex = selected.hex;
    }
    this.executing = false;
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
    for (const [index, stepIndex] of stepIndexes.entries()) {
      this.executionStepText = `Step ${String(index + 1)}/${String(stepIndexes.length)}`;
      this.updateDebugMeta();
      await this.playStep(movesByStep.get(stepIndex) ?? []);
      await this.playCombat(combatByStep.get(stepIndex) ?? [], wrecked);
    }
    this.executionStepText = "";
    this.updateDebugMeta();
  }

  private playStep(moves: Extract<BattleEvent, { type: "move" }>[]): Promise<void> {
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

      for (const move of moves) {
        const view = this.aircraftViews.get(move.aircraftId);
        const aircraft = getAircraft(this.battle, move.aircraftId);
        if (view === undefined || aircraft === undefined) {
          finish();
          continue;
        }

        this.paintView(
          view,
          {
            heading: move.heading,
            side: aircraft.side,
            altitude: move.altitude,
            destroyed: aircraft.destroyed,
            disengaged: aircraft.disengaged,
          },
          aircraft,
        );
        const to = hexToPixel(move.to, HEX_SIZE);
        this.tweens.add({
          targets: view.container,
          x: to.x,
          y: to.y,
          duration: hexEquals(move.from, move.to) ? MANEUVER_HOLD_MS : MANEUVER_STEP_MS,
          ease: "Sine.easeInOut",
          onComplete: finish,
        });
      }
    });
  }

  private async playCombat(events: CombatPlaybackEvent[], wrecked: Set<string>): Promise<void> {
    if (events.length === 0) {
      return;
    }

    this.tracerLayer.clear();
    const labels: GameObjects.Text[] = [];
    const lines: string[] = [];
    let currentFire: Extract<BattleEvent, { type: "fire" }> | undefined;

    for (const event of events) {
      if (event.type === "fire") {
        currentFire = event;
        const fromView = this.aircraftViews.get(event.shooterId);
        const toView = this.aircraftViews.get(event.targetId);
        if (fromView === undefined || toView === undefined) {
          continue;
        }
        const color =
          event.quality === "excellent" ? 0xe74c3c : event.quality === "good" ? 0xe67e22 : 0xf4d03f;
        const x1 = fromView.container.x;
        const y1 = fromView.container.y;
        const x2 = toView.container.x;
        const y2 = toView.container.y;
        this.tracerLayer.lineStyle(3, color, 1);
        this.tracerLayer.lineBetween(x1, y1, x2, y2);
        this.tracerLayer.fillStyle(color, 1);
        this.tracerLayer.fillCircle(x2, y2, 6);
        labels.push(
          this.add
            .text((x1 + x2) / 2, (y1 + y2) / 2 - 18, event.quality.toUpperCase(), {
              fontFamily: "ui-monospace, Consolas, monospace",
              fontSize: "13px",
              color: "#fff6d8",
              stroke: "#1b1208",
              strokeThickness: 3,
            })
            .setOrigin(0.5)
            .setDepth(9),
        );
        continue;
      }

      if (event.type === "miss" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        if (toView !== undefined) {
          this.tracerLayer.lineStyle(2, 0x95a5a6, 0.9);
          this.tracerLayer.strokeCircle(toView.container.x, toView.container.y, 16);
          labels.push(
            this.add
              .text(toView.container.x, toView.container.y - 28, "MISS", {
                fontFamily: "ui-monospace, Consolas, monospace",
                fontSize: "16px",
                color: "#d5ddd6",
                stroke: "#1b1208",
                strokeThickness: 4,
              })
              .setOrigin(0.5)
              .setDepth(10),
          );
        }
        lines.push(`MISS ${event.shooterId} → ${event.targetId}`);
        continue;
      }

      if (event.type === "hit" && currentFire !== undefined) {
        const toView = this.aircraftViews.get(event.targetId);
        if (toView !== undefined) {
          this.tracerLayer.fillStyle(COLORS.hitFlash, 0.85);
          this.tracerLayer.fillCircle(toView.container.x, toView.container.y, 14);
          this.tracerLayer.lineStyle(2, 0xffffff, 0.95);
          this.tracerLayer.strokeCircle(toView.container.x, toView.container.y, 18);
          labels.push(
            this.add
              .text(toView.container.x, toView.container.y - 28, "HIT", {
                fontFamily: "ui-monospace, Consolas, monospace",
                fontSize: "16px",
                color: "#fff6d8",
                stroke: "#1b1208",
                strokeThickness: 4,
              })
              .setOrigin(0.5)
              .setDepth(10),
          );
        }
        lines.push(`HIT ${event.shooterId} → ${event.targetId}`);
        continue;
      }

      if (event.type === "damage") {
        lines.push(`${event.aircraftId} ${event.component} +${String(event.amount)}`);
        const toView = this.aircraftViews.get(event.aircraftId);
        if (toView !== undefined) {
          labels.push(
            this.add
              .text(toView.container.x, toView.container.y + 22, event.component.toUpperCase(), {
                fontFamily: "ui-monospace, Consolas, monospace",
                fontSize: "12px",
                color: "#e67e22",
                stroke: "#1b1208",
                strokeThickness: 3,
              })
              .setOrigin(0.5)
              .setDepth(10),
          );
        }
        continue;
      }

      if (event.type === "destroyed") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          this.paintView(
            view,
            {
              heading: aircraft.heading,
              side: aircraft.side,
              altitude: aircraft.altitude,
              destroyed: true,
              disengaged: false,
            },
            aircraft,
          );
        }
        lines.push(`DESTROYED ${event.aircraftId} (${event.reason})`);
        continue;
      }

      if (event.type === "disengaged") {
        wrecked.add(event.aircraftId);
        const aircraft = getAircraft(this.battle, event.aircraftId);
        const view = this.aircraftViews.get(event.aircraftId);
        if (view !== undefined && aircraft !== undefined) {
          this.paintView(
            view,
            {
              heading: aircraft.heading,
              side: aircraft.side,
              altitude: aircraft.altitude,
              destroyed: false,
              disengaged: true,
            },
            aircraft,
          );
        }
        lines.push(`DISENGAGED ${event.aircraftId}`);
      }
    }

    if (this.firingReadoutEl !== null && lines.length > 0) {
      this.firingReadoutEl.textContent = lines.join("\n");
    }

    await this.wait(COMBAT_HOLD_MS);
    this.tracerLayer.clear();
    for (const label of labels) {
      label.destroy();
    }
  }

  private paintView(
    view: AircraftView,
    pose: Pick<AircraftState, "heading" | "side" | "altitude" | "destroyed" | "disengaged">,
    aircraft: Pick<AircraftState, "id" | "side">,
  ): void {
    paintAircraftView(view, pose, aircraftCallsign(aircraft, this.battle.aircraft), {
      selected: false,
      ordered: false,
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
    if (this.debugFlags.step) {
      lines.push(this.executing ? (this.executionStepText === "" ? "Executing" : this.executionStepText) : "Planning");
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

    if (this.turnReadout !== null) {
      const aiName = AI_DIFFICULTY_LABELS[this.aiDifficulty].name;
      this.turnReadout.textContent = this.executing
        ? `Turn ${String(this.battle.turn)}  Executing · ${aiName}`
        : finished
          ? `Turn ${String(this.battle.turn)}  Finished · ${aiName}`
          : `Turn ${String(this.battle.turn)}  Planning · ${aiName}`;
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
      if (this.maneuverBarEl !== null) {
        this.maneuverBarEl.replaceChildren();
        this.maneuverBarEl.hidden = true;
      }
      return;
    }

    const definition = getAircraftType(aircraft.typeId);
    const callsign = aircraftCallsign(aircraft, this.battle.aircraft);
    this.aircraftNameEl.textContent = `${callsign}  ${definition?.name ?? aircraft.typeId}`;
    const condition = aircraft.destroyed
      ? "DESTROYED"
      : aircraft.disengaged
        ? "DISENGAGED"
        : `Altitude ${String(aircraft.altitude)}`;
    this.aircraftStatsEl.textContent =
      document.body.dataset.layout === "phone-landscape"
        ? [
            SIDE_LABELS[aircraft.side],
            condition,
            `E${String(aircraft.energy)}`,
            `Ammo ${String(aircraft.ammo)}`,
            HEADING_LABELS[aircraft.heading],
            damageSummary(aircraft.damage),
          ].join("  ")
        : [
            SIDE_LABELS[aircraft.side],
            condition,
            `Energy ${String(aircraft.energy)}`,
            `Ammo ${String(aircraft.ammo)}`,
            `Heading ${HEADING_LABELS[aircraft.heading]}`,
            `Damage ${damageSummary(aircraft.damage)}`,
          ].join("\n");

    const preview = this.selectedPreview();
    if (this.maneuverPreviewEl !== null) {
      if (this.executing) {
        this.maneuverPreviewEl.textContent = "Resolving turn…";
      } else if (this.matchFinished()) {
        this.maneuverPreviewEl.textContent = "Match over — RESTART BATTLE for another round";
      } else if (aircraft.destroyed) {
        this.maneuverPreviewEl.textContent = "Aircraft destroyed";
      } else if (aircraft.disengaged) {
        this.maneuverPreviewEl.textContent = "Aircraft left the map";
      } else if (preview === undefined) {
        this.maneuverPreviewEl.textContent =
          aircraft.side === PLAYER_SIDE ? "Tap a maneuver to assign an order" : "";
      } else {
        const { result, definition: maneuver } = preview;
        const lines = [
          `Order ${maneuver.name}`,
          `Path ${String(result.steps.length)} steps`,
          `Heading ${HEADING_LABELS[aircraft.heading]} → ${HEADING_LABELS[result.final.heading]}`,
          `Altitude ${String(aircraft.altitude)} → ${String(result.final.altitude)}`,
          `Energy ${String(aircraft.energy)} → ${String(result.final.energy)}`,
        ];
        if (!isOnBattleBoard(result.final.hex, this.battle.columns, this.battle.rows)) {
          lines.push("Leaves the map — disengages");
        }
        this.maneuverPreviewEl.textContent = lines.join("\n");
      }
    }

    if (this.firingReadoutEl !== null && !this.executing) {
      this.firingReadoutEl.textContent =
        aircraft.destroyed || aircraft.disengaged
          ? "No longer in action"
          : firingHudText(aircraft, this.battle.aircraft);
    }

    if (this.maneuverBarEl !== null) {
      renderManeuverBar(
        this.maneuverBarEl,
        this.playerManeuvers(),
        this.selectedManeuverId,
        (id) => {
          this.selectManeuver(id);
        },
        this.executing,
      );
    }
  }

  private fitCamera(): void {
    const { width, height } = this.scale;
    if (width <= 0 || height <= 0) {
      return;
    }

    const mode = applyLayoutMode(width, height);
    const insets = cameraInsets(mode);
    const viewWidth = Math.max(1, width - insets.left - insets.right);
    const viewHeight = Math.max(1, height - insets.top - insets.bottom);
    this.cameras.main.setViewport(insets.left, insets.top, viewWidth, viewHeight);
    this.cameras.main.removeBounds();
    const zoom = this.cameraUserAdjusted
      ? clampZoom(this.cameras.main.zoom)
      : fitZoom(viewWidth, viewHeight, this.bounds, { left: 0, right: 0, top: 0, bottom: 0 }, cameraFitStrategy(mode));
    this.cameras.main.setZoom(zoom);
    if (!this.cameraUserAdjusted) {
      const center = boardCenter(this.bounds);
      this.cameras.main.centerOn(center.x, center.y);
    }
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
  return target instanceof Element && target.closest("button, #hud, #planning-dock, #scenario-picker, #debug-panel, #chrome-buttons, #camera-controls") !== null;
}

type CombatPlaybackEvent = Extract<
  BattleEvent,
  { type: "fire" | "hit" | "miss" | "damage" | "destroyed" | "disengaged" }
>;

function isCombatPlaybackEvent(event: BattleEvent): event is CombatPlaybackEvent {
  return (
    event.type === "fire" ||
    event.type === "hit" ||
    event.type === "miss" ||
    event.type === "damage" ||
    event.type === "destroyed" ||
    event.type === "disengaged"
  );
}

function firingHudText(shooter: AircraftState, roster: readonly AircraftState[]): string {
  const lines = [`Forward arc ${String(FIRING_TUNING.maxRange)} hexes, 120°`];
  const shots = evaluateFiringOpportunities(shooter, roster);
  if (shots.length === 0) {
    lines.push("No firing opportunity");
    return lines.join("\n");
  }
  for (const shot of shots) {
    const target = roster.find((item) => item.id === shot.targetId);
    const name =
      target === undefined
        ? shot.targetId
        : `${aircraftCallsign(target, roster)} ${getAircraftType(target.typeId)?.name ?? shot.targetId}`;
    lines.push(
      `${shot.quality} on ${name}: range ${String(shot.range)}, ${shot.attackAngle}, ${shot.targetAspect}`,
    );
  }
  return lines.join("\n");
}

function damageSummary(damage: DamageState): string {
  const parts: string[] = [];
  if (damage.engine > 0) {
    parts.push(`engine ${String(damage.engine)}`);
  }
  if (damage.wings > 0) {
    parts.push(`wings ${String(damage.wings)}`);
  }
  if (damage.controls > 0) {
    parts.push(`controls ${String(damage.controls)}`);
  }
  if (damage.pilot > 0) {
    parts.push(`pilot ${String(damage.pilot)}`);
  }
  return parts.length === 0 ? "intact" : parts.join(", ");
}

function pinchDistance(a: Input.Pointer, b: Input.Pointer): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
