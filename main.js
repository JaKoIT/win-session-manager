const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const { execSync, spawn } = require('child_process')
const fs = require('fs')
const keepass = require('./keepass.js')
const dpapi = require('./dpapi.js')

const CONFIG_PATH = path.join(app.getPath('userData'), 'hosts.json')

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    title: 'Win Session Manager',
    backgroundColor: '#1a1a2e'
  })
  win.loadFile('index.html')
  win.setMenuBarVisibility(false)
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// Load config
ipcMain.handle('load-config', () => {
  if (!fs.existsSync(CONFIG_PATH)) return { groups: [] }
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
  } catch { return { groups: [] } }
})

// Save config
ipcMain.handle('save-config', (event, config) => {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8')
  return true
})

// Start RDP session
ipcMain.handle('start-rdp', async (event, { host, username, password, keepassEntry }) => {
  try {
    let user = username
    let pass = password

    if (keepassEntry) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      const masterPw = dpapi.decrypt(cfg.masterPasswordEncrypted)
      const creds = await keepass.getPassword(cfg.kdbxPath, masterPw, keepassEntry)
      if (creds.success) {
        user = creds.username
        pass = creds.password
      }
    }

    const rdpDir = path.join(app.getPath('userData'), 'rdp')
    if (!fs.existsSync(rdpDir)) fs.mkdirSync(rdpDir, { recursive: true })
    const rdpFile = path.join(rdpDir, `${host.replace(/[^a-zA-Z0-9]/g, '_')}.rdp`)

    let rdpContent = `full address:s:${host}\nusername:s:${user || ''}\nauthentication level:i:0\nprompt for credentials:i:0\nignore certificate warnings:i:1\n`

    if (pass) {
      try {
        const b64 = dpapi.encryptRdpPassword(pass)
        const hex = dpapi.toRdpPasswordHex(b64)
        rdpContent += `password 51:b:${hex}\n`
      } catch (e) {
        console.log('RDP password encrypt error:', e.message)
      }
    }

    fs.writeFileSync(rdpFile, rdpContent, 'utf8')

    const regKey = `HKCU\\Software\\Microsoft\\Terminal Server Client`
    try {
      execSync(`reg add "${regKey}" /v "AuthenticationLevelOverride" /t REG_DWORD /d 0 /f`)
      execSync(`reg add "${regKey}" /v "WarnLegacyAccess" /t REG_DWORD /d 0 /f`)
    } catch {}
    try {
      execSync(`reg add "HKCU\\Software\\Microsoft\\Terminal Server Client\\Servers\\${host}" /v "CertHash" /t REG_BINARY /d 00 /f`)
      execSync(`reg add "HKCU\\Software\\Microsoft\\Terminal Server Client\\Servers\\${host}" /v "UsernameHint" /t REG_SZ /d "${user}" /f`)
    } catch {}

    const proc = spawn('mstsc', [rdpFile], { detached: true, stdio: 'ignore' })
    proc.unref()

    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Start SSH session
ipcMain.handle('start-ssh', async (event, { host, username, keepassEntry }) => {
  try {
    let user = username
    let pass = null

    if (keepassEntry) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      const masterPw = dpapi.decrypt(cfg.masterPasswordEncrypted)
      const creds = await keepass.getPassword(cfg.kdbxPath, masterPw, keepassEntry)
      if (creds.success) {
        user = creds.username
        pass = creds.password
      }
    }

    if (pass) {
      const { clipboard } = require('electron')
      clipboard.writeText(pass)
      setTimeout(() => clipboard.writeText(''), 30000)
    }

    const proc = spawn('cmd', ['/c', 'start', 'cmd', '/k', `ssh ${user}@${host}`], {
      detached: true, stdio: 'ignore'
    })
    proc.unref()
    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Start PowerShell session
ipcMain.handle('start-ps', async (event, { host, username, keepassEntry }) => {
  try {
    let user = username
    let pass = null

    if (keepassEntry) {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      const masterPw = dpapi.decrypt(cfg.masterPasswordEncrypted)
      const creds = await keepass.getPassword(cfg.kdbxPath, masterPw, keepassEntry)
      if (creds.success) {
        user = creds.username
        pass = creds.password
      }
    }

    const cmd = pass
      ? `$pw = ConvertTo-SecureString '${pass.replace(/'/g, "''")}' -AsPlainText -Force; $cred = New-Object System.Management.Automation.PSCredential('${user}', $pw); Enter-PSSession -ComputerName ${host} -Credential $cred`
      : `Enter-PSSession -ComputerName ${host} -Credential ${user}`

    const proc = spawn('cmd', ['/c', 'start', 'powershell', '-NoExit', '-Command', cmd], {
      detached: true, stdio: 'ignore'
    })
    proc.unref()
    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Ping check
ipcMain.handle('ping-host', (event, host) => {
  try {
    execSync(`ping -n 1 -w 1000 ${host}`, { stdio: 'ignore' })
    return true
  } catch { return false }
})

// KeePassXC available?
ipcMain.handle('keepass-available', async () => {
  return await keepass.isAvailable()
})

// Get credentials from KeePassXC
ipcMain.handle('keepass-get-credentials', async (event, url) => {
  try {
    const creds = await keepass.getCredentials(url)
    return { success: true, credentials: creds }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Setup: file dialog for KeePassXC database
ipcMain.handle('select-kdbx', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Select KeePassXC Database',
    filters: [{ name: 'KeePass Database', extensions: ['kdbx'] }],
    properties: ['openFile']
  })
  if (result.canceled) return null
  return result.filePaths[0]
})

// Save master password encrypted
ipcMain.handle('save-master-password', (event, password) => {
  try {
    const encrypted = dpapi.encrypt(password)
    const cfg = fs.existsSync(CONFIG_PATH)
      ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      : { groups: [] }
    cfg.masterPasswordEncrypted = encrypted
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Load master password decrypted
ipcMain.handle('get-master-password', () => {
  try {
    const cfg = fs.existsSync(CONFIG_PATH)
      ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      : {}
    if (!cfg.masterPasswordEncrypted) return null
    return dpapi.decrypt(cfg.masterPasswordEncrypted)
  } catch { return null }
})

// Search KeePass entries
ipcMain.handle('keepass-search', async (event, search) => {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    if (!cfg.kdbxPath || !cfg.masterPasswordEncrypted) return { success: false, error: 'Not configured' }
    const password = dpapi.decrypt(cfg.masterPasswordEncrypted)
    return await keepass.getCredentials(cfg.kdbxPath, password, search)
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Load KeePass entry details
ipcMain.handle('keepass-get-entry', async (event, entry) => {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
    const password = dpapi.decrypt(cfg.masterPasswordEncrypted)
    return await keepass.getPassword(cfg.kdbxPath, password, entry)
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Save KeePass DB path
ipcMain.handle('save-kdbx-path', (event, kdbxPath) => {
  try {
    const cfg = fs.existsSync(CONFIG_PATH)
      ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      : { groups: [] }
    cfg.kdbxPath = kdbxPath
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return { success: true }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Export config
ipcMain.handle('export-config', async (event, groupIndex) => {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
  const exportData = groupIndex !== null && groupIndex !== undefined
    ? { groups: [cfg.groups[groupIndex]] }
    : { groups: cfg.groups }

  const result = await dialog.showSaveDialog({
    title: 'Export Configuration',
    defaultPath: `win-session-manager-export-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
  if (result.canceled) return { success: false }
  fs.writeFileSync(result.filePath, JSON.stringify(exportData, null, 2), 'utf8')
  return { success: true }
})

// Import config
ipcMain.handle('import-config', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Import Configuration',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile']
  })
  if (result.canceled) return { success: false }
  try {
    const imported = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'))
    const cfg = fs.existsSync(CONFIG_PATH)
      ? JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))
      : { groups: [] }
    imported.groups.forEach(importedGroup => {
      const existing = cfg.groups.find(g => g.name === importedGroup.name)
      if (existing) {
        importedGroup.hosts.forEach(h => {
          if (!existing.hosts.find(eh => eh.host === h.host)) {
            existing.hosts.push(h)
          }
        })
      } else {
        cfg.groups.push(importedGroup)
      }
    })
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8')
    return { success: true, groups: imported.groups.length }
  } catch (e) {
    return { success: false, error: e.message }
  }
})

// Check if file exists
ipcMain.handle('check-file-exists', (event, filePath) => {
  return fs.existsSync(filePath)
})

// Open external URL
ipcMain.handle('open-url', (event, url) => {
  shell.openExternal(url)
})
