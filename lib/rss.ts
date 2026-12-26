import { XMLParser } from "fast-xml-parser";

export interface Article { title: string; link: string; source: string; time: number; summary: string }

const parser = new XMLParser({ ignoreAttributes: true, processEntities: true, htmlEntities: true });

const plain = (value: unknown) =>
  String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&(quot|#x22);/g, '"').replace(/&(rsquo|lsquo|apos);/g, "'").replace(/\s+/g, " ").trim();

export function parseFeed(xml: string, source: string): Article[] {
  const items = parser.parse(xml)?.rss?.channel?.item ?? [];
  return (Array.isArray(items) ? items : [items]).map((i) => ({
    title: plain(i.title), link: String(i.link ?? "").trim(), source,
    time: Date.parse(i.pubDate), summary: plain(i.description).slice(0, 220),
  })).filter((a) => a.title && /^https?:\/\//.test(a.link) && Number.isFinite(a.time));
}
