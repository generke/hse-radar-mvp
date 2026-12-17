export type Point = {x: number; y: number};
export function inside(x: number, y: number, polygon: Point[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
export function changedRatio(current: Uint8ClampedArray, previous: Uint8ClampedArray, width: number, height: number, zone: Point[]) {
  let changed = 0, total = 0;
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
    if (!inside((x + 0.5) / width, (y + 0.5) / height, zone)) continue;
    const i = (y * width + x) * 4;
    if (Math.abs(current[i] + current[i + 1] + current[i + 2] - previous[i] - previous[i + 1] - previous[i + 2]) > 84) changed++;
    total++;
  }
  return total ? changed / total * 100 : 0;
}
export function nextEpisode(state: {active: boolean; quiet: number}, detected: boolean, clearAfter = 3) {
  if (detected) return {active: true, quiet: 0, started: !state.active};
  const quiet = state.active ? state.quiet + 1 : 0;
  return {active: state.active && quiet < clearAfter, quiet: quiet < clearAfter ? quiet : 0, started: false};
}
