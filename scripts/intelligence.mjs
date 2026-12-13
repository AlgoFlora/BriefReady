import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import path from 'node:path'
const require=createRequire(import.meta.url)
const modelDir=path.resolve('data/models')
async function model(task,id,install=false){
 const {pipeline,env}=await import('@huggingface/transformers')
 env.cacheDir=modelDir
 env.allowRemoteModels=install
 if(!install)env.localModelPath=modelDir+'/'
 return pipeline(task,id,{dtype:'q8',session_options:{intraOpNumThreads:3}})
}
const embed=['feature-extraction','Xenova/all-MiniLM-L6-v2']
const speech=['automatic-speech-recognition','Xenova/whisper-tiny.en']
if(process.argv[2]==='setup'){
 for(const [task,id] of [embed,speech]){await model(task,id,true);console.log(id+' ready')}
 process.exit(0)
}
const input=JSON.parse(readFileSync(0,'utf8'))
async function match(){
 const encode=await model(...embed)
 const topics=Object.keys(input.topics)
 const vectors=(await encode([input.text.slice(0,1800),...Object.values(input.topics),...input.questions],{pooling:'mean',normalize:true})).tolist()
 const [query,...others]=vectors
 const scores=others.map(row=>row.reduce((n,v,i)=>n+v*query[i],0))
 const best=Math.max(...scores.slice(0,topics.length))
 return {topic:best>=0.32?topics[scores.indexOf(best)]:'general',scores:scores.slice(topics.length)}
}
function decode(args){
 return execFileSync(require('@ffmpeg-installer/ffmpeg').path,['-nostdin','-loglevel','error','-protocol_whitelist','file,pipe','-threads','2','-i',input.file,...args,'pipe:1'],{maxBuffer:24000000,timeout:50000,windowsHide:true})
}
async function ocr(buffer){
 const {createWorker}=require('tesseract.js')
 const {langPath}=require('@tesseract.js-data/eng')
 const worker=await createWorker('eng',1,{langPath,cacheMethod:'none',gzip:true})
 try{return (await worker.recognize(buffer)).data.text.trim()}finally{await worker.terminate()}
}
async function media(){
 if(input.kind==='image'){
 const sharp=require('sharp')
 const png=await sharp(input.file,{limitInputPixels:36000000}).resize({width:1900,withoutEnlargement:true}).grayscale().normalize().png().toBuffer()
 return {text:await ocr(png),method:'Image text'}
 }
 const lines=[]
 try{
 const pcm=decode(['-t','300','-vn','-ar','16000','-ac','1','-f','f32le'])
 const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4)
 if(samples.some(a=>Math.abs(a)>.005)){
 const transcribe=await model(...speech)
 const result=await transcribe(samples,{chunk_length_s:25,stride_length_s:4,return_timestamps:true})
 for(const chunk of result.chunks??[])if(chunk.text.trim())lines.push({seconds:chunk.timestamp[0]||0,text:chunk.text.trim()})
 if(!lines.length && result.text.trim())lines.push({seconds:0,text:result.text.trim()})
 }
 }catch(err){if(input.kind==='audio')throw err}
 if(input.kind==='video'){
 for(const seconds of [0,10,30]){
 try{
 const frame=decode(['-ss',String(seconds),'-frames:v','1','-vf','scale=1280:-2','-vcodec','png','-f','image2pipe'])
 if(!frame.length)break
 const text=await ocr(frame)
 if(text.length>=5&&!lines.some(l=>l.text===text))lines.push({seconds,text,frame:true})
 }catch{break}
 }
 }
 return {text:lines.map(l=>l.text).join('\n'),lines,method:input.kind==='video'?'Video speech and selected frames':'Audio transcript'}
}
const result=input.kind==='match'?await match():await media()
process.stdout.write(JSON.stringify(result))

