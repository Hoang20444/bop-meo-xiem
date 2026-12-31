import type { KnockKind } from "@/lib/types";

interface IconProps {
  className?: string;
}

/** Custom hand-inked icons — cohesive with our felt-tip sketchbook style */
export function KnockKindIcon({
  kind,
  className = "w-5 h-5",
}: {
  kind: KnockKind;
  className?: string;
}) {
  switch (kind) {
    case "knock":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M5.5 12.2c-.3-2.6 1.5-5.6 4.6-6.2 3.4-.6 6.8 1.4 7.3 4.8.5 3.1-1.3 6.1-4.8 6.8-3.2.6-6.7-2.2-7.1-5.4Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M11.6 11.4c.1-.9 1.3-1 1.6-.2.2.8-.6 1.5-1.3 1.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M19.3 6.2l2.1-1.8M20.2 11.2l2.5-.2M18.6 16.5l2.2 1.4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "meow":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M5 10.5L6.2 4.4l4.4 3.4c1.3-.4 2.8-.4 4.1 0l4-3.3 1.3 6.2c.8 4.4-2.3 8.1-7.4 8.3-5.2.2-8.4-3.5-7.6-8.5Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="9.6" cy="11.8" r="1.1" fill="currentColor" />
          <circle cx="15" cy="11.5" r="1.1" fill="currentColor" />
          <path
            d="M10.4 14.3c.7.9 1.6.9 2.1-.1.5.9 1.4.9 2.1 0"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case "pat":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M7.5 14.5c-.4-2.7 1.7-4.8 4.4-4.7 2.8.1 4.9 2.3 4.5 5.1-.4 2.7-2.6 4.1-4.8 4-2.2-.1-3.8-1.9-4.1-4.4Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="7.4" cy="7.5" r="1.6" fill="currentColor" />
          <circle cx="11.8" cy="5.5" r="1.7" fill="currentColor" />
          <circle cx="16.3" cy="6.8" r="1.6" fill="currentColor" />
          <circle cx="19.1" cy="10.4" r="1.4" fill="currentColor" />
        </svg>
      );
    case "bell":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M6.4 16.2c.6-2.4.8-5.4 2.4-7.6 1.5-2.1 4.8-2.3 6.5-.3 1.7 2 2 5.3 2.7 7.8l-11.6.1Z"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M10.1 18.2c.6 1.4 2.8 1.5 3.6-.1"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M4.2 6.8c-.8 1.4-.9 2.8-.6 4M19.6 6.5c1 1.4 1.2 2.9.9 4.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function SoundIcon({
  muted,
  className = "w-5 h-5",
}: {
  muted: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5 10.2h3.1l4.4-3.6c.6-.4 1.2 0 1.2.7v9.6c0 .7-.6 1.1-1.2.7l-4.4-3.6H5c-.7 0-1.1-.5-1.1-1.2v-1.4c0-.7.4-1.2 1.1-1.2Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {muted ? (
        <path
          d="M16.5 9.2l4.4 5.2M20.9 9.2l-4.4 5.2"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      ) : (
        <>
          <path
            d="M16.8 9.2c1.2 1.4 1.2 4.2 0 5.6"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M19.6 6.9c2.1 2.7 2.1 7.4 0 10.1"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

export function GearIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12.1 4.1l1.2 2.2 2.5.4.8 2.4 2.1 1.4-.8 2.4.8 2.4-2.1 1.4-.8 2.4-2.5.4-1.2 2.1-2.4-.8-2.4.8-1.2-2.1-2.5-.4-.8-2.4-2.1-1.4.8-2.4-.8-2.4 2.1-1.4.8-2.4 2.5-.4 1.2-2.2 2.4.8 2.4-.8Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.9" stroke="currentColor" strokeWidth="2.1" />
    </svg>
  );
}

export function PlayMiniIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.2 4.7c.1-.7.9-1.1 1.5-.7l7.5 4.8c.6.4.6 1.3 0 1.7l-7.5 4.8c-.6.4-1.4 0-1.5-.7l-.1-9.9Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CloseIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.5 6.8c3.6 3.5 7.4 7.1 11.1 10.6M17.4 6.5C13.7 10.1 10.1 13.8 6.4 17.4"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TinyCatEars({ className = "w-5 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 26 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3.5 16L5.5 3.5L11.5 10.5Q13 10 14.5 10.5L20.5 3.5L22.5 16"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="#F3E5CF"
      />
      <path
        d="M5.5 3.5L10.5 9.5L4.5 13Z"
        fill="#4A342A"
      />
      <path
        d="M20.5 3.5L15.5 9.5L21.5 13Z"
        fill="#4A342A"
      />
    </svg>
  );
}

export function ChatHistoryIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5.2 6.8c.2-1.8 1.7-2.9 6.8-2.9s6.6 1.1 6.8 2.9c.2 2.4.1 5.6-.2 7.5-.3 1.7-1.9 2.6-5.5 2.7l-3.9 3.1c-.4.3-1 0-1-.5l.1-2.7c-1.8-.3-2.9-1.2-3.1-2.8-.2-2-.2-5.1 0-7.3Z"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.8 9.6h6.4M8.8 12.9h4.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TrashMiniIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.2 6.1h11.6M7.6 6.1V4.5c0-.6.5-1 1.1-1h2.6c.6 0 1.1.4 1.1 1v1.6M6.1 6.1l.6 9.2c.1.7.6 1.2 1.3 1.2h4c.7 0 1.2-.5 1.3-1.2l.6-9.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PencilIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.8 19.2l.9-4.1L15.4 5.4c.8-.8 2.1-.8 2.9 0l.3.3c.8.8.8 2.1 0 2.9l-9.7 9.7-4.1.9Z"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.5 7.3l3.2 3.2M5.7 15.1l3.2 3.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EraserIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.2 14.5l7.9-7.9c1-1 2.7-1 3.7 0l3.7 3.7c1 1 1 2.7 0 3.7l-5.3 5.3H8.8l-4.6-4.8Z"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 9.1l5.6 5.6M13.6 19.3h6.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function UndoIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.4 6.6L4.2 10.8l4.2 4.2"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.8 10.8h8.6c3.2 0 5.8 2.4 5.8 5.4 0 1-.3 1.9-.8 2.7"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
      />
    </svg>
  );
}
