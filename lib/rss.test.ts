import { expect, it } from "vitest";
import { parseFeed } from "./rss";

const item = (link: string) => `<item><title><![CDATA[BTC &#8217;up&#8217; <b>5%</b>]]></title><link>${link}</link><pubDate>Wed, 23 Dec 2026 14:04:11 +0000</pubDate><description><![CDATA[<p><img src="x">Hello</p>]]></description></item>`;
const feed = (s: string) => `<rss><channel>${s}</channel></rss>`;

it("strips markup and drops unsafe links", () => {
  const out = parseFeed(feed(item("https://a.com/1") + item("javascript:alert(1)")), "A");
  expect(out).toHaveLength(1);
  expect(out[0]).toMatchObject({ title: "BTC ’up’ 5%", summary: "Hello", link: "https://a.com/1" });
});
it("handles one item and none", () => {
  expect(parseFeed(feed(item("https://a.com")), "A")).toHaveLength(1);
  expect(parseFeed(feed(""), "A")).toEqual([]);
});
