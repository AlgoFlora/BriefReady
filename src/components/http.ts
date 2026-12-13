export async function api(path:string,data?:unknown,method=data?"POST":"GET"){
 const form=data instanceof FormData
 const res=await fetch('/api/'+path,{method,headers:form?{}:{"Content-Type":"application/json"},body:form?data:JSON.stringify(data)})
 const result=await res.json().catch(()=>({error:"Could not read the server response."}))
 if(!res.ok||result.error)throw Error(result.error||"Request failed")
 return result
}
export async function copy(value:string){
 try{await navigator.clipboard.writeText(value);alert("Copied")}catch{prompt("Copy this text",value)}
}
