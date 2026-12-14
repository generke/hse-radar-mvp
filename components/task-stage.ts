export function taskStage(status:string,hasProof:boolean){
  if(status==="done")return hasProof?"На проверке":"Нужно подтверждение";
  if(status==="verified")return "Проверена";
  return status==="in_progress"?"В работе":"Новая";
}
