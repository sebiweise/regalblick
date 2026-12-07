/** Links zum Projekt auf GitHub, für Fußzeile und Fehlermeldungen. */
export const REPO_URL = "https://github.com/sebiweise/regalblick";
export const README_URL = `${REPO_URL}#readme`;
export const CHANGELOG_URL = `${REPO_URL}/blob/master/CHANGELOG.md`;
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LICENSE_URL = `${REPO_URL}/blob/master/LICENSE`;

/**
 * Neues Issue mit Vorlage (.github/ISSUE_TEMPLATE). Für Fehler füllt der Link das Feld „Regalblick-Version“
 * schon aus, z. B. „0.2.0 (Docker)“.
 */
export function issueUrl(template: "fehler" | "wunsch", version?: string): string {
  const params = new URLSearchParams({ template: `${template}.yml` });
  if (template === "fehler" && version) params.set("version", version);
  return `${REPO_URL}/issues/new?${params.toString()}`;
}
