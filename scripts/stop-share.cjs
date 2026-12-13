const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const state=JSON.parse(fs.readFileSync('data/sharing.json','utf8'))
if(!Number.isInteger(state.pid)||state.pid<1||Date.now()-state.updated>24000)throw Error('No active relay in this project')
if(process.platform==='win32'){
 const script=`$ErrorActionPreference='Stop'
 $app=Get-CimInstance Win32_Process -Filter "ProcessId=${state.pid}"
 if ($app.Name -ne 'node.exe' -or $app.CommandLine -notmatch 'scripts[\\\\/]share[.]cjs') {throw 'Not a BriefReady relay'}
 $tunnels=Get-CimInstance Win32_Process -Filter "ParentProcessId=${state.pid} AND Name='cloudflared.exe'"
 Stop-Process -Id $app.ProcessId
 foreach($tunnel in $tunnels){Stop-Process -Id $tunnel.ProcessId -ErrorAction SilentlyContinue}
 `
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true})
}else{process.kill(state.pid,'SIGTERM')}
fs.writeFileSync('data/sharing.json',JSON.stringify({url:'',updated:0}))
console.log('Phone sharing stopped.')

