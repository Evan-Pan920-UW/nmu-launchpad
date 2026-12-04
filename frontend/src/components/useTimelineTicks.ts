import { useEffect, useRef, useState } from "react";
import { addDays } from "../data/demo";

export function useTimelineTicks(start: string, end: string, span: number) {
  const axisTrack = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(400);
  useEffect(() => {
    const track = axisTrack.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => {
      setTrackWidth(entry.contentRect.width);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);
  // Keep at least 64 pixels between date labels using whole-week intervals.
  const tickDays = 7 * Math.max(1, Math.ceil((span * 64) / (7 * Math.max(trackWidth, 1))));
  const ticks: string[] = [];
  for (let day = start; day <= end; day = addDays(day, tickDays)) ticks.push(day);
  return { axisTrack, ticks };
}
