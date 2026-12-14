"use client";

import { FormEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RadarLoader } from "./radar-loader";
import { RadarLogo } from "./logo";
import { LanguageSwitcher } from "./language-provider";

const AUTH_TIMEOUT_MS=20_000;
const withTimeout=<T,>(operation:Promise<T>)=>Promise.race<T>([
  operation,
  new Promise<T>((_,reject)=>setTimeout(()=>reject(new Error("AUTH_TIMEOUT")),AUTH_TIMEOUT_MS)),
]);
const authMessage=(error:unknown)=>{
  const message=error instanceof Error?error.message:String(error||"");
  if(message==="AUTH_TIMEOUT")return "Сервер авторизации отвечает слишком долго. Повторите попытку через минуту.";
  if(/email rate limit exceeded/i.test(message))return "Лимит писем временно исчерпан. Повторите попытку позже или обратитесь к администратору.";
  if(/error sending confirmation email|smtp|send.*email/i.test(message))return "Не удалось отправить письмо подтверждения. Проверьте адрес или повторите попытку позже.";
  if(/user already registered/i.test(message))return "Аккаунт с этой почтой уже существует. Войдите или восстановите пароль.";
  if(/invalid login credentials/i.test(message))return "Неверная почта или пароль.";
  if(/email not confirmed/i.test(message))return "Почта ещё не подтверждена. Откройте письмо регистрации.";
  return message||"Не удалось выполнить запрос авторизации.";
};

export function AuthScreen(props: { supabaseUrl?: string; supabaseKey?: string } = {}) {
  void props;
  const params=useSearchParams();const invited=Boolean(params.get("invitation"));
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(invited?"signup":"login");
  const [error, setError] = useState(()=>params.get("auth_error")||params.get("authError")?"Ссылка входа недействительна или устарела. Запросите новую.":"");
  const [success,setSuccess]=useState("");
  const [entering,setEntering]=useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const passwordAction = showPassword ? "Скрыть пароль" : "Показать пароль";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if(busy)return; setShowPassword(false); setBusy(true); setError("");setSuccess("");
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")||"").trim().toLowerCase(); const password = String(form.get("password")||"");
    try{
      if(mode==="forgot"){
        const response=await withTimeout(fetch("/api/auth/recovery",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email})}));
        const body=await response.json().catch(()=>({})) as {error?:string;message?:string};
        if(!response.ok)throw new Error(body.error||"Не удалось отправить письмо.");
        setSuccess(body.message||"Если аккаунт существует, ссылка для восстановления отправлена на почту.");return;
      }
      if(mode==="signup"){
        const response=await withTimeout(fetch("/api/auth/signup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password,fullName:String(form.get("name")||"").trim()})}));
        const body=await response.json().catch(()=>({})) as {error?:string;confirmationRequired?:boolean};
        if(!response.ok)throw new Error(body.error||"Не удалось зарегистрироваться.");
        if(body.confirmationRequired){setSuccess("Регистрация создана. Откройте письмо и подтвердите почту — ссылка вернёт вас на главную страницу.");return}
        const login=await withTimeout(fetch("/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}));
        if(!login.ok){const result=await login.json().catch(()=>({})) as {error?:string};throw new Error(result.error||"Аккаунт создан. Выполните вход.")}
        setEntering(true);window.location.replace("/");return;
      }
      const response=await withTimeout(fetch("/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}));
      const body=await response.json().catch(()=>({})) as {error?:string};
      if(!response.ok)throw new Error(body.error||"Не удалось выполнить вход.");
      setEntering(true);window.location.replace("/");
    }catch(authError){setError(authMessage(authError))}
    finally{setBusy(false)}
  }
  const resetMode=(next:"login"|"signup"|"forgot")=>{setError("");setSuccess("");setShowPassword(false);setMode(next)};
  const title=mode==="forgot"?"Восстановить доступ":mode==="login"?"С возвращением":"Создать пространство";
  if(entering)return <main className="radar-start"><div className="route-track" aria-hidden="true"/><RadarLoader label="Загружаем рабочее пространство…"/></main>;
  return <main className="auth-page"><div className="auth-language"><LanguageSwitcher/></div><section className="auth-copy"><RadarLogo /><p className="kicker">ОПЕРАТИВНЫЙ КОНТРОЛЬ HSE</p><h1>Важное становится<br/><em>видимым вовремя.</em></h1><p>Сотрудники, допуски, инструктажи, СИЗ, оборудование и документы — в одной системе.</p></section><form className="auth-card" method="post" onSubmit={submit}><span className="eyebrow">{invited?"ПРИГЛАШЕНИЕ В ОРГАНИЗАЦИЮ":mode==="forgot"?"ВОССТАНОВЛЕНИЕ ПАРОЛЯ":mode === "login" ? "Вход в систему" : "Новая организация"}</span><h2>{invited?"Создайте аккаунт":title}</h2>{invited&&<p className="muted">После регистрации откроются разделы, назначенные руководителем.</p>}{mode==="forgot"&&<p className="muted">Отправим безопасную ссылку на рабочую почту.</p>}{mode === "signup" && <label>Имя<input name="name" autoComplete="name" required disabled={busy}/></label>}<label>Рабочая почта<input name="email" type="email" autoComplete="email" defaultValue={params.get("email")||""} readOnly={invited} required disabled={busy}/></label>{mode!=="forgot"&&(
    <div style={{ position: "relative" }}>
      <label>Пароль
        <input name="password" type={showPassword ? "text" : "password"}
          style={mode === "login" ? { paddingRight: 48 } : undefined}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={8} required disabled={busy}/>
      </label>
      {mode === "login" && (
        <button type="button" aria-label={passwordAction} title={passwordAction}
          disabled={busy} onMouseDown={event => event.preventDefault()}
          onClick={() => setShowPassword(visible => !visible)}
          style={{ position: "absolute", right: 1, bottom: 1, width: 43, height: 43,
            display: "grid", placeItems: "center", border: 0, borderRadius: 9,
            background: "transparent", color: "var(--green)" }}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {showPassword ? (
              <path d="M3 3l18 18M9.5 5.3A10 10 0 0 1 12 5c6 0 10 7 10 7a19 19 0 0 1-3 3.8M6 7C3.5 9 2 12 2 12s4 7 10 7c2 0 3.6-.6 5-1.5M10 10a3 3 0 0 0 4 4"/>
            ) : (
              <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>
            )}
          </svg>
        </button>
      )}
    </div>
  )}{error && <p className="form-error" role="alert">{error}</p>}{success&&<p className="form-success" role="status">{success}</p>}<button className={`button primary wide submit-button ${busy?"loading":""}`} disabled={busy||Boolean(success)} aria-busy={busy}>{busy&&<i className="button-spinner"/>}<span>{busy ? "Подождите…" : mode==="forgot"?"Отправить ссылку":mode === "login" ? "Войти" : "Зарегистрироваться"}</span></button>{!invited&&mode==="login"&&<button className="text-button" type="button" disabled={busy} onClick={()=>resetMode("forgot")}>Забыли пароль?</button>}{!invited&&<button className="text-button" type="button" disabled={busy} onClick={()=>resetMode(mode === "login" ? "signup" : "login")}>{mode === "login" ? "Нет аккаунта? Создать" : "Вернуться ко входу"}</button>}</form></main>;
}
