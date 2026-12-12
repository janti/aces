// Electron shell for Aces Over the Front: one window that plays the web build.
// The game is served from a private app:// origin (not file://) so fetch(), Web Audio
// sample loading and localStorage behave exactly as they do in the browser.

import { BrowserWindow, Menu, app, ipcMain, net, protocol } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCHEME = "app";
const ORIGIN = `${SCHEME}://game`;

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

/** The built web game: bundled as a resource when packaged, apps/web/dist in development. */
const gameRoot = app.isPackaged
  ? path.join(process.resourcesPath, "game")
  : path.join(import.meta.dirname, "..", "web", "dist");

function serveGame(request) {
  const url = new URL(request.url);
  const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.normalize(path.join(gameRoot, relative));
  // Never serve anything outside the game folder.
  if (url.host !== "game" || !file.startsWith(gameRoot + path.sep)) {
    return new Response("Not found", { status: 404 });
  }
  return net.fetch(pathToFileURL(file).toString());
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 480,
    fullscreen: app.isPackaged,
    backgroundColor: "#151815",
    title: "Aces Over the Front",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(import.meta.dirname, "preload.cjs"),
      // A desktop game may start its music without waiting for the first click.
      autoplayPolicy: "no-user-gesture-required",
    },
  });

  window.once("ready-to-show", () => {
    window.show();
  });

  // Keyboard: F11 toggles fullscreen; developer tools only in development.
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") {
      return;
    }
    if (input.key === "F11") {
      window.setFullScreen(!window.isFullScreen());
      event.preventDefault();
    } else if (!app.isPackaged && input.key === "F12") {
      window.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // The game never leaves its own origin and never opens windows.
  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) {
      event.preventDefault();
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  void window.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window !== undefined) {
      if (window.isMinimized()) {
        window.restore();
      }
      window.focus();
    }
  });

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle(SCHEME, serveGame);
    // QUIT in the game's menus; only the game's own page may ask.
    ipcMain.on("aces:quit", (event) => {
      if (event.senderFrame?.url.startsWith(`${ORIGIN}/`) === true) {
        app.quit();
      }
    });
    createWindow();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
