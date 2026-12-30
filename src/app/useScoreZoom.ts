import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useScoreZoom(enabled: boolean) {
  const [zoom, setValue] = useState(100);
  const viewport = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null);
  const latest = useRef(zoom);
  latest.current = zoom;
  const anchor = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(null);
  const setZoom = (value: number) => {
    anchor.current = null;
    latest.current = Math.max(50, Math.min(200, value));
    setValue(latest.current);
  };
  useEffect(() => {
    const node = viewport.current;
    if (!enabled || !node) return;
    const wheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      const rectangle = content.current?.getBoundingClientRect();
      if (!rectangle || !Number.isFinite(event.deltaY) || !event.deltaY) return;
      const delta =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1);
      const next = Math.max(
        50,
        Math.min(200, Math.round((latest.current * Math.exp(-delta * 0.0015)) / 5) * 5),
      );
      if (next === latest.current) return;
      anchor.current = {
        x: (event.clientX - rectangle.left) / rectangle.width,
        y: (event.clientY - rectangle.top) / rectangle.height,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      latest.current = next;
      setValue(next);
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, [enabled]);
  useLayoutEffect(() => {
    const point = anchor.current,
      rectangle = content.current?.getBoundingClientRect();
    if (point && rectangle)
      viewport.current?.scrollBy(
        rectangle.left + rectangle.width * point.x - point.clientX,
        rectangle.top + rectangle.height * point.y - point.clientY,
      );
    anchor.current = null;
  }, [zoom]);
  return { zoom, setZoom, viewport, content };
}
