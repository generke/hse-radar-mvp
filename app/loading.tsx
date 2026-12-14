import { RadarLoader } from "@/components/radar-loader";

export default function Loading(){
  return <main className="radar-start"><div className="route-track" aria-hidden="true"/><RadarLoader label="Загружаем рабочее пространство…"/></main>
}
