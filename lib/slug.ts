export function slugify(x: string) {
  return x.toLowerCase().replace(/^dr\.?\s+/, "dr ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/**
 * Short booking links from a name: "Dr. Sahitya Saxena" → sahitya, then sahitya-s,
 * sahitya-saxena, sahitya-saxena-2 … The /d/ in the link already says it's a doctor.
 */
export function shortSlugCandidates(name: string) {
  const parts = slugify(name.replace(/^\s*dr\.?\s+/i, "")).split("-").filter(Boolean);
  if (!parts.length) return [];
  const [first, ...rest] = parts;
  const last = rest[rest.length - 1];
  const c = [first];
  if (last) c.push(`${first}-${last[0]}`, `${first}-${last}`);
  const full = parts.join("-");
  if (!c.includes(full)) c.push(full);
  for (let i = 2; i <= 20; i++) c.push(`${full}-${i}`);
  return c;
}
