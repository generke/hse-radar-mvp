"use client";

import { MouseEvent, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { VisionCamera, VisionEvent } from "./module-panels";

import {changedRatio, nextEpisode, type Point} from "@/lib/vision-motion";
import {createHelmetDetector, helmetIoU, helmetModelConfigured, type HelmetDetection} from "@/lib/helmet-detector";
type DeviceCamera={deviceId:string;label:string;camera:VisionCamera};

export function LiveCameraMonitor({cameras,organizationId,supabaseUrl,supabaseKey,canManage,onEvent,onZone,onCamera}:{cameras:VisionCamera[];organizationId:string;supabaseUrl:string;supabaseKey:string;canManage:boolean;onEvent:(event:VisionEvent)=>void;onZone:(id:string,points:Point[])=>void;onCamera:(camera:VisionCamera)=>void}){
 const [feeds,setFeeds]=useState<DeviceCamera[]>([]),[starting,setStarting]=useState(false),[message,setMessage]=useState(""),[notifications,setNotifications]=useState(()=>typeof window==="undefined"||localStorage.getItem("hse-vision-notifications")!=="off");
 function toggleNotifications(){const next=!notifications;setNotifications(next);localStorage.setItem("hse-vision-notifications",next?"on":"off");if(next&&"Notification"in window&&Notification.permission==="default")Notification.requestPermission()}
 async function platformCamera(device:MediaDeviceInfo,index:number){
  const label=device.label||`Камера ${index+1}`, existing=cameras.find(camera=>camera.name===label)||cameras[index];
  if(existing)return existing;
  const created=await createClient(supabaseUrl,supabaseKey).from("vision_cameras").insert({organization_id:organizationId,name:label,location:index===0?"Камера устройства":"Подключённая камера",status:"online"}).select().single();
  if(created.error)throw created.error;onCamera(created.data as VisionCamera);return created.data as VisionCamera;
 }
 async function startAll(){
  setStarting(true);setMessage("");
  try{
   const permission=await navigator.mediaDevices.getUserMedia({video:true,audio:false});permission.getTracks().forEach(track=>track.stop());
   const devices=(await navigator.mediaDevices.enumerateDevices()).filter(item=>item.kind==="videoinput");
   const mapped:DeviceCamera[]=[];for(let index=0;index<devices.length;index++)mapped.push({deviceId:devices[index].deviceId,label:devices[index].label||`Камера ${index+1}`,camera:await platformCamera(devices[index],index)});
   setFeeds(mapped);if(!mapped.length)setMessage("Камеры не обнаружены.");
  }catch(error){setMessage(error instanceof Error?error.message:"Не удалось открыть камеры.")}
  setStarting(false);
 }
 return <section className="panel live-monitor security-wall"><div className="panel-title"><div><span className="eyebrow vision">SAFETY VISION CLOUD</span><h3>Центр видеоконтроля</h3><p className="muted">Встроенная камера запускается первой. Дополнительные камеры появляются отдельными экранами.</p></div><div className="vision-master-actions"><button type="button" className={`notification-switch ${notifications?"enabled":""}`} onClick={toggleNotifications}>{notifications?"🔔 Уведомления включены":"🔕 Уведомления выключены"}</button>{canManage&&<button type="button" className="button dark" onClick={startAll} disabled={starting}>{starting?"Подключение…":feeds.length?"Обновить камеры":"Подключить все камеры"}</button>}</div></div>
 <div className="vision-architecture"><span><b>EDGE</b> камера и анализ на объекте</span><i>→</i><span><b>CLOUD</b> события и журнал HSE Radar</span><i>→</i><span><b>ALERTS</b> уведомления в центре уведомлений</span></div>
 {feeds.length?<div className={`camera-wall ${feeds.length===1?"single":""}`}>{feeds.map(feed=><CameraFeed key={feed.deviceId} feed={{...feed,camera:cameras.find(camera=>camera.id===feed.camera.id)||feed.camera}} organizationId={organizationId} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} notifications={notifications} onEvent={onEvent} onZone={onZone}/>)}</div>:<div className="camera-wall-empty"><strong>Камеры ещё не подключены</strong><span>Нажмите «Подключить все камеры» и разрешите доступ. Видео анализируется в браузере. В журнал отправляется только фото при срабатывании.</span></div>}
 {message&&<div className="camera-alert">{message}<button type="button" onClick={()=>setMessage("")}>×</button></div>}</section>
}

function CameraFeed({feed,organizationId,supabaseUrl,supabaseKey,notifications,onEvent,onZone}:{feed:DeviceCamera;organizationId:string;supabaseUrl:string;supabaseKey:string;notifications:boolean;onEvent:(event:VisionEvent)=>void;onZone:(id:string,points:Point[])=>void}){
 const video=useRef<HTMLVideoElement>(null),analysis=useRef<HTMLCanvasElement>(null);
 const stream=useRef<MediaStream|null>(null),timer=useRef<number|null>(null),generation=useRef(0);
 const previous=useRef<Uint8ClampedArray|null>(null),episode=useRef({active:false,quiet:0});
 const pending=useRef(new Set<string>());
 const [running,setRunning]=useState(false),[drawing,setDrawing]=useState(false),[alert,setAlert]=useState("");
 const [sensitivity,setSensitivity]=useState(12),[ratio,setRatio]=useState("16 / 9"),[motion,setMotion]=useState(false);
 const [helmetOn,setHelmetOn]=useState(false),[helmetStatus,setHelmetStatus]=useState(""),[heads,setHeads]=useState<HelmetDetection[]>([]),[ppeAlarm,setPpeAlarm]=useState(false);
 const points=feed.camera.zone_points||[];
 const current=useRef({points,drawing,notifications,sensitivity,onEvent,name:feed.camera.name});
 current.current={points,drawing,notifications,sensitivity,onEvent,name:feed.camera.name};

 // Each feed owns a camera stream. Ignore late responses from an older start.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{void start();return stop},[feed.deviceId,feed.camera.id,organizationId]);
 useEffect(()=>{
  if(!running||!helmetOn)return;
  let disposed=false,timeout:number|undefined,detector:Awaited<ReturnType<typeof createHelmetDetector>>|undefined;
  let hits=0,last:HelmetDetection|undefined,ppeEpisode={active:false,quiet:0};
  async function poll(frame:HTMLCanvasElement){
   if(disposed||!detector)return;
   const v=video.current;
   try{
    if(v&&v.readyState>=2&&v.videoWidth&&v.videoHeight){
     const scale=Math.min(1,960/Math.max(v.videoWidth,v.videoHeight));
     frame.width=Math.round(v.videoWidth*scale);frame.height=Math.round(v.videoHeight*scale);
     const ctx=frame.getContext("2d");if(!ctx)throw new Error("Кадр камеры недоступен.");
     ctx.drawImage(v,0,0,frame.width,frame.height);
     const detections=await detector.detect(frame);if(disposed)return;
     setHeads(detections);
     const bare=detections.filter(item=>item.label==="no_helmet");
     const same=last&&bare.find(item=>helmetIoU(item,last!)>=.2);
     const match=same||bare[0];
     hits=match?(same?hits+1:1):0;last=match;
     const next=nextEpisode(ppeEpisode,ppeEpisode.active?Boolean(bare.length):hits>=3);
     if(next.active!==ppeEpisode.active)setPpeAlarm(next.active);
     ppeEpisode=next;
     if(next.started&&match)void emit("no_helmet",match.confidence*100,frame,"Автоматическое срабатывание: возможное отсутствие каски. Требуется проверка.");
    }
    if(!disposed)timeout=window.setTimeout(()=>void poll(frame),700);
   }catch(error){
    if(disposed)return;
    setHeads([]);setPpeAlarm(false);setHelmetStatus(error instanceof Error?error.message:"Анализ касок недоступен.");
    void detector.release().catch(()=>{});detector=undefined;
   }
  }
  void (async()=>{
   try{
    setHelmetStatus("Загрузка модели касок…");
    const loaded=await createHelmetDetector();
    if(disposed){await loaded.release();return}
    detector=loaded;setHelmetStatus("Каски: проверка включена");
    await poll(document.createElement("canvas"));
   }catch(error){if(!disposed)setHelmetStatus(error instanceof Error?error.message:"Модель касок недоступна.")}
  })();
  return ()=>{disposed=true;if(timeout!==undefined)window.clearTimeout(timeout);void detector?.release().catch(()=>{})};
 // Device lifecycle and explicit toggle control inference.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[running,helmetOn,feed.deviceId,feed.camera.id,organizationId]);
 function stop(){
  generation.current++;
  if(timer.current!==null)window.clearInterval(timer.current);
  timer.current=null;stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;
  if(video.current)video.current.srcObject=null;
  previous.current=null;episode.current={active:false,quiet:0};setMotion(false);setRunning(false);setHeads([]);setPpeAlarm(false);setHelmetStatus("");
 }
 async function start(){
  stop();setAlert("");
  const marker=generation.current;
  try{
   const media=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:feed.deviceId}},audio:false});
   if(marker!==generation.current||!video.current){media.getTracks().forEach(track=>track.stop());return}
   stream.current=media;video.current.srcObject=media;await video.current.play();
   if(marker!==generation.current)return;
   setRunning(true);timer.current=window.setInterval(detect,350);
  }catch(error){
   if(marker!==generation.current)return;
   stop();setAlert(error instanceof Error?error.message:"Камера недоступна");
  }
 }
 function detect(){
  const zone=current.current.points,v=video.current,canvas=analysis.current;
  if(!v||!canvas||v.readyState<2||zone.length<3||current.current.drawing){
   previous.current=null;
   if(episode.current.active)setMotion(false);
   episode.current={active:false,quiet:0};return;
  }
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return;
  ctx.drawImage(v,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data,old=previous.current;
  previous.current=pixels;if(!old)return;
  const score=changedRatio(pixels,old,canvas.width,canvas.height,zone);
  const next=nextEpisode(episode.current,score>=current.current.sensitivity);
  if(next.active!==episode.current.active)setMotion(next.active);
  episode.current=next;
  if(next.started)void emit("danger_zone",score,v,"Автоматическое срабатывание: движение внутри контура. Требуется проверка.");
 }
 async function emit(eventType:"danger_zone"|"no_helmet",confidence:number,frame:HTMLVideoElement|HTMLCanvasElement,notes:string){
  if(pending.current.has(eventType))return;
  pending.current.add(eventType);
  try{
   const name=current.current.name,notify=current.current.notifications;
   const started=new Date().toISOString();
   // Capture synchronously before any I/O so a later frame cannot become the evidence.
   const width=frame instanceof HTMLVideoElement?frame.videoWidth:frame.width;
   const height=frame instanceof HTMLVideoElement?frame.videoHeight:frame.height;
   if(!width||!height)throw new Error("Кадр камеры недоступен.");
   const capture=document.createElement("canvas");
   const scale=Math.min(1,960/Math.max(width,height));
   capture.width=Math.max(1,Math.round(width*scale));capture.height=Math.max(1,Math.round(height*scale));
   const ctx=capture.getContext("2d");if(!ctx)throw new Error("Кадр камеры недоступен.");
   ctx.drawImage(frame,0,0,capture.width,capture.height);
   const photo=await new Promise<Blob|null>(resolve=>capture.toBlob(resolve,"image/jpeg",0.83));
   if(!photo||photo.size>1024*1024)throw new Error("Не удалось подготовить фото.");
   const form=new FormData();form.set("organizationId",organizationId);form.set("cameraId",feed.camera.id);
   form.set("eventType",eventType);form.set("confidence",confidence.toFixed(2));form.set("notes",notes);
   form.set("notify",String(notify));form.set("occurredAt",started);form.set("photo",photo,"frame.jpg");
   const response=await fetch("/api/vision/events",{method:"POST",body:form});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||"Не удалось сохранить событие.");
   current.current.onEvent(result.event as VisionEvent);
   setAlert("Событие и фото сохранены в журнале.");
   if(notify&&"Notification"in window&&Notification.permission==="granted"){
    try{new Notification("HSE Radar · Safety Vision",{body:`${eventType==="danger_zone"?"Движение в опасной зоне":"Возможное отсутствие каски"} · ${name}`})}catch{/* Mobile browsers may not support the constructor. */}
   }
  }catch(error){
   setAlert(error instanceof Error?error.message:"Не удалось сохранить событие и фото.");
  }finally{pending.current.delete(eventType)}
 }
 function addPoint(event:MouseEvent<SVGSVGElement>){
  if(!drawing)return;
  const rect=event.currentTarget.getBoundingClientRect();
  const point={x:Number(((event.clientX-rect.left)/rect.width).toFixed(4)),y:Number(((event.clientY-rect.top)/rect.height).toFixed(4))};
  onZone(feed.camera.id,[...points,point]);
 }
 async function saveZone(){
  if(points.length<3)return;
  const result=await createClient(supabaseUrl,supabaseKey).from("vision_cameras").update({zone_points:points,status:"online"}).eq("id",feed.camera.id);
  if(result.error)return setAlert(result.error.message);
  setDrawing(false);setAlert("Контур сохранён. Контроль активен.");
 }
 return <article className={`camera-tile ${motion?"in-alert":""}`}>
  <header><div><strong>{feed.label}</strong><small>{feed.camera.location}</small></div><span className={`live-state ${running?"online":""}`}>{running?"● LIVE":"● OFFLINE"}</span></header>
  <div className={`live-frame ${motion?"zone-alarm":""}`} style={{aspectRatio:ratio}}>
   <video ref={video} muted playsInline onLoadedMetadata={e=>{const v=e.currentTarget;if(v.videoWidth&&v.videoHeight)setRatio(`${v.videoWidth} / ${v.videoHeight}`)}}/>
   <svg viewBox="0 0 1000 562" preserveAspectRatio="none" onClick={addPoint} aria-hidden="true"><polygon points={points.map(point=>`${point.x*1000},${point.y*562}`).join(" ")}/>{points.map((point,index)=><circle key={index} cx={point.x*1000} cy={point.y*562} r="8"/>)}</svg>
   {running&&helmetOn&&heads.map((head,index)=><div key={index} className={`vision-ppe-box ${head.label}`} style={{left:`${head.x*100}%`,top:`${head.y*100}%`,width:`${head.width*100}%`,height:`${head.height*100}%`}}><span>{head.label==="helmet"?"Каска надета":head.label==="no_helmet"?"Возможно без каски":"Каска не определена"} {Math.round(head.confidence*100)}%</span></div>)}
   {motion&&<div className="vision-live-alarm" role="status">● Движение в опасной зоне</div>}
   {running&&helmetOn&&ppeAlarm&&!motion&&<div className="vision-live-alarm" role="status">● Возможно без каски · проверить</div>}
   {!running&&<div className="camera-placeholder">Камера не запущена</div>}
  </div>
  <canvas ref={analysis} width={160} height={90} hidden/>
  <div className="camera-tile-controls"><label>Порог {sensitivity}%<input type="range" min="4" max="30" value={sensitivity} onChange={event=>setSensitivity(Number(event.target.value))}/></label><div><button type="button" onClick={()=>setDrawing(value=>!value)}>{drawing?"Завершить":"Задать зону"}</button><button type="button" disabled={!drawing} onClick={()=>onZone(feed.camera.id,[])}>Очистить</button><button type="button" disabled={points.length<3} onClick={saveZone}>Сохранить</button><button type="button" onClick={()=>running?stop():void start()}>{running?"Стоп":"Старт"}</button></div></div>
  <div className="vision-ppe-control"><button type="button" className="button secondary" disabled={!helmetModelConfigured} aria-pressed={helmetOn} onClick={()=>{setHeads([]);setPpeAlarm(false);setHelmetStatus("");setHelmetOn(!helmetOn)}}>{helmetOn?"Выключить проверку касок":"Включить проверку касок"}</button><small role="status">{!helmetModelConfigured?"Для проверки касок нужна совместимая модель.":helmetOn?helmetStatus:""}</small></div>
  {alert&&<div className="camera-alert compact" role="status">{alert}<button type="button" onClick={()=>setAlert("")} aria-label="Закрыть сообщение">×</button></div>}
 </article>
}
