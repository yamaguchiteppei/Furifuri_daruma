// 日本語と英語の切りかえ。?lang=ja / ?lang=en → 前に選んだ言語 → ブラウザの言語 の順に決める
'use strict';
const LANG = (() => {
  const q = new URLSearchParams(location.search).get('lang'); if (q === 'ja' || q === 'en') return q;
  try { const s = localStorage.getItem('daruma-lang'); if (s === 'ja' || s === 'en') return s; } catch (e) { /* 保存が使えない埋め込み表示 */ }
  return /^ja\b/i.test(navigator.language || 'ja') ? 'ja' : 'en';
})();
const L = (ja, en) => LANG === 'en' ? en : ja;
document.documentElement.lang = LANG;
if (LANG === 'en') {
  document.querySelectorAll('[data-en]').forEach(e => { e.innerHTML = e.dataset.en; });
  document.querySelectorAll('[data-en-label]').forEach(e => { e.setAttribute('aria-label', e.dataset.enLabel); });
}
// 切りかえボタン。選んだ言語を覚えて、その言語で開き直す
{
  const b = document.getElementById('bLang');
  b.textContent = L('English', '日本語'); b.lang = L('en', 'ja');
  b.addEventListener('click', () => {
    const to = L('en', 'ja'), u = new URL(location.href);
    try { localStorage.setItem('daruma-lang', to); } catch (e) { /* 保存できなくてもURLで切りかわる */ }
    u.searchParams.set('lang', to); location.replace(u.href);
  });
}
