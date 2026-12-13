import {test,expect,vi} from 'vitest'
import {checkRateLimit,resetRateLimitsForTests} from '@/lib/security/rate-limit'
import {sealLink,ownerLink} from '@/lib/security/auth'
import {createQuestionnaireLink,createUserAndWorkspace,createProjectRecord,resolveClientToken} from '@/lib/db/repositories'
import {resetDbForTests} from '@/lib/db'
import {runPipeline} from '@/lib/pipeline/orchestrator'
test('rate bucket recovers and link storage round trips',()=>{
 resetRateLimitsForTests()
 vi.useFakeTimers()
 try{
 expect(checkRateLimit('test',1).allowed).toBe(true)
 expect(checkRateLimit('test',1).allowed).toBe(false)
 vi.advanceTimersByTime(61000)
 expect(checkRateLimit('test',1).allowed).toBe(true)
 const sealed=sealLink('test-value')
 expect(sealed).not.toContain('test-value')
 expect(ownerLink(sealed)).toBe('test-value')
 }finally{vi.useRealTimers()}
})
test('client link expires',async()=>{
 process.env.BRIEFREADY_DB_PATH=':memory:'
 resetDbForTests()
 const user=createUserAndWorkspace({name:'Test',password:'test-only',email:'test@example.org'})
 const text='Build a small coffee shop website.'
 const snapshot=await runPipeline(text,{role:'freelancer',projectType:'website',language:'auto'})
 const project=createProjectRecord({workspaceId:user.workspaceId,ownerId:user.userId,name:'Coffee',originalText:text,snapshot})
 const link=createQuestionnaireLink({projectId:project.id,workspaceId:user.workspaceId,actorId:user.userId,questionOrder:[],expiresInDays:1})
 vi.useFakeTimers()
 try{
 vi.advanceTimersByTime(86401000)
 expect(resolveClientToken(link.rawToken).reason).toBe('expired')
 }finally{vi.useRealTimers()}
})
