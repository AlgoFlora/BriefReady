// Only the client pages, their application assets and the client API cross this boundary.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process')
const os=require('node:os')
const port=Number(process.env.APP_PORT||3217)
const sharePort=Number(process.env.SHARE_PORT||3218)
const state=path.resolve('data/sharing.json')
const lan=process.argv.includes('--wifi')
const staticAsset=/^\/_next\/static\/[A-Za-z0-9_./%\[\]-]+\.(js|css|woff2)$/
const token=/^\/(api\/client|c)\/[A-Za-z0-9_-]{32}$/
const proxy=http.createServer((req,res)=>{
 const route=req.url.split('?')[0]
 const allowed=token.test(route)||staticAsset.test(route)||['/styles.png','/clinic.png'].includes(route)
 if(!allowed||/\.\.|%2e|%2f|%5c|%25/i.test(route)||!(req.method==='GET'||req.method==='POST'&&route.startsWith('/api/client/'))){res.writeHead(404);res.end('Open the full quiz link from your project owner.');return}
 const headers={'accept':route.startsWith('/c/')?'text/html':'*/*'}
 if(req.method==='POST'){
 const length=Number(req.headers['content-length'])
 if(!length||length>32000){res.writeHead(413);res.end();return}
 headers['content-type']='application/json';headers['content-length']=length
 }
 const client=http.request({host:'127.0.0.1',port,path:route,method:req.method,headers},reply=>{
 const h={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-frame-options':'DENY'}
 for(const name of ['content-type','content-security-policy'])if(reply.headers[name])h[name]=reply.headers[name]
 if(staticAsset.test(route))h['cache-control']='public, max-age=3600'
 res.writeHead(reply.statusCode,h);reply.pipe(res)
 })
 client.on('error',()=>{res.writeHead(503);res.end('Quiz server unavailable')})
 req.pipe(client)
})
let url='',child
function publish(){fs.writeFileSync(state,JSON.stringify({url,updated:Date.now(),port,pid:process.pid}))}
fs.mkdirSync('data',{recursive:true})
proxy.listen(sharePort,lan?'0.0.0.0':'127.0.0.1',()=>{
 if(lan){
 const address=Object.values(os.networkInterfaces()).flat().find(x=>x.family==='IPv4'&&!x.internal&&/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address))
 if(!address)throw Error('Connect to Wi-Fi before sharing.')
 url='http://'+address.address+':'+sharePort;publish();console.log(url);return
 }
 child=spawn(require('cloudflared').bin,['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:'+sharePort],{windowsHide:true,stdio:['ignore','pipe','pipe']})
 let pending=''
 function log(chunk){
 const text=String(chunk)
 const found=text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
 if(found)pending=found[0]
 if(pending&&text.includes('Registered tunnel connection')){url=pending;publish();console.log('Quiz sharing active',url)}
 if(text.includes('Retrying connection')){url='';publish()}
 if(text.includes('ERR'))console.error(text.slice(0,350))
 }
 child.stdout.on('data',log);child.stderr.on('data',log)
 child.on('exit',()=>{url='';publish();process.exit(1)})
})
setInterval(publish,8000)
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{url='';publish();child?.kill();process.exit()})
