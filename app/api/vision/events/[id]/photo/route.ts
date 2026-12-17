import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, {params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const headers = {"Cache-Control": "private, no-store"};
  const supabase = await createClient();
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return new Response(null,{status:401,headers});
  const {data: event} = await supabase.from("vision_events").select("evidence_path").eq("id",id).maybeSingle();
  if (!event?.evidence_path) return new Response("Фото не найдено.",{status:404,headers});
  const {data: photo, error} = await supabase.storage.from("vision-event-evidence").download(event.evidence_path);
  if (error || !photo) return new Response("Фото недоступно.",{status:404,headers});
  const responseHeaders = new Headers({...headers,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff"});
  if (new URL(request.url).searchParams.get("download") === "1") {
    const safeId = /^[0-9a-f-]{36}$/i.test(id) ? `-${id}` : "";
    responseHeaders.set("Content-Disposition", `attachment; filename="vision-event${safeId}.jpg"`);
  }
  return new Response(photo,{headers:responseHeaders});
}
