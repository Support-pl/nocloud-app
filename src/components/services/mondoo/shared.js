// Helpers shared by the Mondoo order page and results block.

const domainPattern =
  /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

export const isDomain = (value) => domainPattern.test(value);

// Accepts what people paste: URLs, mixed case, duplicates.
export function cleanDomains(values) {
  return [
    ...new Set(
      (values ?? [])
        .map((value) =>
          String(value)
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, "")
            .replace(/[/?#].*$/, "")
        )
        .filter(Boolean)
    ),
  ];
}

// What a product's free trial is counted against, as billing does it: its
// group, by default the plan type. product is a plan's product; plan its plan.
export function trialGroup(product, plan) {
  return product?.meta?.trial?.group || plan?.type || "mondoo";
}

export function periodLabel(seconds, t) {
  const day = 86400;

  if (!seconds) return "";
  if (seconds % (365 * day) === 0) return t("year", seconds / (365 * day));
  if (seconds % (30 * day) === 0) return t("month", seconds / (30 * day));
  return t("day", Math.round(seconds / day));
}

export const ratings = [
  { key: "CRITICAL", color: "#b71c1c" },
  { key: "HIGH", color: "#e65100" },
  { key: "MEDIUM", color: "#f9a825" },
  { key: "LOW", color: "#1565c0" },
  { key: "NONE", color: "#757575" },
];

export const ratingColor = (rating) =>
  ratings.find(({ key }) => key === rating)?.color ?? "#757575";

export const gradeColor = (grade) =>
  ({ A: "#2e7d32", B: "#689f38", C: "#f9a825", D: "#e65100", F: "#b71c1c" })[
    String(grade ?? "").charAt(0).toUpperCase()
  ] ?? "#757575";

// Mondoo dates come as RFC 3339 strings, the driver's own as unix seconds.
// Formatted in the app's language, not the browser's.
function toDate(value) {
  if (!value) return null;
  const date = new Date(typeof value === "number" ? value * 1000 : value);

  return isNaN(date) ? null : date;
}

export function shortDate(value, locale) {
  const date = toDate(value);

  return date ? date.toLocaleDateString(locale || undefined) : "-";
}

export function dateTime(value, locale) {
  const date = toDate(value);

  return date
    ? date.toLocaleString(locale || undefined, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
}

// The login typed into the form, as the driver takes it; nothing when the
// form was left empty.
export const emptyLogin = () => ({ user: "", password: "", key: "" });
export function loginParams(login) {
  const password = login?.password ?? "";
  const key = (login?.key ?? "").trim();

  if (!password && !key) return {};
  return {
    login: {
      user: (login.user ?? "").trim() || "root",
      ...(password && { password }),
      ...(key && { key }),
    },
  };
}

// Whether a scan of `scanned` covers `host`: a domain scan finds and checks
// subdomains, so example.com covers shop.example.com.
export const covers = (host, scanned) =>
  !!host && (host === scanned || host.endsWith(`.${scanned}`));

// The Mondoo domain scan among instances that covers a domain, the closest
// match first (a scan of shop.example.com before one of example.com).
export function scanFor(instances, domain) {
  const host = cleanDomains([domain])[0];
  const closest = (inst) =>
    Math.max(
      0,
      ...cleanDomains(inst.config?.domains)
        .filter((scanned) => covers(host, scanned))
        .map((scanned) => scanned.length)
    );

  return (instances ?? [])
    .filter(
      (inst) =>
        inst.type === "mondoo" &&
        !["DELETED", "DELETING"].includes(inst.state?.state) &&
        closest(inst) > 0
    )
    .sort((a, b) => closest(b) - closest(a))[0];
}

// The domains the customer's Mondoo scans already check, typed in by hand
// too: the order page lists them as checked, not as missing.
export function scannedDomains(instances) {
  return cleanDomains(
    (instances ?? [])
      .filter(
        (inst) =>
          inst.type === "mondoo" &&
          !inst.config?.instance &&
          !["DELETED", "DELETING"].includes(inst.state?.state)
      )
      .flatMap((inst) => inst.config?.domains ?? [])
  );
}

// The domains the customer's other services live on: hosting, SSL, domains.
// The customer's services that carry a domain (hosting, a registered domain),
// as domain -> service uuid: the first service of each domain.
export function domainOwners(instances) {
  const owners = {};
  for (const inst of instances ?? []) {
    if (gone(inst)) continue;
    let domain;
    switch (inst.type) {
      case "cpanel":
        domain = inst.config?.domain;
        break;
      case "goget":
      case "opensrs":
        domain = inst.resources?.domain;
        break;
    }
    const [clean] = cleanDomains([domain].filter(Boolean));
    if (clean && isDomain(clean) && !owners[clean]) owners[clean] = inst.uuid;
  }
  return owners;
}

export function ownDomains(instances) {
  return Object.keys(domainOwners(instances));
}

// The Mondoo showcase this account sees, if any. While Mondoo is in beta the
// API lists its showcase to beta testers only, so this is what decides
// whether Mondoo is offered at all. A showcase is Mondoo's when one of its
// items is sold by a Mondoo provider, or when the admin typed it so.
export function mondooShowcase(showcases, providers) {
  const mondoo = new Set(
    (providers ?? []).filter(({ type }) => type === "mondoo").map(({ uuid }) => uuid)
  );

  return (showcases ?? []).find(
    (showcase) =>
      showcase.meta?.type === "mondoo" ||
      showcase.items?.some(({ servicesProvider }) => mondoo.has(servicesProvider))
  );
}

const gone = (inst) => ["DELETED", "DELETING"].includes(inst.state?.state);

// The customer's servers with us that a scan can reach over SSH: VDS and
// dedicated servers of every driver whose instances carry the address the
// scan runner needs (ione, Proxmox listed as ione, OVH, Keyweb). Where the
// login or password is not on the instance, the customer can give one for a
// run ("scan with a different login").
const serverTypes = ["ione", "ovh", "keyweb"];

export const scannable = (inst) =>
  serverTypes.includes(inst.type) &&
  !gone(inst) &&
  !["INIT", "PENDING"].includes(inst.state?.state);

export function ownServers(instances) {
  return (instances ?? [])
    .filter(scannable)
    .map((inst) => ({
      uuid: inst.uuid,
      title: inst.title,
      ip: inst.state?.meta?.networking?.public?.[0] ?? "",
    }));
}

// The Mondoo scan of a server (its instance uuid), if the account has one.
export function serverScan(instances, uuid) {
  if (!uuid) return undefined;
  return (instances ?? []).find(
    (inst) =>
      inst.type === "mondoo" && !gone(inst) && inst.config?.instance === uuid
  );
}
