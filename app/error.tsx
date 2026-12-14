"use client";

export default function ErrorPage({reset}:{reset:()=>void}){
  return <main className="motion-error" role="alert">
    <h1>Не удалось открыть раздел</h1>
    <p>Проверьте подключение к сети и повторите загрузку.</p>
    <button type="button" className="button dark" onClick={reset}>Повторить</button>
  </main>;
}
