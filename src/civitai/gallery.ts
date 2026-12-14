export const CIVITAI_MATCHES = [
  "https://civitai.com/*",
  "https://civitai.red/*",
  "https://civitai.green/*",
];

export function modelId(url: URL): string | undefined {
  if (url.protocol !== "https:" || !CIVITAI_MATCHES.includes(`${url.origin}/*`)) return;
  return /^\/models\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1];
}

export function originalImage(raw: string): { url: string; extension: string } | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return;
  }
  if (url.origin !== "https://image.civitai.com" || url.username || url.password) return;

  const match = /^(\/[\w-]+\/[\w-]+\/)\/?(?:[^/]+\/)?([^/]+\.(jpe?g|png|webp|gif|avif))$/i.exec(
    url.pathname,
  );
  if (!match) return;
  const [, prefix, name, extension] = match;
  if (!prefix || !name || !extension) return;
  return { url: `${url.origin}${prefix}original=true/${name}`, extension: extension.toLowerCase() };
}
