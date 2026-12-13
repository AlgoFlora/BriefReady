const fs=require('node:fs'),crypto=require('node:crypto'),{spawn}=require('node:child_process')
fs.mkdirSync('data',{recursive:true})
if(!process.env.BRIEFREADY_SECRET){
 const key='data/local-secret'
 if(!fs.existsSync(key))fs.writeFileSync(key,crypto.randomBytes(40).toString('base64url'),{mode:0o600,flag:'wx'})
 process.env.BRIEFREADY_SECRET=fs.readFileSync(key,'utf8').trim()
}
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',process.env.APP_PORT||'3217'],{windowsHide:true,stdio:'inherit'})
app.on('exit',code=>process.exit(code||0))

