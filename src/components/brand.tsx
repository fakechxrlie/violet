"use client";

import Image from "next/image";

// Fivefold blade geometry. The chamfered tip keeps the mark crisp at small sizes.
const blade = "M19.166 15.273L22.449 2.571L26.069 4.98L23.803 16.454Z";

export function Pinwheel({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
      {[0, 72, 144, 216, 288].map((angle) => (
        <path key={angle} d={blade} transform={`rotate(${angle} 20 20)`} />
      ))}
    </svg>
  );
}

export function ChromePinwheel({ className }: { className?: string }) {
  return (
    <Image
      className={className}
      src="/violet-mark.webp"
      alt=""
      width={40}
      height={40}
      unoptimized
      loading="eager"
      fetchPriority="high"
    />
  );
}

type IconName =
  | "up-right"
  | "right"
  | "close"
  | "speed"
  | "control"
  | "layers"
  | "shield"
  | "download"
  | "grid"
  | "user"
  | "check";

const icons: Record<IconName, string> = {
  "up-right": "M5 15 15 5M6 5h9v9",
  right: "M3 10h13m-5-5 5 5-5 5",
  close: "m5 5 10 10M15 5 5 15",
  speed: "M2 15.5h16M5.5 12l4-7.5h4L11 9h4l-3.5 3.5",
  control: "M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4m7-6v6m-3-3h6",
  layers: "m10 3 7.5 4L10 11 2.5 7 10 3ZM3 10.5l7 4 7-4M3 14l7 4 7-4",
  shield: "M10 2.5 16.5 5v5c0 3.1-2.4 6.2-6.5 7.5-4.1-1.3-6.5-4.4-6.5-7.5V5L10 2.5Z",
  download: "M10 3v10m-4-4 4 4 4-4M4 15v2h12v-2",
  grid: "M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z",
  user: "M10 3a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 0 0 10 3ZM4 16.5c0-3 2.7-5 6-5s6 2 6 5",
  check: "m4 10.5 4.4 4.4L16 6.2",
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}

// The six letters share a cap height, stroke width, and spacing grid.
const lettering = [
  "M4 4h34l27 92L93 4h34L84 134H47Z",
  "M143 4h32v130h-32Z",
  "M215 4h81l22 22v86l-22 22h-81l-22-22V26Zm15 28-5 5v64l5 5h51l5-5V37l-5-5Z",
  "M335 4h32v102h66v28h-98Z",
  "M450 4h103v28h-71v22h62v28h-62v24h71v28H450Z",
  "M570 4h128v29h-48v101h-32V33h-48Z",
].join(" ");

export function Wordmark() {
  return (
    <h1 className="wordmark">
      <span className="sr-only">VIOLET</span>
      <svg viewBox="0 0 702 138" fill="none" aria-hidden="true">
        <defs>
          <path id="violet-lettering" fillRule="evenodd" d={lettering} />
          <linearGradient id="violet-letter-finish" x1="310" y1="0" x2="328" y2="138" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" />
            <stop offset=".41" stopColor="#f3eff8" />
            <stop offset=".65" stopColor="#e6dcef" />
            <stop offset="1" stopColor="#ae92c8" />
          </linearGradient>
          <linearGradient id="violet-letter-sheen" x1="0" y1="0" x2="150" y2="70" gradientUnits="userSpaceOnUse">
            <stop stopColor="#b587fc" stopOpacity="0" />
            <stop offset=".5" stopColor="#f1b9ff" stopOpacity=".85" />
            <stop offset="1" stopColor="#af7dff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="violet-letter-mask"><use href="#violet-lettering" /></clipPath>
          <clipPath id="violet-split-strips">
            <path d="M0 59h702v16H0zm0 41h702v8H0z" />
          </clipPath>
        </defs>
        <use className="wordmark-split wordmark-split-a" href="#violet-lettering" fill="#ac5aff" />
        <use className="wordmark-split wordmark-split-b" href="#violet-lettering" fill="#e47ce8" />
        <use href="#violet-lettering" fill="url(#violet-letter-finish)" />
        <g clipPath="url(#violet-letter-mask)">
          <rect className="wordmark-sheen" x="0" y="-34" width="155" height="207" fill="url(#violet-letter-sheen)" />
        </g>
        <g clipPath="url(#violet-split-strips)">
          <use className="wordmark-split wordmark-split-cut" href="#violet-lettering" fill="#c295ff" />
        </g>
      </svg>
    </h1>
  );
}

export function RotorStudy() {
  return (
    <figure className="rotor-figure">
      <div
        className="figure-window"
        onPointerMove={(event) => {
          if (event.pointerType === "touch") return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
          const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
          event.currentTarget.style.setProperty("--pointer-x", x.toFixed(3));
          event.currentTarget.style.setProperty("--pointer-y", y.toFixed(3));
        }}
        onPointerLeave={(event) => {
          event.currentTarget.style.setProperty("--pointer-x", "0");
          event.currentTarget.style.setProperty("--pointer-y", "0");
        }}
      >
        <div className="figure-core">
          <span className="rotor-glow" aria-hidden="true" />
          <svg className="figure-diagram" viewBox="0 0 440 440" fill="none" aria-hidden="true">
            <circle className="diagram-ghost" cx="220" cy="220" r="176" />
            <circle className="diagram-dotted" cx="220" cy="220" r="157" strokeDasharray="1 5" />
            <path className="diagram-ghost" d="M220 108 326.5 185.4 286.5 307.9H153.5L113.5 185.4Z" />
            <path className="diagram-ticks" d="M220 36v16m0 336v16M36 220h16m336 0h16M90 90l9 9m242 242 9 9m0-260-9 9M99 341l-9 9M60 148a176 176 0 0 1 88-88m144 320a176 176 0 0 0 88-88" />
            <circle className="diagram-node" cx="220" cy="63" r="2" />
            <circle className="diagram-node" cx="369.3" cy="171.4" r="2" />
            <circle className="diagram-node" cx="312.4" cy="314.4" r="2" />
            <circle className="diagram-node" cx="127.6" cy="314.4" r="2" />
            <circle className="diagram-node" cx="70.7" cy="171.4" r="2" />
          </svg>
          <Image
            className="rotor-image"
            src="/violet-rotor.webp"
            alt="Five polished violet blades arranged in a pinwheel"
            width={1024}
            height={1024}
            loading="eager"
            unoptimized
            fetchPriority="high"
          />
        </div>
        <span className="figure-spectrum" aria-hidden="true"><i /><i /><i /><i /><i /></span>
      </div>
    </figure>
  );
}
