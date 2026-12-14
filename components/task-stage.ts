export function taskStage(status:string,hasProof:boolean){
  if(status==="done")return hasProof?"На проверке":"Нужно подтверждение";
  if(status==="verified")return "Проверена";
  return status==="in_progress"?"В работе":"Новая";
}

export function downloadDraft(name:string, lines:string[]){
  const url=URL.createObjectURL(new Blob(["\ufeff",lines.join("\r\n")],{type:"text/plain;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download=name+".txt";
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
