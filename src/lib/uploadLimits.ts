// Leave headroom for multipart headers and base64 encoding on Netlify.
export const hosted = process.env.BRIEFREADY_HOSTED === "true";
export const maxUploadMB = hosted ? 4 : 15;
export const MAX_UPLOAD_BYTES = maxUploadMB * 1024 * 1024;
