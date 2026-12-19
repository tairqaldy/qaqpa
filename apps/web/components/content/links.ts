// Outside links used by the content pages. One place, so a renamed bot or repo is one edit.
// (If lib/config.ts ever gets a BOT_URL, import it from there instead.)

export const BOT_HANDLE = "@atd_zcash_bot";
export const BOT_URL = "https://t.me/atd_zcash_bot";
export const REPO_URL = "https://github.com/tairqaldy/qaqpa";
export const ISSUES_URL = `${REPO_URL}/issues`;
export const DOCS = {
  privacy: `${REPO_URL}/blob/main/docs/privacy.md`,
  security: `${REPO_URL}/blob/main/docs/security.md`,
  how: `${REPO_URL}/blob/main/docs/how-it-works.md`,
  zcash: `${REPO_URL}/blob/main/docs/zcash.md`,
  deploy: `${REPO_URL}/blob/main/docs/deploy.md`,
} as const;
export const FAUCET_URL = "https://faucet.testnet.valargroup.dev";

/** Sources for the Kazakhstan summary on /terms (research/kazakhstan-context.md, checked 19 Dec 2026). */
export const LAW = {
  own: "https://zakon.uchet.kz/rus/docs/Z2300000193",
  payment: "https://zakon.uchet.kz/rus/docs/Z2300000193",
  tenge: "https://digitalbusiness.kz/2026-04-15/oplata-tovarov-i-uslug-v-kripte-priznana-nezakonnoy-v-kazahstane/",
  route: "https://tengrinews.kz/article/kazahstane-legalizovali-kriptovalyutu-mojno-chto-vs-esch-4019/",
  privacy: "https://aifc.kz/wp-content/uploads/2024/06/daa_v5_01.01.2026.pdf",
} as const;
