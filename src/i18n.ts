// Every text a person can see, in English and Romanian. Add a key to `en`
// first; TypeScript and tests/i18n.test.ts then insist on the Romanian one.
// Romanian uses the formal address ("Alegeți"), like the other Tefitzco tools.

export type Lang = 'en' | 'ro';
export const LANGS: readonly Lang[] = ['en', 'ro'];

const en = {
  // TODO(template): replace with your tool's tagline and texts.
  tagline: 'A free tool for engineers and students',
  skip: 'Skip to the content',
  menu: 'Menu',
  language: 'Language',
  theme: 'Theme',
  themeAuto: 'Same as system',
  themeLight: 'Light',
  themeDark: 'Dark',
  hello: 'This is where the tool goes.',
  example: 'Type a name: {name}',
  footerMadeBy: 'Made by Tefitzco',
  footerSource: 'Source code on GitHub',
  footerLicense: 'MIT license',
  footerThirdParty: 'Third-party licenses',
  footerPrivacy: 'Runs entirely in your browser: nothing you type leaves this page.',
};

export type Words = typeof en;

const ro: Words = {
  tagline: 'Un instrument gratuit pentru ingineri și studenți',
  skip: 'Salt la conținut',
  menu: 'Meniu',
  language: 'Limba',
  theme: 'Temă',
  themeAuto: 'Ca sistemul',
  themeLight: 'Luminoasă',
  themeDark: 'Întunecată',
  hello: 'Aici vine instrumentul.',
  example: 'Scrieți un nume: {name}',
  footerMadeBy: 'Realizat de Tefitzco',
  footerSource: 'Codul sursă pe GitHub',
  footerLicense: 'Licență MIT',
  footerThirdParty: 'Licențe terțe',
  footerPrivacy: 'Totul rulează în browser: nimic din ce scrieți nu părăsește pagina.',
};

export const WORDS: Record<Lang, Words> = { en, ro };

/** Replace {name} placeholders; unknown ones are left as they are. */
export function fill(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** The language to start in: a saved choice, else the first supported browser language, else English. */
export function initialLang(saved: string | null, browser: readonly string[]): Lang {
  if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  for (const l of browser) {
    const code = l.toLowerCase().slice(0, 2);
    if ((LANGS as readonly string[]).includes(code)) return code as Lang;
  }
  return 'en';
}

/** Put the texts of `lang` into every element marked with data-i18n attributes. */
export function applyWords(root: ParentNode, lang: Lang): void {
  const w = WORDS[lang] as Record<string, string>;
  const text = (key: string | undefined) => (key && key in w ? w[key] : undefined);
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((e) => {
    const t = text(e.dataset.i18n);
    if (t !== undefined) e.textContent = t;
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((e) => {
    const t = text(e.dataset.i18nLabel);
    if (t !== undefined) e.setAttribute('aria-label', t);
  });
  root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((e) => {
    const t = text(e.dataset.i18nPlaceholder);
    if (t !== undefined) e.placeholder = t;
  });
}
