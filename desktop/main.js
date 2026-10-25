const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

// The website the app opens. Change this and rebuild to point elsewhere.
const START_URL = 'https://mv-oxygen-trading.vercel.app/';

// A normal desktop Chrome user agent: it is NOT a script UA the site's
// firewall blocks, and it gives "Continue with Google" the best chance of
// being accepted (Google refuses obvious embedded browsers).
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';

function createWindow() {
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 380,
        minHeight: 560,
        title: 'MV Oxygen Trading',
        icon: path.join(__dirname, 'build', 'icon.ico'),
        backgroundColor: '#ffffff',
        autoHideMenuBar: true,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            // No developer tools in the app: no shortcut or menu can open them.
            devTools: false
        }
    });

    Menu.setApplicationMenu(null);
    win.loadURL(START_URL, { userAgent: USER_AGENT });

    // A link that opens a new window (target="_blank") goes to the real browser.
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/i.test(url)) {
            shell.openExternal(url);
        }
        return { action: 'deny' };
    });

    // tel:, mailto: and other non-web links open in their own app.
    win.webContents.on('will-navigate', (event, url) => {
        if (!/^https?:/i.test(url)) {
            event.preventDefault();
            shell.openExternal(url);
        }
    });
}

app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
