"use client"
import {useEffect,useState} from "react"
import {usePathname,useRouter} from "next/navigation"
import {Compass,ArrowRight} from "lucide-react"

const key="briefready.walk.v1"
type Tip={step:number,title:string,help:string,target:HTMLElement,go:()=>void,label:string}
export default function Walk(){
 const path=usePathname(),router=useRouter()
 const [tip,set]=useState<Tip|null>(null),[restart,reset]=useState(0)
 const [top,place]=useState(false)
 function stop(){
   localStorage.setItem(key,"off")
   sessionStorage.removeItem("walkProject")
   reset(n=>n+1)
 }
 useEffect(()=>{
   function start(){
     localStorage.removeItem(key)
     sessionStorage.removeItem("walkProject")
     reset(n=>n+1)
     router.push("/analysis/new")
   }
   window.addEventListener("restartWalk",start)
   return ()=>window.removeEventListener("restartWalk",start)
 },[router])
 useEffect(()=>{
   set(null)
   if(localStorage.getItem(key)==="off")return
   const project=path.split("/")[2]
   const recent=new URLSearchParams(location.search).get("recent")
   if(path==="/dashboard"&&recent)sessionStorage.setItem("walkProject",recent)
   if(path==="/analysis/new")sessionStorage.removeItem("walkProject")
   const returning=sessionStorage.getItem("walkProject")
   let stage="",last:HTMLElement|null=null
   const get=(s:string)=>document.querySelector<HTMLElement>(s)
   const tag=(s:string)=>get('[data-walk="'+s+'"]')
   const jump=(s:string)=>()=>router.push(s)
   const toMap=jump("/projects/"+project+"/intelligence")
   const next=(s:string)=>()=>{stage=s;update()}
   function show(step:number,target:HTMLElement|null,title:string,help:string,go?:()=>void,label="Continue"){
     if(!target)return
     return {step,target,title,help,go:go||(()=>target.click()),label}
   }
   function current():Tip|undefined{
     if(path==="/sign-in"||path==="/sign-up")return stage==="account"?undefined:show(1,get("form"),"Save your work","Sign in or create a workspace to start.",next("account"))
     if(path==="/"||path==="/dashboard"&&!recent)return show(1,tag("new")||get('a[href="/analysis/new"]'),"New project","Start here to turn a client message into a plan.")
     if(path==="/analysis/new"){
       const input=get("textarea") as HTMLTextAreaElement|null
       if(!input)return
       if(tag("create"))return show(3,tag("create"),"Create your project","Check the hidden names and numbers first.",undefined,"Create now")
       if(!input.value&&stage!=="type")return show(2,tag("samples"),"Try a sample","Pick a sample or continue to use your own message.",next("type"))
       if(((tag("name") as HTMLInputElement)?.value.trim().length||0)<2)return show(2,tag("name"),"Name your project","Type a short name or upload a .txt file below.",()=>tag("name")?.focus())
       if(input.value.trim().length<15||input.value.trim().length>10000)return show(2,input,"Add the message","Type 15 to 10,000 characters or upload a .txt file.",()=>input.focus())
       return show(3,tag("privacy"),"Check privacy","See which personal details will be hidden.")
     }
     if(path==="/projects"&&returning)return show(8,Array.from(document.querySelectorAll<HTMLElement>("[data-open]")).find(x=>x.dataset.open===returning)||null,"Open workspace","See the answers for this project.")
     if(path==="/projects/"+project||path==="/projects/"+project+"/questions"){
       if(returning===project&&tag("progress"))return show(9,tag("progress"),"Check progress","See what’s clear. Ask again if details are missing.",toMap,"Project map")
       if(tag("launch"))return show(4,tag("launch"),"Try the quiz","Your answers will be saved. For a real client, copy the link instead.",undefined,"Open quiz")
       if(tag("publish"))return show(4,tag("publish"),"Make a quiz link","Choose questions, then publish when ready.",undefined,"Publish link")
       if(tag("progress"))return show(4,tag("progress"),"Review the details","Open the questions if anything is missing.",tag("progress")?.querySelector('a[href$="/questions"]')?jump(path+"/questions"):toMap)
     }
     if(path.startsWith("/c/")&&(tag("exit")||tag("return"))){
       if(tag("return"))return show(7,tag("return"),"Answers saved","Go back to see this quiz in Recent activity.")
       if(tag("start"))return show(5,tag("start"),"Start the quiz","Choose what fits. You can change answers later.")
       if(tag("submit")&&tag("live")&&stage!=="send")return show(6,tag("live"),"Your preview","Check the plan below. Continue to review your answers.",next("send"))
       if(tag("submit")&&stage!=="review"&&tag("preview"))return show(6,tag("preview"),"Preview your plan","See how your answers changed the plan.",()=>{stage="review";tag("preview")?.click()})
       if(tag("submit"))return show(6,tag("submit"),"Review your answers","Check the preview and edit any answer before sending.",undefined,"Submit answers")
       if(tag("answer")&&stage!=="quiet")return show(5,tag("answer"),"Pick an answer","Tap Next after each choice. Preview shows your plan.",next("quiet"))
     }
     if(path==="/dashboard"&&recent)return show(7,tag("recent")||tag("activity"),"Recent activity","Your quiz is saved here. Find it in Projects.",jump("/projects"),"Projects")
     if(path.endsWith("/intelligence"))return show(10,tag("map"),"What comes first?","Follow the arrows. Tap a box to see what it needs.",jump("/projects/"+project+"/brief"),"Project brief")
     if(path.endsWith("/brief"))return show(11,tag("brief"),"Read the brief","Check the plan and tick off finished work.",jump("/learn"),"How it works")
     if(path==="/learn")return show(12,tag("learn"),"You’re ready","Use Tour to start again anytime.",stop,"Finish")
   }
   let title=""
   function position(){
     if(!last)return
     const r=last.getBoundingClientRect()
     place(r.bottom>innerHeight-200&&r.top>200)
   }
   function update(){
     const t=current()
     if(last===(t?.target||null)&&title===(t?.title||""))return
     last?.classList.remove("walk-focus")
     last=t?.target||null
     title=t?.title||""
     set(t||null)
     if(!last)return
     last.classList.add("walk-focus")
     const r=last.getBoundingClientRect()
     if(last!==document.activeElement&&!((document.activeElement?.matches("input[type=text],textarea"))&&path==="/analysis/new"&&!tag("create"))&&(r.top<85||r.bottom>innerHeight-196))last.scrollIntoView({block:r.height>innerHeight-240?"start":"center"})
     position()
   }
   const observer=new MutationObserver(update)
   observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["data-walk"]})
   document.addEventListener("input",update)
   window.addEventListener("resize",position)
   window.addEventListener("scroll",position)
   update()
   return ()=>{observer.disconnect();last?.classList.remove("walk-focus");document.removeEventListener("input",update);window.removeEventListener("resize",position);window.removeEventListener("scroll",position)}
 },[path,restart,router])
 if(!tip)return null
 return <><div aria-hidden className="h-52 print:hidden"/><aside aria-label="Project tour" aria-live="polite" className={"fixed print:hidden z-[90] right-3 sm:right-6 w-[min(330px,calc(100vw-24px))] rounded-2xl border border-indigo-200 bg-white p-4 text-slate-900 shadow-2xl "+(top?"top-3":"bottom-4")}>
 <div className="flex items-center gap-2 text-xs font-bold text-indigo-700"><Compass size={16}/> STEP {tip.step} OF 12 <progress className="ml-auto w-24 accent-indigo-600" value={tip.step} max={12}/></div>
 <h2 className="mt-2 font-bold">{tip.title}</h2><p className="mt-1 text-sm leading-5 text-slate-600">{tip.help}</p>
 <div className="mt-3 flex items-center justify-between text-sm"><button className="p-1 text-slate-600" onClick={stop}>Skip tour</button><button onClick={tip.go} className="flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white">{tip.label}<ArrowRight size={15}/></button></div>
 </aside></>
}
