import { Crosshair, Heart, Shield, Sword } from 'lucide-react';
import { ROLE_META } from '../data/wowForever';
import type { RaidRole } from '../types';

interface RoleIconProps {
  role: RaidRole;
  size?: number;
  showLabel?: boolean;
}

export function RoleIcon({ role, size = 14, showLabel = false }: RoleIconProps) {
  const meta = ROLE_META[role];
  const Icon =
    role === 'tank'
      ? Shield
      : role === 'healer'
        ? Heart
        : role === 'melee'
          ? Sword
          : Crosshair;

  return (
    <span className={`inline-flex items-center gap-1 ${meta.colorClass}`} title={meta.label}>
      <Icon size={size} className="shrink-0" />
      {showLabel && <span className="text-xs font-medium">{meta.label}</span>}
    </span>
  );
}
