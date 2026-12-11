import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { financialPeriods } from "../src/math/companyFacts.ts";

const read = (url) =>
  JSON.parse(
    execFileSync(
      "curl",
      [
        "--fail",
        "--silent",
        "--show-error",
        "--max-time",
        "30",
        "--user-agent",
        "AssetMind/3.0 (https://github.com/elcin31/assetmind-v031)",
        url,
      ],
      { maxBuffer: 40_000_000 },
    ),
  );
const directory = Object.values(
  read("https://www.sec.gov/files/company_tickers.json"),
);
const ciks = Object.fromEntries(
  directory.map((row) => [row.ticker, row.cik_str]),
);
const cached = {};
const catalog = process.argv.slice(2);
if (!catalog.length) throw new Error("Provide issuer tickers as arguments");
for (const symbol of catalog) {
  const cik = ciks[symbol.replace(".", "-")];
  if (!cik) continue;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const source =
    "https://data.sec.gov/api/xbrl/companyfacts/CIK" +
    String(cik).padStart(10, "0") +
    ".json";
  const facts = read(source);
  const updatedAt = new Date().toISOString();
  cached[symbol] = {
    name: facts.entityName,
    source,
    updatedAt,
    annual: financialPeriods(facts, "annual", updatedAt.slice(0, 10)),
    quarterly: financialPeriods(facts, "quarterly", updatedAt.slice(0, 10)),
  };
}
mkdirSync("server/sec", { recursive: true });
writeFileSync("server/sec/directory.json", JSON.stringify(ciks));
writeFileSync("server/sec/statements.json", JSON.stringify(cached));
console.log("Cached issuer filings:", Object.keys(cached).length);
