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
  alt = 'Guild Raid Planner emblem',
}: GuildEmblemProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const cleanUrl = logoUrl?.trim() || '';
  const showCustom = Boolean(cleanUrl) && failedUrl !== cleanUrl;

  if (showCustom) {
    return (
      <img
        src={cleanUrl}
        alt={alt}
        width={size}
        height={size}
        onError={() => setFailedUrl(cleanUrl)}
        style={{ width: size, height: size }}
        className={`rounded-xl border border-white/15 bg-[#141517] object-cover shadow-md ${className}`}
      />
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#141517] shadow-md ${className}`}
    >
      <img
        src="/images/raidplanner-logo.jpg"
        alt={alt}
        width={size}
        height={size}
        className="h-full w-full scale-[1.45] object-cover"
      />
    </span>
  );
}
