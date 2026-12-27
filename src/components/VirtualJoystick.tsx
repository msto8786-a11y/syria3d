import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  label?: string;
  onChange: (forward: number, right: number) => void;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ label, onChange }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSprinting, setIsSprinting] = useState(false);
  const activePointerId = useRef<number | null>(null);

  const deadZone = 0.09;

  const setKnobVisual = (x: number, y: number, sprinting: boolean) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    setIsSprinting((prev) => (prev === sprinting ? prev : sprinting));
  };

  const updateStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxRadius = Math.max(36, rect.width * 0.36);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    const normX = dx / maxRadius;
    const normY = -dy / maxRadius;
    const mag = Math.hypot(normX, normY);

    if (mag < deadZone) {
      setKnobVisual(dx, dy, false);
      onChange(0, 0);
    } else {
      const scaled = (mag - deadZone) / (1 - deadZone);
      const sprintBoost = scaled > 0.86 ? 1 + (scaled - 0.86) * 2.1 : 1;
      const clampedMag = Math.min(1.28, scaled * sprintBoost);
      const scale = clampedMag / mag;
      setKnobVisual(dx, dy, scaled > 0.86);
      onChange(normY * scale, normX * scale);
    }
  };

  const resetStick = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && activePointerId.current !== null) {
      try {
        if (e.currentTarget.hasPointerCapture(activePointerId.current)) {
          e.currentTarget.releasePointerCapture(activePointerId.current);
        }
      } catch {
        // Ignore if pointer already released
      }
    }
    activePointerId.current = null;
    setIsDragging(false);
    setKnobVisual(0, 0, false);
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label={label || 'عصا التحكم للتجول'}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        activePointerId.current = e.pointerId;
        setIsDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        updateStick(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activePointerId.current === e.pointerId) {
          e.stopPropagation();
          resetStick(e);
        }
      }}
      onPointerCancel={(e) => resetStick(e)}
      className={`relative flex h-32 w-32 touch-none select-none items-center justify-center rounded-full border-2 bg-[#121923]/75 shadow-2xl backdrop-blur-sm transition-colors sm:h-36 sm:w-36 md:h-40 md:w-40 ${
        isSprinting ? 'border-amber-400/80' : 'border-white/30'
      }`}
    >
      <div className="pointer-events-none absolute inset-3 rounded-full border border-white/15" />
      <span className="pointer-events-none absolute top-2 h-1.5 w-1.5 rounded-full bg-white/40" />
      <span className="pointer-events-none absolute bottom-2 h-1.5 w-1.5 rounded-full bg-white/40" />
      <span className="pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full bg-white/40" />
      <span className="pointer-events-none absolute right-2 h-1.5 w-1.5 rounded-full bg-white/40" />
      <div
        ref={knobRef}
        className={`pointer-events-none h-13 w-13 rounded-full border-2 shadow-xl sm:h-14 sm:w-14 md:h-16 md:w-16 ${
          isSprinting
            ? 'border-amber-200 bg-amber-400'
            : 'border-white/60 bg-amber-100'
        } ${isDragging ? '' : 'transition-transform duration-150 ease-out'}`}
        style={{ transform: 'translate3d(0px, 0px, 0px)' }}
      />
    </div>
  );
};
