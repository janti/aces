// Runs in the game page before it loads (sandboxed, CommonJS). Exposes only what the
// web game needs from the desktop shell: a way to quit. The page gets no Node access.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("acesDesktop", {
  quit: () => {
    ipcRenderer.send("aces:quit");
  },
});
