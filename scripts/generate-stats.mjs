import { writeFileSync } from "node:fs";

const login = process.env.GITHUB_LOGIN || "ebenali14-spec";
const token = process.env.GH_TOKEN;
if (!token) {
  console.error("GH_TOKEN manquant");
  process.exit(1);
}

const year = new Date().getUTCFullYear();
const from = `${year}-01-01T00:00:00Z`;

const query = `
query($login: String!, $from: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from) {
      totalCommitContributions
      totalPullRequestContributions
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 8, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "profile-stats",
  },
  body: JSON.stringify({ query, variables: { login, from } }),
});
const json = await res.json();
if (!res.ok || json.errors || !json.data?.user) {
  console.error(JSON.stringify(json, null, 2));
  process.exit(1);
}

const user = json.data.user;
const commits = user.contributionsCollection.totalCommitContributions;
const prs = user.contributionsCollection.totalPullRequestContributions;
const repos = user.repositories.totalCount;
const stars = user.repositories.nodes.reduce((s, r) => s + r.stargazerCount, 0);

// Langages : somme des octets sur tous les dépôts publics
const langs = new Map();
for (const repo of user.repositories.nodes) {
  for (const e of repo.languages.edges) {
    const cur = langs.get(e.node.name) || { size: 0, color: e.node.color || "#8b949e" };
    cur.size += e.size;
    langs.set(e.node.name, cur);
  }
}
const totalSize = [...langs.values()].reduce((s, l) => s + l.size, 0) || 1;
const top = [...langs.entries()]
  .sort((a, b) => b[1].size - a[1].size)
  .slice(0, 5)
  .map(([name, l]) => ({ name, color: l.color, pct: (l.size / totalSize) * 100 }));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const W = 500;
const H = 235;
const font = "'Segoe UI', Helvetica, Arial, sans-serif";

const statRows = [
  [`Commits en ${year}`, commits],
  ["Pull requests", prs],
  ["Dépôts publics", repos],
  ["Étoiles reçues", stars],
];

let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Statistiques GitHub de ${esc(login)}">
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="#ffffff" stroke="#d0d7de"/>
  <text x="25" y="38" font-family="${font}" font-size="18" font-weight="700" fill="#24292f">Statistiques GitHub</text>
`;

statRows.forEach(([label, value], i) => {
  const y = 80 + i * 32;
  svg += `  <text x="25" y="${y}" font-family="${font}" font-size="14" fill="#57606a">${esc(label)}</text>
  <text x="195" y="${y}" font-family="${font}" font-size="16" font-weight="700" fill="#24292f" text-anchor="end">${esc(value)}</text>
`;
});

svg += `  <text x="240" y="68" font-family="${font}" font-size="14" font-weight="700" fill="#24292f">Langages les plus utilisés</text>
`;

top.forEach((l, i) => {
  const y = 98 + i * 27;
  const barW = Math.max(2, (l.pct / 100) * 235);
  svg += `  <text x="240" y="${y}" font-family="${font}" font-size="12" fill="#57606a">${esc(l.name)}</text>
  <text x="475" y="${y}" font-family="${font}" font-size="12" fill="#57606a" text-anchor="end">${l.pct.toFixed(1)} %</text>
  <rect x="240" y="${y + 5}" width="235" height="7" rx="3.5" fill="#eaeef2"/>
  <rect x="240" y="${y + 5}" width="${barW.toFixed(1)}" height="7" rx="3.5" fill="${esc(l.color)}"/>
`;
});

svg += `</svg>\n`;

writeFileSync("stats.svg", svg, "utf8");
console.log(`stats.svg généré : ${commits} commits en ${year}, ${repos} dépôts, ${stars} étoiles`);
