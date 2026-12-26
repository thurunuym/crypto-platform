import { NextResponse } from "next/server";
import { parseFeed } from "@/lib/rss";

const FEEDS = {
  Cointelegraph: "https://cointelegraph.com/rss",
  Decrypt: "https://decrypt.co/feed",
  "The Block": "https://www.theblock.co/rss.xml",
  CryptoSlate: "https://cryptoslate.com/feed/",
  NewsBTC: "https://www.newsbtc.com/feed/",
};

const get = async (url: string) => {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 300 }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
};

export async function GET() {
  const names = Object.keys(FEEDS) as (keyof typeof FEEDS)[];
  const [mood, ...feeds] = await Promise.allSettled([
    get("https://api.alternative.me/fng/?limit=1").then((r) => r.json()),
    ...names.map(async (n) => parseFeed(await (await get(FEEDS[n])).text(), n)),
  ]);
  const top = mood.status === "fulfilled" ? mood.value?.data?.[0] : undefined;
  return NextResponse.json({
    articles: feeds.flatMap((f) => (f.status === "fulfilled" ? f.value : [])).sort((a, b) => b.time - a.time),
    failed: names.filter((_, i) => feeds[i].status === "rejected"),
    mood: top ? { value: +top.value, label: String(top.value_classification) } : null,
  });
}
