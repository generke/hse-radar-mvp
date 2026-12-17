# Safety Vision: browser camera, event photos and PPE

## Deployment
Apply `20261217040454_vision_event_camera_photos.sql` before deploying the journal UI. It adds nullable evidence paths, per-event notification control, and the private organization-scoped `vision-event-evidence` bucket. Do not make it public. Use a test organization and a synthetic camera stream for acceptance. Live video stays local; an unannotated JPEG limited to 960px on the longest side is sent only at an episode start. New alerts require specialist review. Motion is a change in pixels in the polygon, not a person detector. Calibrate with the specific camera, lighting and zone.

## Approved helmet model
No weights are bundled. For a site-approved model, copy it to `public/models/<approved>.onnx`, set `NEXT_PUBLIC_HELMET_ONNX_PATH=/models/<approved>.onnx` and `NEXT_PUBLIC_HELMET_ONNX_SIZE` as appropriate, then rebuild. The current adapter expects one float32 RGB NCHW input normalized to 0–1 with centered gray letterboxing, one output `[1,6,N]` with `cx,cy,w,h,helmetScore,noHelmetScore` (pixel coordinates relative to input canvas), and two explicitly trained head classes. Other exports require a verified adapter, not renamed labels. Inference is local and opt-in per feed. An absent, unknown, or low-confidence head classification does not emit an event. Three spatially consistent bare-head detections are required to start one camera episode. Assess diverse helmet colors, hats, lighting, small and obscured heads before real use.

## Acceptance
- On a synthetic stream, draw a polygon and save. Move an object outside the polygon, then inside. Only the latter highlights the contour and creates a new event with a private photo. A continuous trigger yields one event; after the indicator clears, a new episode yields another.
- Reload and open the event photo as a member. Verify another organization's account and a signed-out browser cannot open it.
- Toggle notifications off and verify that no browser or Telegram alert is sent for a new automatic event.
- With approved weights configured, verify green boxes on worn helmets and red on visible bare heads. Confirm no event for an empty frame or an uncertain result. Open the photo in the resulting new event.
- Keep existing on-site procedures; neither the motion nor PPE indication replaces a safety decision.
