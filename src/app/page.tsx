"use client"
import {useState} from 'react'
import {ShieldCheck,ArrowRight,CheckCircle2,MessageSquareText,LockKeyhole,FileCheck2,GitBranch,HelpCircle,ArrowUpRight} from 'lucide-react'
import {SAMPLE_REQUESTS} from '@/lib/samples'
export default function Home(){
 const [step,choose]=useState(0),[choice,pick]=useState('')
 return <div className="br home"><nav className="row"><strong className="brand"><ShieldCheck/>BriefReady</strong><a href="/learn">How it works</a><a href="/proof">Test results</a><a href="/sign-in">Sign in</a><a className="primary" href="/sign-up">Get started <ArrowUpRight/></a></nav>
 <main className="hero"><section><small><i/> Client discovery for freelancers & teams</small><h1>Understand the project <em>before you start building.</em></h1><p>Paste a client message. Share a short quiz. Get a clear project plan you both agree on.</p>
 <div className="row"><a className="primary" href="/analysis/new">New project <ArrowRight/></a><a className="btn" href="/quick">Try sample</a></div>
 <p className="fine"><LockKeyhole/> Try a sample without an account. Sign in to save a project.</p></section>
 <article className="stage"><div className="panel example"><div className="row"><small>Interactive example</small><b>{step+1} / 3</b></div>
 <div className="bubble"><MessageSquareText/> {SAMPLE_REQUESTS[0].text}</div>
 {step===0?<><h2>What the client said</h2>{['Bakery website','Delivery and booking','“Modern” and “ASAP”'].map((x,i)=><div key={x} className="fact">{i===2?<HelpCircle/>:<CheckCircle2/>}{x}<b>{i===2?'Unclear':'Confirmed'}</b></div>)}</>:step===1?<><h2>What does “ASAP” mean for launch?</h2>{['Within two weeks','Next month','No fixed deadline'].map(x=><button key={x} className="option" aria-pressed={choice===x} onClick={()=>pick(x)}>{x}</button>)}</>:<><h2>Your draft brief</h2><p>Bakery website with delivery and booking.</p><p>Launch · {choice}</p><p>Still open · design, pages, budget and delivery rules</p></>}
 <button className="primary" disabled={step===1&&!choice} onClick={()=>{choose((step+1)%3);if(step===2)pick('')}}>{['Try a client question','See updated brief','Restart example'][step]} <ArrowRight/></button></div></article></main>
 <footer className="grid3">{[[ShieldCheck,'Evidence for every decision','Trace confirmed details to the client’s words.'],[GitBranch,'Questions that adapt','Follow-ups change with each answer.'],[FileCheck2,'A clear scope agreement','Keep approvals and changes on record.']].map(([Icon,t,p]:any)=><a href="/learn" key={t}><Icon/><h2>{t}</h2><p>{p}</p></a>)}</footer></div>
}


