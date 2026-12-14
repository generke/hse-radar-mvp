"use client";

import { useEffect, useState } from "react";
import { activityEvent, type Activity } from "@/lib/upload-progress";

export function SectionPlaceholder(){
  return <div className="motion-placeholder" role="status" aria-label="Загружаем раздел…">
    <div className="motion-head"/><div className="motion-lines">
      {[0,1,2,3].map(key=><div key={key}><i/><i/><i/></div>)}
    </div>
  </div>
}

export function MotionFeedback(){
  const [success,setSuccess]=useState<Activity|null>(null);
  const [pending,setPending]=useState<Activity[]>([]);
  useEffect(()=>{
    let timer:number|undefined;
    function receive(event:Event){
      const item=(event as CustomEvent<Activity>).detail;
      if(item.type==="saved"){
        window.clearTimeout(timer);
        setSuccess(item);
        timer=window.setTimeout(()=>setSuccess(null),1800);
      }else{
        setPending(old=>{
          const rest=old.filter(entry=>entry.id!==item.id);
          return item.type==="end"?rest:[...rest,item];
        });
      }
    }
    window.addEventListener(activityEvent,receive);
    return ()=>{window.clearTimeout(timer);window.removeEventListener(activityEvent,receive)};
  },[]);
  const transfer=pending.at(-1);
  return <div className="motion-feedback" role="status" aria-live="polite">
    {transfer?<div className="motion-transfer"><span>{transfer.percent===100?"Обработка файла…":"Загрузка файла…"}</span>
      {transfer.percent!=null&&<strong>{transfer.percent}%</strong>}
      <progress max={100} value={transfer.percent??undefined} aria-label="Передано"/>
    </div>:success?<div className="motion-success" key={success.id}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path pathLength="1" d="M4 12l5 5L20 6" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>
      Сохранено</div>:null}
  </div>;
}

export function SlowNavigation({retry}:{retry:()=>void}){
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setSlow(true),10000);
    return ()=>window.clearTimeout(timer);
  },[]);
  return slow?<aside className="slow-notice" role="status">
    Загрузка занимает больше времени, чем обычно.
    <button className="button dark" type="button" onClick={retry}>Повторить</button>
  </aside>:null;
}
