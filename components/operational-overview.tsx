"use client";

import { useMemo, useState } from "react";
import { type TaskEvidence, type TaskItem, type TeamMember } from "./product-panels";
import type { LearningAssignment, VisionEvent } from "./module-panels";
import type { SafetyIncident } from "./safety-records";
import { RiskCalendar } from "./risk-calendar";
import { useSearchParams } from "next/navigation";
import { taskStage } from "./task-stage";

type Risk = { id: string; date: string | number | null | undefined; title: string | number | null | undefined; detail: string };
type QueueItem = { id: string; title: string; detail: string; owner: string; date?: string | null; tone: "red" | "yellow" | "green"; module: "incidents" | "employees" | "tmc" | "documents" | "tasks" | "learning" | "vision"; kind: string };

const dateTone = (value?: string | number | null): "red" | "yellow" | "green" => {
  if (!value) return "green";
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Almaty"}).format(new Date());
  const days=(Date.parse(String(value).slice(0,10))-Date.parse(today))/86400000;
  return days < 0 ? "red" : days <= 30 ? "yellow" : "green";
};
const formatDate = (value?: string | number | null) => value ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(new Date(`${String(value).slice(0, 10)}T00:00:00`)) : "Без срока";

export function OperationalOverview({ incidents, evidence, risks, extraDeadlines, tasks, assignments, visionEvents, members, canOpen, open, add }: {
  incidents: SafetyIncident[];
  evidence: TaskEvidence[];
  risks: Risk[];
  extraDeadlines: Array<{id:string;title:string;detail:string;date?:string|null;module:"tmc"|"documents"}>;
  tasks: TaskItem[];
  assignments: LearningAssignment[];
  visionEvents: VisionEvent[];
  members: TeamMember[];
  canOpen: (section: string) => boolean;
  open: (section: string,id?:string) => void;
  add?: () => void;
}) {
  const params=useSearchParams();
  const filter=params.get("view")||"all";
  const [expanded,setExpanded]=useState("");
  function switchView(key:string) {
    const url=new URL(window.location.href);
    url.searchParams.set("view",key);
    window.history.replaceState(null,"",url);
    setExpanded("");
  }
  const queue = useMemo<QueueItem[]>(() => {
    const owner=(id?:string|null)=>id?(members.find(member=>member.user_id===id)?.full_name||"Назначен"):"Не назначен";
    const proof=new Set(evidence.map(row=>row.task_id));
    const activeTasks=tasks.filter(t=>t.status!=="verified").map(t=>({
      id:t.id,title:t.title,detail:t.description||"",date:t.due_date,owner:owner(t.assignee_id),
      module:"tasks" as const,kind:taskStage(t.status,proof.has(t.id)),
      tone:t.status==="done"?"green" as const:dateTone(t.due_date)
    }));
    const linked=new Set(tasks.filter(t=>canOpen("tasks")&&t.source_type==="incident"&&t.status!=="verified").map(t=>t.source_id));
    const events=incidents.filter(row=>row.status!=="closed"&&(!linked.has(row.id)||row.status!=="actions"||["high","critical"].includes(row.severity))).map(row=>({
      id:row.id, title:row.title, module:"incidents" as const,
      kind:row.severity==="critical"?"Критический риск":row.severity==="high"?"Высокий риск":"Событие",
      tone:["critical","high"].includes(row.severity)?"red" as const:"yellow" as const,
      date:row.occurred_at,owner:"",detail:row.status==="verification"?"На проверке":"Открыто"
    }));
    const deadlines = risks.map(item => ({ id: `risk-${item.id}`, title: String(item.title || "Без имени"), detail: item.detail, owner:"HSE", date: item.date ? String(item.date) : null, tone: dateTone(item.date), module: "employees" as const, kind: "Срок допуска" }));
    const learning = assignments.filter(item => item.status!=="passed"&&(item.status==="failed"||dateTone(item.due_date)!=="green")).map(item => ({
      id: `learning-${item.id}`, title: item.employee_name || "Сотрудник", detail: item.course_title || "Назначенное обучение", date: item.due_date,
      tone: dateTone(item.due_date), module: "learning" as const, kind: item.status === "failed" ? "Не пройдено" : "Обучение", owner:"HSE",
    }));
    const vision = visionEvents.filter(item => !["closed", "resolved"].includes(item.status)).map(item => ({
      id: `vision-${item.id}`, title: "Событие Safety Vision", detail: item.notes || item.event_type, date: item.occurred_at,
      tone: item.status === "new" ? "red" as const : "yellow" as const, module: "vision" as const, kind: "Камера", owner:"HSE",
    }));
    const extra = extraDeadlines.filter(x=>x.date&&dateTone(x.date)!=="green").map(item=>({...item,owner:"Ответственный не назначен",tone:dateTone(item.date),kind:item.module==="tmc"?"Срок ТМЦ":"Пересмотр документа"}));
    const items:QueueItem[]=[...events,...activeTasks,...deadlines,...extra,...learning,...vision];
    const rank=(x:QueueItem)=>x.kind==="Критический риск"?0:x.kind==="Высокий риск"?1:x.tone==="red"?2:x.kind==="На проверке"||x.kind==="Нужно подтверждение"?3:x.tone==="yellow"?4:5;
    return items.filter(row=>canOpen(row.module)).sort((x,y)=>rank(x)-rank(y)||String(x.date||"").localeCompare(String(y.date||"")));
  },[incidents,evidence,tasks,risks,extraDeadlines,assignments,visionEvents,members,canOpen]);
  const views:[string,string,(row:QueueItem)=>boolean][]=[
    ["all","Все",()=>true],
    ["late","Просрочено",r=>!["incidents","vision"].includes(r.module)&&!!r.date&&r.tone==="red"],
    ["proof","Нужно подтверждение",r=>r.kind==="Нужно подтверждение"],
    ["review","На проверке",r=>r.kind==="На проверке"||r.module==="incidents"&&r.detail==="На проверке"],
    ["soon","Ближайшие сроки",r=>!["incidents","vision"].includes(r.module)&&!!r.date&&r.tone==="yellow"]
  ];
  const active=views.find(v=>v[0]===filter)||views[0];
  const visible=queue.filter(active[2]);
  return <section className="today">
    <div className="today-head"><h1>Сегодня</h1>{add&&<button className="capture-btn" onClick={add}>＋ Зафиксировать</button>}</div>
    <div className="today-filters">{views.map(([key,label,test])=><button key={key} type="button" aria-pressed={key===active[0]} onClick={()=>switchView(key)}>{label} <b>{queue.filter(test).length}</b></button>)}</div>
    <div className="today-list">{visible.length===0&&<p className="muted">По этому фильтру записей нет.</p>}
      {visible.map(row=>{
        const direct=row.module==="tasks"||row.module==="incidents";
        const dated=row.module!=="incidents"&&row.module!=="vision";
        const late=dated&&row.tone==="red"&&row.date;
        return <div key={row.id}>
          <button className="today-row" type="button" aria-expanded={direct?undefined:expanded===row.id} onClick={()=>direct?open(row.module,row.id):setExpanded(expanded===row.id?"":row.id)}>
            <span><strong>{row.title}</strong><small>{[row.owner,row.detail].filter(Boolean).join(" · ")}</small></span>
            <span className={"today-status "+row.tone}>{row.kind}</span>
            <time>{late?"Просрочено · ":""}{formatDate(row.date)}</time><b aria-hidden="true">›</b>
          </button>
          {!direct&&expanded===row.id&&<div className="today-extra"><p>{row.detail}</p><button type="button" className="button secondary" onClick={()=>open(row.module)}>Перейти в раздел →</button></div>}
        </div>
      })}
    </div>
    <details className="today-calendar"><summary>Календарь сроков</summary><RiskCalendar deadlines={visible.filter(r=>!["vision","incidents"].includes(r.module)&&!!r.date)}/></details>
  </section>;
}
