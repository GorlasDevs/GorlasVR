// Shiny Pebbles wallet rules, shared by the server (authoritative) and the game (offline play).
// (This copy is generated from server/economy.js for the game: keep the two the same.)

const emptyWallet = () => ({ pebbles: 0, owned: [], equipped: [], lastClaim: null });

const itemOf = (catalog, id) => catalog.items.find((i) => i.id === id) || null;
const cooldownMs = (catalog) => catalog.dailyCooldownHours * 3600 * 1000;

// Cleans up a wallet loaded from storage so bad data cannot break the shop.
function normalizeWallet(w, catalog) {
  const out = emptyWallet();
  if (!w || typeof w !== 'object') return out;
  out.pebbles = Number.isFinite(w.pebbles) && w.pebbles > 0 ? Math.floor(w.pebbles) : 0;
  out.owned = [...new Set((Array.isArray(w.owned) ? w.owned : []).filter((id) => itemOf(catalog, id)))];
  out.lastClaim = Number.isFinite(w.lastClaim) ? w.lastClaim : null;
  out.equipped = sanitizeEquipped(out, catalog, Array.isArray(w.equipped) ? w.equipped : []);
  return out;
}

// Keeps only owned items, and only one item per slot (the later one wins).
function sanitizeEquipped(w, catalog, ids) {
  const bySlot = new Map();
  for (const id of ids) {
    const item = itemOf(catalog, id);
    if (item && w.owned.includes(id)) bySlot.set(item.slot, id);
  }
  return [...bySlot.values()];
}

// When the next daily reward can be claimed (a time in ms; 0 means right now).
function nextClaimAt(w, catalog) { return w.lastClaim == null ? 0 : w.lastClaim + cooldownMs(catalog); }

function claimDaily(w, catalog, now) {
  const at = nextClaimAt(w, catalog);
  if (now < at) return { ok: false, error: 'not ready', nextAt: at };
  w.pebbles += catalog.dailyAmount; w.lastClaim = now;
  return { ok: true, gained: catalog.dailyAmount, nextAt: now + cooldownMs(catalog) };
}

function buyItem(w, catalog, id) {
  const item = itemOf(catalog, id);
  if (!item) return { ok: false, error: 'unknown item' };
  if (w.owned.includes(id)) return { ok: false, error: 'already owned' };
  if (w.pebbles < item.price) return { ok: false, error: 'not enough Shiny Pebbles' };
  w.pebbles -= item.price; w.owned.push(id);
  return { ok: true, spent: item.price };
}

function buyBundle(w, catalog, id) {
  const bundle = catalog.bundles.find((b) => b.id === id);
  if (!bundle) return { ok: false, error: 'unknown bundle' };
  if (bundle.items.every((i) => w.owned.includes(i))) return { ok: false, error: 'you own all of it' };
  if (w.pebbles < bundle.price) return { ok: false, error: 'not enough Shiny Pebbles' };
  w.pebbles -= bundle.price;
  for (const i of bundle.items) if (!w.owned.includes(i)) w.owned.push(i);
  return { ok: true, spent: bundle.price };
}

// The equipped list you would get by toggling one item (equipping replaces whatever shares its slot).
function toggledEquipped(w, catalog, id) {
  if (w.equipped.includes(id)) return w.equipped.filter((i) => i !== id);
  return [...w.equipped, id];
}

function setEquipped(w, catalog, ids) {
  if (!Array.isArray(ids)) return { ok: false, error: 'bad outfit' };
  const wanted = ids.filter((id) => typeof id === 'string');
  if (wanted.some((id) => !w.owned.includes(id))) return { ok: false, error: 'you do not own that' };
  w.equipped = sanitizeEquipped(w, catalog, wanted);
  return { ok: true };
}

export { emptyWallet, normalizeWallet, sanitizeEquipped, nextClaimAt, claimDaily, buyItem, buyBundle, toggledEquipped, setEquipped, itemOf, cooldownMs };
