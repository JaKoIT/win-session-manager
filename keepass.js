const { execFileSync } = require('child_process')
const path = require('path')
const os = require('os')
const net = require('net')

const CLI_PATH = 'C:\\Program Files\\KeePassXC\\keepassxc-cli.exe'
const PIPE_NAME = `\\\\.\\pipe\\org.keepassxc.KeePassXC.BrowserServer_${os.userInfo().username}`

function isAvailable() {
  return new Promise((resolve) => {
    const socket = net.connect(PIPE_NAME, () => {
      socket.destroy()
      resolve(true)
    })
    socket.on('error', () => resolve(false))
    setTimeout(() => { socket.destroy(); resolve(false) }, 3000)
  })
}

async function getCredentials(dbPath, password, search) {
  try {
    const result = execFileSync(CLI_PATH, [
      'search',
      '--quiet',
      dbPath,
      search
    ], {
      input: password + '\n',
      encoding: 'utf8',
      timeout: 10000
    })
    const entries = result.trim().split('\n').filter(Boolean)
    return { success: true, entries }
  } catch (e) {
    if (e.stdout && e.stdout.includes('No results')) {
      return { success: true, entries: [] }
    }
    return { success: false, error: e.message }
  }
}

async function getPassword(dbPath, password, entry) {
  try {
    const result = execFileSync(CLI_PATH, [
      'show',
      '--quiet',
      '--show-protected',
      '-a', 'Username',
      '-a', 'Password',
      dbPath,
      entry
    ], {
      input: password + '\n',
      encoding: 'utf8',
      timeout: 10000
    })
    const lines = result.trim().split('\n').filter(Boolean)
    return { success: true, username: lines[0].trim(), password: lines[1].trim() }
  } catch (e) {
    return { success: false, error: e.message }
  }
}

module.exports = { isAvailable, getCredentials, getPassword }