import { AUTO, Game, Scale } from "phaser";
import { COLORS } from "./config";
import { BattleScene } from "./scenes/BattleScene";
import "./style.css";

new Game({
  type: AUTO,
  parent: "game-container",
  backgroundColor: COLORS.background,
  input: {
    activePointers: 3,
  },
  scale: {
    mode: Scale.RESIZE,
    autoCenter: Scale.CENTER_BOTH,
  },
  scene: [BattleScene],
});
