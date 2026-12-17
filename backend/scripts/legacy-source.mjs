// Reads the hard-coded itinerary out of legacy/Kashi-Yatra_v2.html without retyping it.
// Shared by the extraction script and the seed integrity test.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export function readLegacy(path) {
  const html = readFileSync(path, "utf8");

  // const days={ ... };  (object literal ending right before "const $=")
  const daysMatch = html.match(/const days=(\{[\s\S]*?\});\s*const \$=/);
  if (!daysMatch) throw new Error("Could not find `const days=` in legacy file");
  const days = vm.runInNewContext(`(${daysMatch[1]})`, Object.create(null));

  // if(d===end){items.push([...]);note='...'}
  const returnMatch = html.match(/if\(d===end\)\{items\.push\((\[[^\]]*\])\);note=('[^']*')\}/);
  // else if(d===21){items.push([...]);note='...'}
  const notReturnMatch = html.match(/else if\(d===(\d+)\)\{items\.push\((\[[^\]]*\])\);note=('[^']*')\}/);
  if (!returnMatch || !notReturnMatch) throw new Error("Could not find return-day special cases in legacy show()");

  const evalJs = (src) => vm.runInNewContext(`(${src})`, Object.create(null));
  const categoriesMatch = html.match(/const categories=(\[[^\]]*\]);/);
  const notesIntro = html.match(/<summary>Bus, stay &amp; personal notes<\/summary><p>([^<]*)<\/p>/);
  const placeholder = html.match(/id="trip-notes" placeholder="([^"]*)"/);
  const expensePlaceholder = html.match(/id="expense-name"[^>]*placeholder="([^"]*)"/);
  const homeBase = html.match(/<a href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=([^"]*)" target="_blank">([^<]*) ↗<\/a>/);
  const mapSuffix = html.match(/encodeURIComponent\(m\+', ([^']*)'\)/);
  const title = html.match(/<title>([^<]*)<\/title>/);

  return {
    days,
    returnDay: { item: evalJs(returnMatch[1]), note: evalJs(returnMatch[2]) },
    notReturnDay: { day: Number(notReturnMatch[1]), item: evalJs(notReturnMatch[2]), note: evalJs(notReturnMatch[3]) },
    categories: evalJs(categoriesMatch[1]),
    notesIntro: notesIntro[1].replace(/&amp;/g, "&"),
    notesPlaceholder: placeholder[1],
    expenseNamePlaceholder: expensePlaceholder[1],
    homeBase: { label: homeBase[2], mapQuery: decodeURIComponent(homeBase[1].replace(/\+/g, " ")) },
    mapSuffix: mapSuffix[1],
    pageTitle: title[1],
  };
}

export function slugify(s) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
