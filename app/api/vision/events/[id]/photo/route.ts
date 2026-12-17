import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, {params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const headers = {"Cache-Control": "private, no-store"};
  const supabase = await createClient();
  const {data: {user}} = await supabase.auth.getUser();
  if (!user) return new Response(null,{status:401,headers});
  const {data: event} = await supabase.from("vision_events").select("evidence_path").eq("id",id).maybeSingle();
  if (!event?.evidence_path) return new Response("Фото не найдено.",{status:404,headers});
  const {data: photo, error} = await supabase.storage.from("vision-event-evidence").download(event.evidence_path);
  if (error || !photo) return new Response("Фото недоступно.",{status:404,headers});
  return new Response(photo,{headers:{...headers,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff"}});
}
