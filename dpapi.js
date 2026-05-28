const { execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const os = require('os')

function runPS(script) {
  const tmpFile = path.join(os.tmpdir(), `dpapi_${Date.now()}.ps1`)
  fs.writeFileSync(tmpFile, script, 'utf8')
  try {
    const result = execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${tmpFile}"`, { encoding: 'utf8' }).trim()
    return result
  } finally {
    try { fs.unlinkSync(tmpFile) } catch {}
  }
}

function encrypt(plaintext) {
  const b64 = Buffer.from(plaintext, 'utf8').toString('base64')
  const script = `
Add-Type -AssemblyName System.Security
$data = [System.Convert]::FromBase64String('${b64}')
$enc = [System.Security.Cryptography.ProtectedData]::Protect($data, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[System.Convert]::ToBase64String($enc)
`
  return runPS(script)
}

function decrypt(encrypted) {
  const script = `
Add-Type -AssemblyName System.Security
$data = [System.Convert]::FromBase64String('${encrypted}')
$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($data, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[System.Convert]::ToBase64String($dec)
`
  const b64 = runPS(script)
  return Buffer.from(b64, 'base64').toString('utf8')
}

function encryptRdpPassword(plaintext) {
  const script = `
Add-Type -AssemblyName System.Security
$data = [System.Text.Encoding]::Unicode.GetBytes('${plaintext.replace(/'/g, "''")}')
$enc = [System.Security.Cryptography.ProtectedData]::Protect($data, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[System.Convert]::ToBase64String($enc)
`
  const b64 = runPS(script)
  return b64.trim()
}

function toRdpPasswordHex(b64) {
  const buf = Buffer.from(b64, 'base64')
  return buf.toString('hex')
}

module.exports = { encrypt, decrypt, encryptRdpPassword, toRdpPasswordHex }