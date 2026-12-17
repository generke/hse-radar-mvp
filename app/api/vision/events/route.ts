import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const allowedEvents = new Set(["danger_zone", "no_helmet", "no_vest", "blocked_exit", "manual"]);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const bucket = "vision-event-evidence";
const fail = (error: string, status: number) => NextResponse.json({error}, {status});

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") && request.headers.get("origin") !== request.nextUrl.origin)
    return fail("Недопустимый источник запроса.", 403);
  try {
    const supabase = await createClient();
    const {data: {user}} = await supabase.auth.getUser();
    if (!user) return fail("Требуется авторизация.", 401);
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    const body = multipart ? Object.fromEntries(await request.formData()) : await request.json();
    const organizationId = String(body.organizationId || "").toLowerCase();
    const cameraId = String(body.cameraId || "").toLowerCase();
    const eventType = String(body.eventType || "");
    if (!uuid.test(organizationId) || !uuid.test(cameraId) || !allowedEvents.has(eventType))
      return fail("Некорректные данные события.", 400);
    const {data: camera, error: cameraError} = await supabase.from("vision_cameras")
      .select("id").eq("id", cameraId).eq("organization_id", organizationId).maybeSingle();
    if (cameraError || !camera) return fail("Камера не найдена в вашей организации.", 404);
    const id = crypto.randomUUID();
    const photo = body.photo;
    let evidencePath: string | null = null;
    if (multipart || photo != null) {
      if (!(photo instanceof File) || photo.type !== "image/jpeg" || photo.size < 4 || photo.size > 1024 * 1024)
        return fail("Кадр должен быть файлом JPEG до 1 МБ.", 400);
      const bytes = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
      if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)
        return fail("Не удалось распознать JPEG.", 400);
      evidencePath = `${organizationId}/${id}.jpg`;
      const upload = await supabase.storage.from(bucket).upload(evidencePath, photo, {contentType:"image/jpeg",upsert:false});
      if (upload.error) return fail("Кадр не сохранён. Событие не создано.", 500);
    }
    const score = body.confidence == null || body.confidence === "" ? NaN : Number(body.confidence);
    const notify = body.notify !== false && body.notify !== "false";
    const occurredAt = typeof body.occurredAt === "string" ? new Date(body.occurredAt) : null;
    const {data: event, error} = await supabase.from("vision_events").insert({
      id, organization_id: organizationId, camera_id: cameraId, event_type: eventType,
      confidence: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null,
      status: "new", notes: String(body.notes || "").slice(0, 1200) || null,
      ...(evidencePath ? {evidence_path: evidencePath, notify, occurred_at: occurredAt && Number.isFinite(occurredAt.valueOf()) ? occurredAt.toISOString() : new Date().toISOString()} : {}),
    }).select().single();
    if (error) {
      if (evidencePath) await supabase.storage.from(bucket).remove([evidencePath]);
      return fail("Не удалось сохранить событие.", 500);
    }
    return NextResponse.json({event, telegramQueued: notify});
  } catch {
    return fail("Не удалось сохранить событие.", 500);
  }
}
