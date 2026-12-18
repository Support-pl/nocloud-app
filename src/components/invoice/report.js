import { utils, writeFile } from "xlsx";

/** The account a charge belongs to: the one that sent an AI request (meta.user), else the record's. */
export const spentBy = (record) => record.meta?.user || record.account;

/** A request an AI package paid: the driver writes it with a zero cost and the NCU in meta.credit. */
export const isPackageCredit = (record) =>
  record.meta?.reason === "AI package credit";

/**
 * What a record did to the money, whatever service wrote it: took from the balance, put money on
 * it (a top-up, a refund, a start credit), or spent an AI package bought before. The report adds up
 * each kind on its own, so a package bought and the requests it later paid are never counted twice.
 */
export const KINDS = ["charged", "credited", "package"];

const kindOf = (record, amount) => {
  if (isPackageCredit(record)) return "package";
  return amount < 0 ? "credited" : "charged";
};

/** The token columns, in order; each key is also the column's locale key. */
const TOKEN_KEYS = ["input", "cached", "cache_write", "output", "reasoning"];

/**
 * The tokens the AI driver writes on a request's record: input (cached and cache-written ones
 * included), cached, written to cache, output (reasoning included) and reasoning. Records written
 * before, requests without tokens (images, video, speech) and the second record of a request a
 * package and the balance split carry none.
 */
export const tokensOf = (record) => {
  const meta = record.meta ?? {};
  if (typeof meta.input_tokens !== "number") return undefined;
  return {
    input: meta.input_tokens,
    cached: +meta.cached_tokens || 0,
    cache_write: +meta.cache_write_tokens || 0,
    output: +meta.output_tokens || 0,
    reasoning: +meta.reasoning_tokens || 0,
  };
};

/** A row without tokens leaves the cells empty rather than showing a false 0. */
const tokenCells = (tokens) =>
  TOKEN_KEYS.map((key) => (tokens ? tokens[key] : ""));

const round = (value, digits = 2) => {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
};

/**
 * One record as the report lists it. `ctx` turns ids into names:
 * accountName(uuid), instance(uuid), modelName(key), keyName(id), toDate(unix),
 * labels {ai, other, deleted}, currency {title, rate}. The amount is positive: its kind says
 * which way the money went.
 */
export function toRow(record, ctx) {
  const instance = record.instance ? ctx.instance(record.instance) : undefined;
  const packageCredit = isPackageCredit(record);

  let service = ctx.labels.other;
  if (instance) {
    service = instance.title;
  } else if (record.instance) {
    service = `${ctx.labels.deleted} (${record.instance.split("-")[0]})`;
  } else if (record.meta?.model) {
    service = ctx.labels.ai;
  }

  const details = [
    record.product,
    record.resource,
    record.meta?.model && ctx.modelName(record.meta.model),
    record.meta?.key && ctx.keyName(record.meta.key),
    record.meta?.description,
  ].filter(Boolean);

  const signed = packageCredit
    ? (+record.meta.credit || 0) * (ctx.currency.rate || 1)
    : +record.cost || 0;

  return {
    account: spentBy(record),
    accountName: ctx.accountName(spentBy(record)),
    date: ctx.toDate(Number(record.exec)),
    paid: record.meta?.payment_date
      ? ctx.toDate(Number(record.meta.payment_date))
      : "",
    service,
    details: details.join(", "),
    kind: kindOf(record, signed),
    tokens: tokensOf(record),
    amount: Math.abs(signed),
    currency: packageCredit
      ? ctx.currency.title
      : record.currency?.title ?? ctx.currency.title,
  };
}

const emptyKinds = () => ({ charged: 0, credited: 0, package: 0 });

/**
 * The report's three views of the same rows: each account's totals by kind, each service's totals
 * by kind, and every record of each account. Amounts in different currencies are never added
 * together: a second currency gets lines of its own.
 */
export function buildReport(rows) {
  const summary = new Map();
  const services = new Map();
  const accounts = new Map();

  for (const row of rows) {
    const summaryKey = `${row.account}|${row.currency}`;
    const line = summary.get(summaryKey) ?? {
      accountName: row.accountName,
      currency: row.currency,
      ...emptyKinds(),
    };
    line[row.kind] += row.amount;
    summary.set(summaryKey, line);

    const serviceKey = `${row.service}|${row.account}|${row.currency}`;
    const service = services.get(serviceKey) ?? {
      service: row.service,
      accountName: row.accountName,
      currency: row.currency,
      count: 0,
      tokens: undefined,
      ...emptyKinds(),
    };
    service.count += 1;
    if (row.tokens) {
      const sum =
        service.tokens ?? Object.fromEntries(TOKEN_KEYS.map((key) => [key, 0]));
      for (const key of TOKEN_KEYS) sum[key] += row.tokens[key];
      service.tokens = sum;
    }
    service[row.kind] += row.amount;
    services.set(serviceKey, service);

    const account = accounts.get(row.account) ?? {
      name: row.accountName,
      rows: [],
      spent: 0,
    };
    account.rows.push(row);
    if (row.kind !== "credited") account.spent += row.amount;
    accounts.set(row.account, account);
  }

  const spent = (line) => line.charged + line.package;
  return {
    summary: [...summary.values()].sort((a, b) => spent(b) - spent(a)),
    services: [...services.values()].sort((a, b) => spent(b) - spent(a)),
    accounts: [...accounts.values()].sort((a, b) => b.spent - a.spent),
  };
}

/** Excel's sheet names: at most 31 characters, none of []:*?/\, and unique in the book. */
export function sheetName(name, taken) {
  const base =
    String(name).replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "-";
  let candidate = base;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
    const suffix = ` (${i})`;
    candidate = base.slice(0, 31 - suffix.length) + suffix;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

const sheet = (rows, widths) => {
  const ws = utils.aoa_to_sheet(rows);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  return ws;
};

/** Writes the report as an .xlsx file and hands it to the browser. `t` names the columns. */
export function downloadReport(report, { t, period, fileName }) {
  const book = utils.book_new();
  const taken = new Set();
  const add = (ws, name) =>
    utils.book_append_sheet(book, ws, sheetName(name, taken));
  const kindTitles = KINDS.map((kind) => t(`invoices.full_report.kind_${kind}`));
  const kindValues = (line) => KINDS.map((kind) => round(line[kind]));
  const tokenTitles = TOKEN_KEYS.map((key) =>
    t(`invoices.full_report.tokens_${key}`)
  );
  const oneCurrency =
    new Set(report.summary.map((line) => line.currency)).size <= 1;

  const summaryRows = [
    [t("invoices.full_report.period"), period],
    [],
    [
      t("invoices.full_report.account"),
      ...kindTitles,
      t("invoices.full_report.currency"),
    ],
    ...report.summary.map((line) => [
      line.accountName,
      ...kindValues(line),
      line.currency,
    ]),
  ];
  if (oneCurrency && report.summary.length > 1) {
    const total = emptyKinds();
    for (const line of report.summary) {
      for (const kind of KINDS) total[kind] += line[kind];
    }
    summaryRows.push([
      t("invoices.reports.total"),
      ...kindValues(total),
      report.summary[0].currency,
    ]);
  }
  summaryRows.push([], [t("invoices.full_report.kinds_note")]);
  add(
    sheet(summaryRows, [30, 18, 18, 18, 10]),
    t("invoices.full_report.summary")
  );

  add(
    sheet(
      [
        [
          t("invoices.reports.service"),
          t("invoices.full_report.account"),
          t("invoices.full_report.count"),
          ...tokenTitles,
          ...kindTitles,
          t("invoices.full_report.currency"),
        ],
        ...report.services.map((line) => [
          line.service,
          line.accountName,
          line.count,
          ...tokenCells(line.tokens),
          ...kindValues(line),
          line.currency,
        ]),
      ],
      [36, 30, 10, 14, 14, 14, 14, 14, 18, 18, 18, 10]
    ),
    t("invoices.full_report.services")
  );

  for (const account of report.accounts) {
    add(
      sheet(
        [
          [
            t("transactionDate"),
            t("transactionPaymentDate"),
            t("invoices.reports.service"),
            t("invoices.full_report.details"),
            ...tokenTitles,
            t("invoices.full_report.kind"),
            t("invoices.reports.amount"),
            t("invoices.full_report.currency"),
          ],
          ...account.rows.map((row) => [
            row.date,
            row.paid,
            row.service,
            row.details,
            ...tokenCells(row.tokens),
            t(`invoices.full_report.kind_${row.kind}`),
            round(row.amount, 6),
            row.currency,
          ]),
        ],
        [20, 20, 36, 44, 14, 14, 14, 14, 14, 18, 12, 10]
      ),
      account.name
    );
  }

  writeFile(book, fileName, { compression: true });
}
