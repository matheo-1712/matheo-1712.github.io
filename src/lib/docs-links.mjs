// Documentation publiee par le depot lui-meme : son wiki GitHub et son site
// GitHub Pages (<owner>.github.io/<repo>). Rien a declarer : on sonde.
//
// Les metadonnees de l'API ne suffisent pas : `has_wiki` vaut vrai par defaut,
// meme quand le wiki ne contient aucune page. Seule une requete reelle tranche.

const TIMEOUT_MS = 10000;

async function get(url) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "portfolio-builder" },
    });
    await res.body?.cancel();
    return res;
  } catch {
    return null;
  }
}

// Chaque sonde renvoie l'URL trouvee, null si la page n'existe pas, ou
// undefined si l'on n'a pas pu savoir (panne, limitation de debit).

export async function findWiki(owner, repo) {
  const url = `https://github.com/${owner}/${repo}/wiki`;
  const res = await get(url);
  // Un wiki vide redirige vers l'accueil du depot : l'adresse d'arrivee compte.
  if (res?.ok) return /\/wiki\/?$/.test(new URL(res.url).pathname) ? url : null;
  if (res?.status === 404) return null;

  const home = await get(`https://raw.githubusercontent.com/wiki/${owner}/${repo}/Home.md`);
  return home?.ok ? url : undefined;
}

export async function findPages(owner, repo) {
  const host = `${owner.toLowerCase()}.github.io`;
  const url = repo.toLowerCase() === host ? `https://${host}/` : `https://${host}/${repo}/`;
  const res = await get(url);
  if (res?.ok) return res.url; // adresse finale : un domaine personnalise redirige
  return res?.status === 404 ? null : undefined;
}

const sameUrl = (a, b) => String(a).replace(/\/+$/, "") === String(b).replace(/\/+$/, "");

// Complete `project.links` avec `pages` et `wiki`. Un lien declare a la main,
// meme vide (`wiki: null`), est un choix explicite : on n'y touche pas.
// Quand une sonde ne conclut pas, le resultat de la collecte precedente reste.
export async function attachDocsLinks(projects, previous = []) {
  const before = new Map(previous.map((p) => [p.key, p.links || {}]));
  const found = [];

  await Promise.all(
    projects.map(async (project) => {
      const m = String(project.links?.repo || "").match(
        /^https:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/
      );
      if (!m) return;
      const [, owner, repo] = m;

      const [pages, wiki] = await Promise.all([findPages(owner, repo), findWiki(owner, repo)]);

      for (const [key, probe] of Object.entries({ pages, wiki })) {
        if (key in project.links) continue;
        const url = probe === undefined ? before.get(project.key)?.[key] : probe;
        if (!url || Object.values(project.links).some((u) => u && sameUrl(u, url))) continue;
        project.links[key] = url;
        found.push({ title: project.title, key, url });
      }
    })
  );

  return found;
}
