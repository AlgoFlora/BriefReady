// The browser trial never imports the provider implementation.
export const isLlmConfigured=()=>false
export const escapeDelimiterTags=(text:string)=>text
export async function callStructuredLlm(){throw Error("External models are disabled for local trials.")}
