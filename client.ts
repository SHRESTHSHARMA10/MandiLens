import { QueryClient, useQuery } from "@tanstack/react-query";
export const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60000, retry: 1, refetchOnWindowFocus: false },
  },
});
export type Quote = {
  median: number | null;
  market_count: number;
  coverage: string;
  change_pct?: number | null;
  partial_markets: number;
};
export type Region = Quote & { region: string };
export type Mandi = {
  name: string;
  market_id: number;
  state_key: string;
  district_key: string;
  median: number;
  reports: {
    variety: string;
    grade: string;
    modal: number;
    low: number | null;
    high: number | null;
    quality: string;
  }[];
};
export type Product = { variety: string; grade: string };
export type Items<T> = { items: T[] };
type Params = Record<string, string | number>;
export async function request<T>(
  path: string,
  params: Params,
  signal: AbortSignal,
): Promise<T> {
  const url = new URL("/api/v1/" + path, location.origin);
  for (const [k, v] of Object.entries(params))
    if (v !== "") url.searchParams.set(k, String(v));
  const r = await fetch(url, { signal });
  if (!r.ok)
    throw Error(
      r.status === 422
        ? "Selection unavailable. Check the filters."
        : "Cannot reach the price service.",
    );
  return r.json();
}
export function useApi<T>(path: string, params: Params = {}, enabled = true) {
  return useQuery({
    queryKey: [path, params],
    enabled,
    refetchInterval: path === "data-status" ? 300000 : false,
    queryFn: ({ signal }) => request<T>(path, params, signal),
  });
}
export function useProducts(crop: string) {
  return useQuery({
    queryKey: ["varieties", crop],
    queryFn: async ({ signal }) => {
      const all: Product[] = [];
      for (;;) {
        const { items } = await request<Items<Product>>(
          "varieties",
          { crop, offset: all.length, limit: 200 },
          signal,
        );
        all.push(...items);
        if (items.length < 200) return all;
      }
    },
  });
}
export function normalized(s: string) {
  const key = s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const aliases: Record<string, string> = {
    nctofdelhi: "delhi",
    chattisgarh: "chhattisgarh",
    keralam: "kerala",
    andamanandnicobar: "andamannicobar",
    uttrakhand: "uttarakhand",
  };
  return aliases[key] ?? key;
}
export const shortDate = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
export function dates(first: string, last: string) {
  const days = [];
  for (let t = Date.parse(first); t <= Date.parse(last); t += 86400000)
    days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}
