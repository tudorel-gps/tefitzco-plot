import './style.css';
import { applyWords, initialLang, type Lang } from './i18n';
import { applyTheme, loadPrefs, savePrefs, type ThemePref } from './prefs';
import { CALC_URL, LAB_URL, REPO_URL, TOOL_NAME } from './site';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const langEl = $<HTMLSelectElement>('lang');
const themeEl = $<HTMLSelectElement>('theme');

const prefs = loadPrefs();
let lang: Lang = initialLang(prefs.lang ?? null, navigator.languages ?? [navigator.language]);

function render(): void {
  document.documentElement.lang = lang;
  langEl.value = lang;
  applyWords(document, lang);
}

document.title = TOOL_NAME;
$('tool-name').textContent = TOOL_NAME;
$<HTMLAnchorElement>('github-link').href = REPO_URL;
$<HTMLAnchorElement>('calc-link').href = CALC_URL;
$<HTMLAnchorElement>('lab-link').href = LAB_URL;
themeEl.value = prefs.theme;
applyTheme(document.documentElement, prefs.theme);

langEl.addEventListener('change', () => {
  lang = langEl.value as Lang;
  prefs.lang = lang;
  savePrefs(prefs);
  render();
});
themeEl.addEventListener('change', () => {
  prefs.theme = themeEl.value as ThemePref;
  savePrefs(prefs);
  applyTheme(document.documentElement, prefs.theme);
});

render();
