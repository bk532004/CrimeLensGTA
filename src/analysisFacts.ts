export type CrimeRow = {
  year: number; police_service_id: string; police_service: string; violation: string;
  total_incidents: number | null; crime_rate: number | null; annual_change_pct: number | null;
};
export type Fact = {
  violation: string; service: string; start_year: number; end_year: number;
  start_rate: number | null; end_rate: number | null; cumulative_change_pct: number | null;
  end_incidents: number | null; published_annual_change_pct: number | null;
  peak_rate: number | null; peak_years: number[]; from_peak_change_pct: number | null;
  observed_year_count: number;
};
export const SERVICES = ["Durham", "Halton", "Peel", "Toronto", "York"];
export function rateChange(first: number | null | undefined, last: number | null | undefined) {
  if (first == null || last == null || first <= 0 || !Number.isFinite(first) || !Number.isFinite(last)) return null;
  return Number(((last - first) / first * 100).toFixed(2));
}
export function makeFacts(rows: CrimeRow[], violations: string[], from: number, to: number, services: string[]): Fact[] {
  return violations.flatMap(violation => (services.length ? services : SERVICES).map(service => {
    const data = rows.filter(r => r.police_service === service && r.violation === violation);
    const first = data.find(r => r.year === from);
    const last = data.find(r => r.year === to);
    const valid = data.filter(r => r.year >= from && r.year <= to && r.crime_rate != null);
    const peak = valid.length ? Math.max(...valid.map(r => r.crime_rate!)) : null;
    return {
      violation, service, start_year: from, end_year: to,
      start_rate: first?.crime_rate ?? null, end_rate: last?.crime_rate ?? null,
      cumulative_change_pct: from === to ? null : rateChange(first?.crime_rate, last?.crime_rate),
      end_incidents: last?.total_incidents ?? null,
      published_annual_change_pct: last?.annual_change_pct ?? null,
      peak_rate: peak,
      peak_years: peak == null ? [] : valid.filter(r => r.crime_rate === peak).map(r => r.year).sort((a,b) => a-b),
      from_peak_change_pct: from === to ? null : rateChange(peak, last?.crime_rate),
      observed_year_count: valid.length,
    };
  }));
}
const num = (v: number) => v.toLocaleString("en-CA", { maximumFractionDigits: 2 });
export function rateComparisonAnswer(f: Fact) {
  const label = f.violation.replace(/\s*\[\d+\]\s*$/, "");
  if (f.start_rate == null || f.end_rate == null) {
    return `For ${label} in ${f.service}, at least one endpoint rate (${f.start_year} or ${f.end_year}) is unavailable, so the change cannot be calculated.`;
  }
  const direction = f.end_rate > f.start_rate ? "increased" : f.end_rate < f.start_rate ? "decreased" : "was unchanged";
  let answer = `In ${f.service}, the police-reported rate for **${label}** ${direction} from **${num(f.start_rate)}** per 100,000 population in ${f.start_year} to **${num(f.end_rate)}** in ${f.end_year}.`;
  answer += f.cumulative_change_pct == null
    ? " The cumulative percentage change is not calculable from a zero baseline."
    : ` The **cumulative change over the period was ${f.cumulative_change_pct > 0 ? "+" : ""}${num(f.cumulative_change_pct)}%** (not an annual percentage change).`;
  if (f.peak_rate != null && f.end_rate < f.peak_rate && f.peak_years.some(y => y > f.start_year && y < f.end_year)) {
    answer += `\n\nThe highest observed rate in this period was ${num(f.peak_rate)} in ${f.peak_years.join(", ")}; it subsequently declined to the ${f.end_year} value` +
      (f.from_peak_change_pct == null ? "." : ` (a cumulative decline of ${num(Math.abs(f.from_peak_change_pct))}% from the peak).`);
  }
  return answer + "\n\nSource: Statistics Canada, Table 35-10-0180-01. Cumulative changes are calculated from the published rates.";
}

export function categoryComparisonAnswer(facts: Fact[]) {
  const [a, b] = facts;
  const display = (f: Fact) => f.violation.replace(/\s*\[\d+\]\s*$/, "");
  const sentences = facts.map(f =>
    f.end_rate == null
      ? `**${display(f)}:** rate not available.`
      : `**${display(f)}:** ${num(f.end_rate)} per 100,000 population.`);
  let answer = `In ${a.service} in ${a.end_year}:\n\n` + sentences.join("\n\n");
  if (a.end_rate != null && b.end_rate != null) {
    const difference = Math.abs(a.end_rate - b.end_rate);
    const higher = a.end_rate > b.end_rate ? a : b;
    answer += difference === 0 ? "\n\nBoth published rates were equal."
      : `\n\n${display(higher)} had the higher published rate by ${num(difference)} per 100,000 population.`;
  }
  return answer + "\n\nSource: Statistics Canada, Table 35-10-0180-01. Offence categories are compared separately, not added together.";
}

// v1.0 accuracy patch: statistical statements come only from these templates.
// The model never writes the factual answer or a contradictory summary.
const signedPercent = (v: number) => `${v > 0 ? "+" : ""}${num(v)}%`;
const displayLabel = (s: string) => s.replace(/\s*\[\d+\]\s*$/, "");
const rateUnit = "per 100,000 population";

function groupFacts(facts: Fact[]) {
  const byCategory = new Map<string, Fact[]>();
  for (const fact of facts) {
    byCategory.set(fact.violation, [...(byCategory.get(fact.violation) ?? []), fact]);
  }
  return [...byCategory.entries()];
}

function annualSentence(f: Fact) {
  const v = f.published_annual_change_pct;
  return v == null
    ? `Published ${f.end_year} annual rate change: not available.`
    : `Published ${f.end_year} annual rate change: **${signedPercent(v)}** (compared with the previous calendar year).`;
}

function trendLine(f: Fact, rows: CrimeRow[]) {
  const parts: string[] = [];
  if (f.start_year === f.end_year) {
    parts.push(f.end_rate == null ? `${f.end_year} rate: not available.`
      : `${f.end_year} rate: **${num(f.end_rate)}** ${rateUnit}.`);
  } else {
    const first = f.start_rate == null ? "not available" : num(f.start_rate);
    const last = f.end_rate == null ? "not available" : num(f.end_rate);
    parts.push(`Rate: ${first} (${f.start_year}) → ${last} (${f.end_year}) ${rateUnit}.`);
    parts.push(f.cumulative_change_pct == null
      ? "Cumulative percentage change is unavailable (zero or missing baseline/end rate)."
      : `Cumulative change: **${signedPercent(f.cumulative_change_pct)}**.`);
    if (f.peak_rate != null) {
      parts.push(`Highest observed rate: ${num(f.peak_rate)} in ${f.peak_years.join(", ")}.`);
      if (f.end_rate != null && f.end_rate < f.peak_rate && f.from_peak_change_pct != null) {
        parts.push(`From that peak to ${f.end_year}: ${signedPercent(f.from_peak_change_pct)} cumulative change.`);
      }
    }
    const changes = rows.filter(r => r.violation === f.violation && r.police_service === f.service &&
      r.year > f.start_year && r.year <= f.end_year && r.annual_change_pct != null);
    const increases = changes.filter(r => r.annual_change_pct! > 0);
    const decreases = changes.filter(r => r.annual_change_pct! < 0);
    if (increases.length) {
      const max = Math.max(...increases.map(r => r.annual_change_pct!));
      const years = increases.filter(r => r.annual_change_pct === max).map(r => r.year).sort((a,b) => a-b);
      parts.push(`Largest published annual rise within the period: ${signedPercent(max)} in ${years.join(", ")}.`);
    }
    if (decreases.length) {
      const min = Math.min(...decreases.map(r => r.annual_change_pct!));
      const years = decreases.filter(r => r.annual_change_pct === min).map(r => r.year).sort((a,b) => a-b);
      parts.push(`Largest published annual decline within the period: ${signedPercent(min)} in ${years.join(", ")}.`);
    }
    const expected = f.end_year - f.start_year + 1;
    if (f.observed_year_count < expected) {
      parts.push(`Rates were available for ${f.observed_year_count} of ${expected} years; the observed peak may not be the true period peak.`);
    }
  }
  parts.push(`Reported incidents in ${f.end_year}: ${f.end_incidents == null ? "not available" : num(f.end_incidents)}.`);
  parts.push(annualSentence(f));
  return `**${f.service}:** ${parts.join(" ")}`;
}

function directionAnswer(facts: Fact[], cumulative: boolean) {
  const field = cumulative ? "cumulative_change_pct" : "published_annual_change_pct";
  const first = facts[0];
  const basis = cumulative
    ? `Cumulative rate changes from ${first.start_year} to ${first.end_year}`
    : `Published annual rate changes in ${first.end_year} (relative to its previous calendar year)`;
  const sections = [
    ["Increased", facts.filter(f => (f[field] ?? 0) > 0)],
    ["Decreased", facts.filter(f => (f[field] ?? 0) < 0)],
    ["Unchanged", facts.filter(f => f[field] === 0)],
    ["Not available", facts.filter(f => f[field] == null)],
  ] as const;
  return [basis + ":", ...sections.map(([title, list]) =>
    `**${title} (${list.length}):** ${list.length ? list.map(f => f[field] == null ? f.service : `${f.service} (${signedPercent(f[field]!)})`).join(", ") : "none"}.`
  )].join("\n");
}

function rankAnswer(facts: Fact[], question: string) {
  const low = /\b(?:lowest|least|smallest|min(?:imum)?)\b/i.test(question);
  const count = /\b(?:incidents|counts?|number of (?:crimes|offen[cs]es|violations|cases))\b/i.test(question) &&
    !/\b(?:rate|rates)\b/i.test(question);
  const multiYear = facts[0].start_year !== facts[0].end_year;
  const annual = /\b(?:annual|year.over.year|yearly)\b/i.test(question) && /\b(?:change|increase|decrease|decline|growth)\b/i.test(question);
  const change = /\b(?:change|increase|decrease|decline|growth)\b/i.test(question) && !count;
  // Largest decline is the most negative change, not the greatest numeric value.
  const declining = change && /\b(?:decline|decrease|drop|fall|reduction)\b/i.test(question);
  const method = count ? "incidents" : change ? (multiYear && !annual ? "period change" : "annual change") : multiYear && !low ? "peak rate" : "rate";
  const value = (f: Fact) => method === "incidents" ? f.end_incidents : method === "period change" ? f.cumulative_change_pct :
    method === "annual change" ? f.published_annual_change_pct : method === "peak rate" ? f.peak_rate : f.end_rate;
  const available = facts.filter(f => value(f) != null);
  const increasing = change && /\b(?:increase|growth|rise)\b/i.test(question) && !declining;
  const valid = available.filter(f => declining ? value(f)! < 0 : increasing ? value(f)! > 0 : true);
  if (!valid.length) {
    if (available.length && declining) return "No service with a known change had a negative rate change in the requested comparison.";
    if (available.length && increasing) return "No service with a known change had a positive rate change in the requested comparison.";
    return "No published or calculable values are available for this comparison.";
  }
  if (multiYear && low && !change && !count) {
    return "For this multi-year request, the selected period's endpoint rates and observed peaks are shown below. The minimum across all years is not ranked automatically.";
  }
  const pickMin = declining ? !low : low;
  const best = pickMin ? Math.min(...valid.map(f => value(f)!)) : Math.max(...valid.map(f => value(f)!));
  const tied = valid.filter(f => value(f) === best);
  const unit = method === "incidents" ? " reported incidents" : method.includes("change") ? "%" : ` ${rateUnit}`;
  const scope = method === "peak rate" || method === "period change"
    ? `${facts[0].start_year}–${facts[0].end_year}` : String(facts[0].end_year);
  const metric = method === "incidents" ? "reported incident count" : method === "period change" ? "cumulative percentage change" :
    method === "annual change" ? "published annual percentage change" : method === "peak rate" ? "highest observed rate" : "published rate";
  if (declining && best >= 0) return `No service with a known ${metric} had a negative change in ${scope}.`;
  if (change && /\b(?:increase|growth|rise)\b/i.test(question) && best <= 0 && !low) return `No service with a known ${metric} had a positive change in ${scope}.`;
  return `Among the requested services, the ${pickMin ? "lowest" : "highest"} known ${metric} (${scope})` +
    ` was **${num(best)}${unit}**, for **${tied.map(f => f.service + (method === "peak rate" ? ` (${f.peak_years.join(", ")})` : "")).join(", ")}**.` +
    (available.length !== facts.length ? " Services with missing values are excluded." : "");
}

export function verifiedAnalysisAnswer(question: string, facts: Fact[], rows: CrimeRow[]) {
  if (!facts.length) return "No verified figures are available for the requested categories and services.";
  const sections: string[] = [];
  const isRank = /\b(?:highest|lowest|largest|smallest|biggest|most|least|rank|ranking)\b/i.test(question)
    && !/\b(?:trend|trends|major increases and declines|safest|most dangerous)\b/i.test(question);
  const isDirection = /\b(?:which|what|how many)\s+(?:(?:police|service|regional)\s+)*(?:services|regions|areas)\b/i.test(question) &&
    /\b(?:increas\w*|decreas\w*|declin\w*|ris\w*|fell|fall|chang\w*)\b/i.test(question);
  const isCause = /\b(?:why|cause[sd]?|causation|effect of|predict\w*|forecast\w*|safest|most dangerous)\b/i.test(question);
  if (isCause) {
    sections.push("These police-reported aggregate statistics describe observed patterns. They do not establish causes, individual safety, or future crime.");
  }
  for (const [violation, group] of groupFacts(facts)) {
    const lines: string[] = [`**${displayLabel(violation)}**`];
    if (isRank) lines.push(rankAnswer(group, question));
    if (isDirection) {
      const cumulative = group[0].start_year !== group[0].end_year &&
        !/\b(?:annual|year.over.year|yearly)\b/i.test(question);
      lines.push(directionAnswer(group, cumulative));
    }
    lines.push(...group.map(f => trendLine(f, rows)));
    sections.push(lines.join("\n\n"));
  }
  if (facts[0].start_year !== facts[0].end_year) {
    sections.push("Period changes compare the start and end years. Annual changes compare each published year with its previous calendar year. These are descriptive comparisons, not tests of statistical significance.");
  }
  if (groupFacts(facts).length > 1) sections.push("Offence categories are compared separately, not added together.");
  sections.push("Source: Statistics Canada, Table 35-10-0180-01. All numerical findings are calculated in this browser from the published-data snapshot; no language model generates the numerical findings.");
  return sections.join("\n\n");
}
