/**
 * Training flight: a fixed Camel-against-Albatros duel against the easiest AI,
 * with an instructor's note that follows what the player is doing. Pure, so the
 * lesson order is unit-tested; the scene only gathers the facts and shows the note.
 */

import type { GhostHint } from "./maneuver-ghosts";

/** Fixed layout so every trainee meets the same opening (a few clouds, enemy ahead). */
export const TRAINING_SEED = 1917;
/** The instructor's sparring partner flies at the easiest level. */
export const TRAINING_AI_LEVEL = 1;

export interface TrainingFacts {
  outcome?: "victory" | "defeat" | "draw";
  /** The player may fly now (not the enemy's turn, no move playing). */
  playerToMove: boolean;
  /** The player's aircraft is selected, so its ghosts are showing. */
  ownSelected: boolean;
  /** Hint of the ghost the player picked: "none" when no gun fires, undefined before a pick. */
  pending?: GhostHint | "none";
  /** Moves the player has completed. */
  movesFlown: number;
  /** Hits the enemy has lost, and hits the player has lost. */
  enemyHitsLost: number;
  playerHitsLost: number;
}

export interface CoachNote {
  /** Stable id of the lesson, for tests and for spotting a change. */
  step: string;
  title: string;
  text: string;
}

const PICK_NOTES: Record<GhostHint | "none", CoachNote> = {
  shoot: {
    step: "pick-shoot",
    title: "A clean shot",
    text: "Green ✛: after this move your guns fire and the Albatros cannot answer. Tap the ghost again, or press FLY.",
  },
  "shoot-threat": {
    step: "pick-shoot-threat",
    title: "Shoot, but watch out",
    text: "You fire, but the amber ring means the Albatros can reach you on its next move. Fine if you are ahead on hits. Tap again or FLY.",
  },
  trade: {
    step: "pick-trade",
    title: "Head-on trade",
    text: "Half green, half red: both of you fire after this move. Every shot hits, so you both lose a heart. Tap again or FLY, or look for a cleaner ghost.",
  },
  danger: {
    step: "pick-danger",
    title: "Into its guns",
    text: "Red !: this ends inside the Albatros's lane and it fires on you. Pick another ghost unless you have no better one.",
  },
  threat: {
    step: "pick-threat",
    title: "Safe for now",
    text: "Amber ⚠: nobody fires now, but the Albatros can turn its guns on you with its next move. Tap again or FLY if nothing is better.",
  },
  none: {
    step: "pick-none",
    title: "A quiet move",
    text: "No ring: nobody fires, and the Albatros cannot reach you next move either. Use quiet moves to set up a shot. Tap again or FLY.",
  },
};

/** The instructor's note for the current moment of the training flight. */
export function coachNote(facts: TrainingFacts): CoachNote {
  if (facts.outcome === "victory") {
    return {
      step: "won",
      title: "Training complete",
      text: "You shot the Albatros down. Bigger fights use the same rules, plus choosing which of your aircraft flies. Try Quick battle or start a campaign from the main menu.",
    };
  }
  if (facts.outcome === "defeat") {
    return {
      step: "lost",
      title: "Shot down",
      text: "The Albatros got you this time. Avoid red ! ghosts and end your moves outside the orange shade. FLY AGAIN restarts the lesson.",
    };
  }
  if (facts.outcome === "draw") {
    return {
      step: "draw",
      title: "Nobody won",
      text: "Both of you are out of the fight. FLY AGAIN restarts the lesson.",
    };
  }
  if (!facts.playerToMove) {
    if (facts.movesFlown <= 1) {
      return {
        step: "enemy-first",
        title: "The enemy's move",
        text: "Sides take turns like chess: you fly one move, then the Albatros flies one. After every move, each gun with an enemy in its lane fires, and always hits. No dice.",
      };
    }
    return {
      step: "enemy",
      title: "The enemy's move",
      text: "Watch where the Albatros goes. Its red lane shows where it can fire.",
    };
  }
  if (facts.pending !== undefined) {
    return PICK_NOTES[facts.pending];
  }
  if (!facts.ownSelected) {
    return facts.movesFlown === 0
      ? {
          step: "select",
          title: "Welcome, pilot",
          text: "This is air chess: no dice, no luck. Your Camel is at the bottom, the Albatros ahead. Tap your Camel to see where it can fly.",
        }
      : {
          step: "select-again",
          title: "Your move",
          text: "Tap your Camel to see its moves.",
        };
  }
  if (facts.movesFlown === 0) {
    return {
      step: "ghosts",
      title: "Welcome, pilot",
      text: "Air chess: no dice, no luck. The ghost planes around your Camel are its moves, each drawn where it ends. Rings tell what follows: green ✛ you fire, red ! you are fired on, amber ⚠ the enemy can hit you next. Tap a ghost.",
    };
  }
  if (facts.movesFlown === 1) {
    return {
      step: "lanes",
      title: "Gun lanes",
      text: "The gold cone ahead of the Camel is its gun lane: 3 hexes straight ahead, 2 to the sides, at most one altitude apart. Get the Albatros into it, and stay out of its red one.",
    };
  }
  if (facts.movesFlown === 2) {
    return {
      step: "tail",
      title: "Get on its tail",
      text: "A shot from behind does 2 damage instead of 1, and each plane has only 3 hearts. The Camel turns tighter than the Albatros, so keep turning inside it.",
    };
  }
  if (facts.movesFlown === 3) {
    return {
      step: "clouds",
      title: "Clouds",
      text: "Grey clouds block every gun lane. A plane in a cloud cannot fire or be fired on, but it must leave the cloud on its next move.",
    };
  }
  if (facts.enemyHitsLost > 0 && facts.enemyHitsLost >= facts.playerHitsLost) {
    return {
      step: "ahead",
      title: "Keep the pressure on",
      text: "The Albatros is hurt. Look for another green ✛ ghost without an amber ring and finish it.",
    };
  }
  if (facts.playerHitsLost > 0) {
    return {
      step: "hurt",
      title: "You are hit",
      text: "The Camel is hurt. Break out of the red lane first, then turn back in. The orange shade shows every hex the Albatros can aim at next.",
    };
  }
  return {
    step: "hunt",
    title: "Hunt it down",
    text: "Look for a green ✛ ghost. If there is none, take a quiet move that sets up the next one.",
  };
}
