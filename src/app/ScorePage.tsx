import DOMPurify from 'dompurify';
import { useEffect, useRef, useState } from 'react';
import type { Bounds } from '../domain/dto';

export function ScorePage({
  svg,
  width,
  height,
  onHit,
  disabled,
  selection,
}: {
  svg: string;
  width: number;
  height: number;
  onHit: (x: number, y: number) => void;
  disabled: boolean;
  selection?: Bounds;
}) {
  const [url, setUrl] = useState('');
  const image = useRef<HTMLImageElement>(null);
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
      className={`score-page${disabled ? ' pending' : ''}`}
      style={{ aspectRatio: `${width}/${height}` }}
    >
      {url && (
        <img
          ref={image}
          src={url}
          alt="Native score page. Use the event list to select notation with the keyboard."
          onClick={(event) => {
            if (disabled || !image.current) return;
            const rectangle = image.current.getBoundingClientRect();
            onHit(
              ((event.clientX - rectangle.left) * width) / rectangle.width,
              ((event.clientY - rectangle.top) * height) / rectangle.height,
            );
          }}
        />
      )}
      {selection && !disabled && (
        <div
          aria-hidden="true"
          className="selection-overlay"
          style={{
            left: `${(selection.x / width) * 100}%`,
            top: `${(selection.y / height) * 100}%`,
            width: `${(selection.width / width) * 100}%`,
            height: `${(selection.height / height) * 100}%`,
          }}
        />
      )}
    </div>
  );
}
