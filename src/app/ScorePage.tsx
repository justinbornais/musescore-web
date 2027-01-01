import DOMPurify from 'dompurify';
import { useEffect, useRef, useState } from 'react';
import type { Bounds, NoteView } from '../domain/dto';
import { dragSteps } from './interactions';

export function ScorePage({
  svg,
  width,
  height,
  disabled,
  zoom,
  interaction,
}: {
  svg: string;
  width: number;
  height: number;
  zoom: number;
  disabled: boolean;
  interaction?: {
    onHit: (x: number, y: number) => Promise<NoteView | null>;
    onDrag: (noteId: string, steps: number) => Promise<void>;
    selection: Bounds | undefined;
  };
}) {
  const interactive = Boolean(interaction);
  const selection = interaction?.selection;
  const [url, setUrl] = useState('');
  const image = useRef<HTMLImageElement>(null);
  const epoch = useRef(0);
  const gesture = useRef<{
    pointer: number;
    x: number;
    y: number;
    delta: number;
    scale: number;
    epoch: number;
    pick: Promise<NoteView | null>;
    note?: NoteView | null;
  } | null>(null);
  const [preview, setPreview] = useState(0);
  const cancel = () => {
    epoch.current++;
    gesture.current = null;
    setPreview(0);
  };
  useEffect(() => {
    cancel();
  }, [svg, zoom, interactive]);
  useEffect(() => {
    if (!interactive) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [interactive]);
  useEffect(() => {
    const sanitized = DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: false },
      FORBID_TAGS: [
        'script',
        'foreignObject',
        'image',
        'use',
        'a',
        'style',
        'animate',
        'animateTransform',
        'set',
      ],
      FORBID_ATTR: ['href', 'xlink:href'],
    });
    const next = URL.createObjectURL(new Blob([sanitized], { type: 'image/svg+xml' }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [svg]);
  return (
    <div
      className={`score-page${interactive ? ' score-page--interactive' : ''}${disabled ? ' pending' : ''}`}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? 'group' : undefined}
      aria-label={interactive ? 'Interactive score page' : undefined}
      style={{ aspectRatio: `${width}/${height}` }}
      onPointerDown={(event) => {
        if (!interaction || disabled || event.button !== 0 || !image.current) return;
        const rectangle = image.current.getBoundingClientRect();
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        const x = ((event.clientX - rectangle.left) * width) / rectangle.width,
          y = ((event.clientY - rectangle.top) * height) / rectangle.height;
        const current: NonNullable<typeof gesture.current> = {
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          delta: 0,
          scale: height / rectangle.height,
          epoch: epoch.current,
          pick: interaction.onHit(x, y).catch(() => null),
        };
        gesture.current = current;
        void current.pick.then((note) => {
          current.note = note;
          if (gesture.current === current) setPreview(note ? current.delta * current.scale : 0);
        });
      }}
      onPointerMove={(event) => {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        current.delta = event.clientY - current.y;
        if (current.note) setPreview(current.delta * current.scale);
      }}
      onPointerUp={async (event) => {
        const current = gesture.current;
        if (!interaction || !current || current.pointer !== event.pointerId) return;
        gesture.current = null;
        setPreview(0);
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
        const note = await current.pick;
        if (
          !note ||
          current.epoch !== epoch.current ||
          Math.abs(current.delta) < 4 ||
          !note.capabilities.dragPitch.allowed
        )
          return;
        const steps = dragSteps(current.delta * current.scale, note.dragStep ?? 0);
        if (steps) await interaction.onDrag(note.id, steps);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={() => {
        if (gesture.current) cancel();
      }}
    >
      {url && (
        <img
          ref={image}
          src={url}
          draggable={false}
          alt={
            interactive
              ? 'Native score page. Use the event list to select notation with the keyboard.'
              : 'Sheet music'
          }
        />
      )}
      {selection && !disabled && (
        <div
          aria-hidden="true"
          className="selection-overlay"
          style={{
            left: `${(selection.x / width) * 100}%`,
            top: `${((selection.y + preview) / height) * 100}%`,
            width: `${(selection.width / width) * 100}%`,
            height: `${(selection.height / height) * 100}%`,
          }}
        />
      )}
    </div>
  );
}
