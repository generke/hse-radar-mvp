export const activityEvent="radar:operation";
export type Activity={type:"upload"|"end"|"saved";id:number;percent?:number};
let serial=0;
function report(detail:Activity){
  window.dispatchEvent(new CustomEvent(activityEvent,{detail}));
}
export function saved(){report({type:"saved",id:++serial})}

// Keep the SDK's URL, multipart body and authentication headers. Use XHR only
// for Storage uploads, where fetch has no byte-level upload progress event.
export const progressFetch:typeof fetch=(input,init)=>{
  if(typeof window==="undefined"||typeof XMLHttpRequest==="undefined"||
    typeof input!=="string"||!input.includes("/storage/v1/object/")||
    !["POST","PUT"].includes(init?.method??"")||!(init?.body instanceof FormData))
    return fetch(input,init);
  const body=init.body;
  const id=++serial;
  return new Promise<Response>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    const abort=()=>xhr.abort();
    if(init.signal?.aborted){reject(new DOMException("Aborted","AbortError"));return}
    xhr.upload.onprogress=event=>{
      report({id,type:"upload",percent:event.lengthComputable&&event.total
        ?Math.floor(100*event.loaded/event.total):undefined});
    };
    xhr.open(init.method!,input);
    xhr.timeout=120000;
    new Headers(init.headers).forEach((value,name)=>xhr.setRequestHeader(name,value));
    xhr.onload=()=>{
      if(xhr.status<200||xhr.status>599){reject(new TypeError("Ошибка загрузки файла"));return}
      const headers=new Headers();
      for(const line of xhr.getAllResponseHeaders().split(/\r?\n/)){
        const i=line.indexOf(":");
        if(i>0)headers.append(line.slice(0,i),line.slice(i+1).trim());
      }
      resolve(new Response([204,205,304].includes(xhr.status)?null:xhr.responseText,
        {status:xhr.status,statusText:xhr.statusText,headers}));
    };
    xhr.onerror=()=>reject(new TypeError("Ошибка загрузки файла"));
    xhr.onabort=()=>reject(new DOMException("Aborted","AbortError"));
    xhr.ontimeout=()=>reject(new TypeError("Превышено время загрузки"));
    init.signal?.addEventListener("abort",abort,{once:true});
    xhr.onloadend=()=>init.signal?.removeEventListener("abort",abort);
    xhr.send(body);
    report({id,type:"upload",percent:0});
  }).finally(()=>report({id,type:"end"}));
};
