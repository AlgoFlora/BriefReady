import {readFileSync} from 'node:fs'
import {getSessionUser} from '@/lib/security/auth'
export const dynamic='force-dynamic'
export async function GET(){
 if(!await getSessionUser())return Response.json({url:''},{status:401})
 let url=process.env.BRIEFREADY_CLIENT_URL||''
 if(!url)try{
 const state=JSON.parse(readFileSync('data/sharing.json','utf8'))
 if(Date.now()-state.updated<24000 && String(state.port)===String(process.env.PORT||'3000'))url=state.url
 }catch{}
 return Response.json({url},{headers:{'Cache-Control':'no-store'}})
}
