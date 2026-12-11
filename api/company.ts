import { fetchProvider } from '../server/providerTransport.js';
import type { VercelRequest, VercelResponse } from "@vercel/node";
import directory from "../server/sec/directory.json" with { type: "json" };
import statements from "../server/sec/statements.json" with { type: "json" };
import type { ReportPeriod } from "../src/math/companyFacts.js";
import { publicSeries } from "../server/publicSeries.js";
import {
  annualRatios,
  financialPeriods,
  trailingTwelveMonths,
  type CompanyFacts,
} from "../src/math/companyFacts.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).end();
  const symbol = String(req.query.symbol ?? "")
    .trim()
    .toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))
    return res.status(400).json({ error: "Некорректный тикер" });
  try {
    const cikValue = (directory as Record<string, number>)[
      symbol.replace(".", "-")
    ];
    if (!cikValue)
      return res
        .status(404)
        .json({ error: "Тикер отсутствует в справочнике эмитентов SEC." });
    const source =
      "https://data.sec.gov/api/xbrl/companyfacts/CIK" +
      String(cikValue).padStart(10, "0") +
      ".json";
    let statement: {
      name: string;
      source: string;
      updatedAt: string;
      annual: ReportPeriod[];
      quarterly: ReportPeriod[];
    };
    let archived = false;
    try {
      const facts: CompanyFacts = JSON.parse(
        await publicSeries(source, 3600000),
      );
      const updatedAt = new Date().toISOString();
      const day = updatedAt.slice(0, 10);
      statement = {
        name: facts.entityName,
        source,
        updatedAt,
        annual: financialPeriods(facts, "annual", day),
        quarterly: financialPeriods(facts, "quarterly", day),
      };
    } catch (issue) {
      const saved = (statements as Record<string, typeof statement>)[symbol];
      if (!saved) throw issue;
      statement = saved;
      archived = true;
    }
    const { annual } = statement;
    let marketCap: number | null = null;
    let industry = "";
    if (process.env.FINNHUB_API_KEY) {
      try {
        const profileResponse = await fetchProvider(
          "https://finnhub.io/api/v1/stock/profile2?symbol=" +
            encodeURIComponent(symbol),
          {
            headers: { "X-Finnhub-Token": process.env.FINNHUB_API_KEY },
            signal: AbortSignal.timeout(4000),
          },
        );
        if (profileResponse.ok) {
          const profile = await profileResponse.json();
          if (
            profile.currency === "USD" &&
            Number.isFinite(profile.marketCapitalization) &&
            profile.marketCapitalization > 0
          )
            marketCap = profile.marketCapitalization * 1e6;
          industry = String(profile.finnhubIndustry ?? "");
        }
      } catch {
        /* SEC statements remain available independently of profile coverage. */
      }
    }
    const ttm = trailingTwelveMonths(statement.quarterly);
    const ratios = annual.length
      ? annualRatios(
          annual[0],
          annual[1],
          marketCap,
          !industry || /bank|financial|insurance/i.test(industry),
        )
      : null;
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.json({ ...statement, symbol, archived, ratios, industry, ttm });
  } catch (error) {
    return res
      .status(502)
      .json({
        error: error instanceof Error ? error.message : "SEC недоступна",
      });
  }
}
