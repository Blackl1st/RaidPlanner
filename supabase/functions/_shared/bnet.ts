import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type BnetRegion = 'us' | 'eu' | 'kr' | 'tw';

export type WowClassId =
  | 'warrior'
  | 'paladin'
  | 'hunter'
  | 'rogue'
  | 'priest'
  | 'shaman'
  | 'mage'
  | 'warlock'
  | 'druid';

export const BNET_REGIONS: readonly BnetRegion[] = ['us', 'eu', 'kr', 'tw'] as const;

export const WOW_FOREVER_CLASS_MAP: Readonly<Record<number, WowClassId>> = {
  1: 'warrior',
  2: 'paladin',
  3: 'hunter',
  4: 'rogue',
  5: 'priest',
  7: 'shaman',
  8: 'mage',
  9: 'warlock',
  11: 'druid',
};

export const DEFAULT_SPEC_BY_CLASS: Readonly<Record<WowClassId, string>> = {
  warrior: 'fury',
  paladin: 'holy',
  hunter: 'marksmanship',
  rogue: 'combat',
  priest: 'holy',
  shaman: 'restoration',
  mage: 'frost',
  warlock: 'affliction',
  druid: 'restoration',
};

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

export function isValidBnetRegion(value: unknown): value is BnetRegion {
  return typeof value === 'string' && BNET_REGIONS.includes(value.trim().toLowerCase() as BnetRegion);
}

export function normalizeBnetRegion(value: unknown): BnetRegion | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return BNET_REGIONS.includes(normalized as BnetRegion) ? (normalized as BnetRegion) : null;
}

export function defaultNamespaceForRegion(region: BnetRegion): string {
  return `profile-forever-${region}`;
}

export function normalizeGuildId(value: unknown): string {
  if (typeof value !== 'string') return 'smilers';
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : 'smilers';
}

export function normalizeGuildSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildDisplayName(name: string, surname?: string | null): string {
  const cleanName = name.trim();
  const cleanSurname = typeof surname === 'string' ? surname.trim() : '';
  return cleanSurname.length > 0 ? `${cleanName} ${cleanSurname}` : cleanName;
}

function slugifySegment(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildCharacterSlug(
  name: string,
  surname?: string | null,
  slug?: string | null,
): string {
  if (typeof slug === 'string') {
    const cleanSlug = slug.trim().toLowerCase();
    if (cleanSlug.length > 0) {
      return cleanSlug;
    }
  }
  const combined = buildDisplayName(name, surname);
  return slugifySegment(combined);
}

interface BnetTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

export async function getBnetAppToken(): Promise<string> {
  const clientId = Deno.env.get('BNET_CLIENT_ID')?.trim() ?? '';
  const clientSecret = Deno.env.get('BNET_CLIENT_SECRET')?.trim() ?? '';

  if (!clientId || !clientSecret) {
    throw new Error('Missing BNET_CLIENT_ID or BNET_CLIENT_SECRET environment variables');
  }

  const basicAuth = btoa(`${clientId}:${clientSecret}`);
  const response = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `Battle.net token request failed (${response.status}): ${text.slice(0, 200)}`,
    );
  }

  const data = (await response.json()) as BnetTokenResponse;
  const token = typeof data.access_token === 'string' ? data.access_token.trim() : '';
  if (!token) {
    throw new Error('Battle.net token response did not include an access_token');
  }

  return token;
}

export function createServiceClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createUserClient(authHeader: string | null): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim() ?? '';

  if (!supabaseUrl || !anonKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables');
  }

  const headers: Record<string, string> = {};
  if (authHeader && authHeader.trim().length > 0) {
    headers.Authorization = authHeader;
  }

  return createClient(supabaseUrl, anonKey, {
    global: { headers },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export interface BlizzardNamedRef {
  id?: number;
  name?: string;
}

export interface BlizzardFactionRef {
  type?: string;
  name?: string;
}

export interface BlizzardCharacter {
  id?: number;
  name?: string;
  surname?: string | null;
  slug?: string | null;
  level?: number;
  playable_class?: BlizzardNamedRef;
  playable_race?: BlizzardNamedRef;
  faction?: BlizzardFactionRef;
}

export interface BlizzardGuildMember {
  rank?: number;
  character?: BlizzardCharacter;
}

export interface BlizzardGuildRosterResponse {
  guild?: {
    id?: number;
    name?: string;
    slug?: string;
  };
  members?: BlizzardGuildMember[];
}

export interface BlizzardUserInfoResponse {
  id?: number | string;
  sub?: string;
  battletag?: string;
}

export interface BlizzardUserWowProfileResponse {
  wow_accounts?: Array<{
    characters?: BlizzardCharacter[];
  }>;
}
