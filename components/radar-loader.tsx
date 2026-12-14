export function RadarLoader({ overlay = false, label = "Выполняем операцию…" }: { overlay?: boolean; label?: string }) {
  return <div className={overlay ? "radar-loader radar-loader-overlay" : "radar-loader"} role="status" aria-live="polite" aria-label={label}>
    <div className="radar-loader-mark" aria-hidden="true"><i/><b/><em/><span/></div>
    {!overlay&&<span className="radar-name">HSE Radar</span>}<strong>{label}</strong>
  </div>;
}
