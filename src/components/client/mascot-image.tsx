"use client";

const SIZE = { phone: 68, desktop: 72 } as const;

export function MascotImage({
  pose,
  size = SIZE.phone,
}: {
  pose: "idle" | "happy";
  size?: number;
}) {
  const base = `/mascot/mascot-${pose}`;
  return (
    <picture>
      <source
        type="image/webp"
        srcSet={`${base}-96.webp 96w, ${base}-192.webp 192w`}
        sizes={`${size}px`}
      />
      <img
        src={`${base}-96.png`}
        srcSet={`${base}-96.png 96w, ${base}-192.png 192w`}
        sizes={`${size}px`}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none select-none"
      />
    </picture>
  );
}

export const MASCOT_DISPLAY = SIZE;
