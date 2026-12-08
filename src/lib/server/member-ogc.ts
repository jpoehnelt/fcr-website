const origin = "https://ogc.fallscreekranch.org/_member-wms";
const cacheName = "fcr-member-ogc-archive-v1";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

type ImageCache = {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
};

type MemberRequest = {
  signedIn: boolean;
  method: string;
  search: string;
  token: string | undefined;
  caches?: { open(name: string): Promise<ImageCache> };
  waitUntil?: (work: Promise<unknown>) => void;
};

function tileKey(method: string, search: string): string | undefined {
  if (method !== "GET") return;
  const query = new URLSearchParams(search);
  const fields = new Map(Array.from(query, ([key, value]) => [key.toUpperCase(), value]));
  const width = fields.get("WIDTH");
  if (
    fields.size === query.size &&
    fields.get("REQUEST")?.toLowerCase() === "getmap" &&
    (fields.get("CRS") ?? fields.get("SRS"))?.toUpperCase() === "EPSG:3857" &&
    (width === "256" || width === "512") && fields.get("HEIGHT") === width
  ) {
    return "https://fallscreekranch.org/members/ogc/cache-v1" + search;
  }
}

export async function memberOgc(request: MemberRequest, fetcher: typeof fetch = fetch): Promise<Response> {
  const { signedIn, method, search, token } = request;
  if (!signedIn) return new Response(null, { status: 401, headers: privateHeaders });
  if (search.length > 2048) return new Response(null, { status: 400, headers: privateHeaders });
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return new Response(null, { status: 503, headers: privateHeaders });
  }

  const key = tileKey(method, search);
  const cache = key ? await request.caches?.open(cacheName).catch(() => undefined) : undefined;
  const cached = key && cache ? await cache.match(key).catch(() => undefined) : undefined;
  if (cached) {
    return new Response(cached.body, {
      headers: { ...privateHeaders, "Content-Type": "image/png", "X-OGC-Cache": "HIT" },
    });
  }

  try {
    const options: RequestInit & { cf: { cacheTtl: number } } = {
      method,
      headers: { Authorization: `Bearer ${token}` },
      redirect: "manual",
      cf: { cacheTtl: 0 },
      signal: AbortSignal.timeout(18_000),
    };
    const response = await fetcher(origin + search, options);
    const contentType = response.headers.get("Content-Type")?.split(";")[0].trim();
    if (response.status !== 200 || !contentType || !["application/xml", "text/xml", "image/png", "application/json"].includes(contentType)) {
      await response.body?.cancel();
      return new Response(null, {
        status: response.status === 400 ? 400 : 502,
        headers: privateHeaders,
      });
    }

    if (key && cache && contentType === "image/png") {
      // Only the named Worker cache stores the PNG. Each read checks the session.
      const copy = new Response(response.clone().body, {
        headers: { "Content-Type": "image/png", "Cache-Control": "max-age=3600" },
      });
      const saving = cache.put(key, copy).catch(() => {});
      if (request.waitUntil) request.waitUntil(saving);
      else await saving;
    }
    return new Response(response.body, {
      headers: { ...privateHeaders, "Content-Type": contentType, "X-OGC-Cache": cache ? "MISS" : "BYPASS" },
    });
  } catch {
    return new Response(null, { status: 502, headers: privateHeaders });
  }
}
