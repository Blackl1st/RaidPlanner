import { useState } from 'react';

interface GuildEmblemProps {
  size?: number;
  className?: string;
  logoUrl?: string | null;
  alt?: string;
}

export function GuildEmblem({
  size = 40,
  className = '',
  logoUrl,
  alt = 'Guild emblem',
}: GuildEmblemProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const cleanUrl = logoUrl?.trim() || '';
  const showImage = Boolean(cleanUrl) && failedUrl !== cleanUrl;

  if (showImage) {
    return (
      <img
        src={cleanUrl}
        alt={alt}
        width={size}
        height={size}
        onError={() => setFailedUrl(cleanUrl)}
        style={{ width: size, height: size }}
        className={`rounded-xl border border-[#f7cf73]/40 bg-[#1e1f22] object-cover shadow-md ${className}`}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="crest-shield" x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1b2232" />
          <stop offset="100%" stopColor="#0b0f18" />
        </linearGradient>
        <linearGradient id="crest-gold" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f7cf73" />
          <stop offset="50%" stopColor="#d69c36" />
          <stop offset="100%" stopColor="#986416" />
        </linearGradient>
        <linearGradient id="crest-crimson" x1="32" y1="14" x2="32" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a62626" />
          <stop offset="100%" stopColor="#5c1114" />
        </linearGradient>
      </defs>

      <path
        d="M32 4L55 11.5V30.5C55 44.8 44.9 54.9 32 60C19.1 54.9 9 44.8 9 30.5V11.5L32 4Z"
        fill="url(#crest-shield)"
        stroke="url(#crest-gold)"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 13L46 31L32 49L18 31L32 13Z"
        fill="url(#crest-crimson)"
        stroke="#e2aa44"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M21 43L43 17L46 16L45 19L23 45L21 43Z" fill="#f1f5f9" />
      <path d="M19 37L27 45" stroke="url(#crest-gold)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M17.5 46.5L22.5 41.5" stroke="#d69c36" strokeWidth="3" strokeLinecap="round" />
      <circle cx="16.5" cy="47.5" r="2.2" fill="#f7cf73" />

      <path d="M43 43L21 17L18 16L19 19L41 45L43 43Z" fill="#e2e8f0" />
      <path d="M45 37L37 45" stroke="url(#crest-gold)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M46.5 46.5L41.5 41.5" stroke="#d69c36" strokeWidth="3" strokeLinecap="round" />
      <circle cx="47.5" cy="47.5" r="2.2" fill="#f7cf73" />

      <circle cx="32" cy="31" r="4" fill="url(#crest-gold)" stroke="#0b0f18" strokeWidth="1.5" />
    </svg>
  );
}
