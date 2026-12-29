import {
  CORS_HEADERS,
  createServiceClient,
  getBnetAppToken,
  jsonResponse,
  normalizeBnetRegion,
} from '../_shared/bnet.ts';

interface RecipeReagent {
  itemId: number | null;
  name: string;
  quantity: number;
}

interface RecipeDetail {
  recipeId: number;
  namespace: string;
  name: string;
  craftedItemId: number | null;
  craftedItemName: string | null;
  craftedQuantity: number | null;
  description: string | null;
  reagents: RecipeReagent[];
  fetchedAt: string;
}

interface RequestBody {
  recipe_id?: unknown;
  region?: unknown;
  force?: unknown;
}

function parseBlizzardRecipe(
  raw: Record<string, unknown>,
  recipeId: number,
  namespace: string,
): RecipeDetail {
  const craftedObj = (raw.crafted_item ?? raw.alliance_crafted_item ?? raw.horde_crafted_item) as
    | { id?: number; name?: string }
    | undefined;
  const qtyObj = raw.crafted_quantity as { value?: number; minimum?: number } | number | undefined;
  const craftedQuantity =
    typeof qtyObj === 'number'
      ? qtyObj
      : typeof qtyObj?.value === 'number'
        ? qtyObj.value
        : typeof qtyObj?.minimum === 'number'
          ? qtyObj.minimum
          : null;

  const rawReagents = Array.isArray(raw.reagents) ? raw.reagents : [];
  const reagents: RecipeReagent[] = [];
  for (const entry of rawReagents) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as {
      reagent?: { id?: number; name?: string };
      quantity?: number;
    };
    const rName = typeof e.reagent?.name === 'string' ? e.reagent.name.trim() : '';
    const rId = typeof e.reagent?.id === 'number' && Number.isFinite(e.reagent.id) ? e.reagent.id : null;
    const qty = typeof e.quantity === 'number' && Number.isFinite(e.quantity) ? Math.max(1, Math.floor(e.quantity)) : 1;
    if (!rName) continue;
    reagents.push({ itemId: rId, name: rName, quantity: qty });
  }

  return {
    recipeId,
    namespace,
    name: typeof raw.name === 'string' ? raw.name.trim() : '',
    craftedItemId:
      craftedObj && typeof craftedObj.id === 'number' && Number.isFinite(craftedObj.id)
        ? craftedObj.id
        : null,
    craftedItemName:
      craftedObj && typeof craftedObj.name === 'string' ? craftedObj.name.trim() : null,
    craftedQuantity,
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : null,
    reagents,
    fetchedAt: new Date().toISOString(),
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let body: RequestBody = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === 'object') body = parsed as RequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const recipeId = Number(body.recipe_id);
  if (!Number.isInteger(recipeId) || recipeId <= 0) {
    return jsonResponse({ error: 'Valid positive integer recipe_id is required.' }, 400);
  }

  const region = normalizeBnetRegion(body.region) ?? 'us';
  const force = body.force === true;
  const serviceClient = createServiceClient();

  if (!force) {
    const { data: cachedRow } = await serviceClient
      .from('recipe_details_cache')
      .select('*')
      .eq('recipe_id', recipeId)
      .maybeSingle<{
        recipe_id: number;
        namespace: string;
        name: string;
        crafted_item_id: number | null;
        crafted_item_name: string | null;
        crafted_quantity: number | null;
        description: string | null;
        reagents: unknown;
        fetched_at: string;
      }>();

    if (cachedRow) {
      return jsonResponse({
        cached: true,
        detail: {
          recipeId: cachedRow.recipe_id,
          namespace: cachedRow.namespace,
          name: cachedRow.name,
          craftedItemId: cachedRow.crafted_item_id !== null ? Number(cachedRow.crafted_item_id) : null,
          craftedItemName: cachedRow.crafted_item_name ?? null,
          craftedQuantity: cachedRow.crafted_quantity ?? null,
          description: cachedRow.description ?? null,
          reagents: Array.isArray(cachedRow.reagents) ? cachedRow.reagents : [],
          fetchedAt: cachedRow.fetched_at,
        },
      });
    }
  }

  const token = await getBnetAppToken();
  const namespacesToTry = [
    `static-forever-${region}`,
    `static-classic1x-${region}`,
    `static-classic-${region}`,
  ];

  let foundDetail: RecipeDetail | null = null;
  let lastStatus = 404;

  for (const ns of namespacesToTry) {
    const url = `https://${region}.api.blizzard.com/data/wow/recipe/${recipeId}?namespace=${encodeURIComponent(ns)}&locale=en_US`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    lastStatus = resp.status;
    if (resp.ok) {
      const json = (await resp.json()) as Record<string, unknown>;
      foundDetail = parseBlizzardRecipe(json, recipeId, ns);
      break;
    }
  }

  if (!foundDetail) {
    return jsonResponse(
      { error: `Recipe #${recipeId} not found in Blizzard API (HTTP ${lastStatus}).` },
      404,
    );
  }

  await serviceClient.from('recipe_details_cache').upsert(
    {
      recipe_id: foundDetail.recipeId,
      namespace: foundDetail.namespace,
      name: foundDetail.name,
      crafted_item_id: foundDetail.craftedItemId,
      crafted_item_name: foundDetail.craftedItemName,
      crafted_quantity: foundDetail.craftedQuantity,
      description: foundDetail.description,
      reagents: foundDetail.reagents,
      fetched_at: foundDetail.fetchedAt,
    },
    { onConflict: 'recipe_id' },
  );

  return jsonResponse({ cached: false, detail: foundDetail });
});
