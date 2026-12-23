// Troca de idioma das páginas: PT-BR por padrão, EN só quando escolhido no seletor.
// Os textos ficam em i18n/pt-BR.js e i18n/en.js, carregados antes deste arquivo.
(function () {
  var STORAGE_KEY = 'lang';
  var DEFAULT_LANG = 'pt-BR';
  var LANGS = ['pt-BR', 'en'];
  var dicts = window.I18N_DICTS || {};
  var root = document.documentElement;

  function readLang() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      return LANGS.indexOf(saved) >= 0 ? saved : DEFAULT_LANG;
    } catch (e) {
      return DEFAULT_LANG;
    }
  }

  var lang = readLang();
  root.lang = lang;
  // esconde a página até traduzir, para não piscar o texto em português
  if (lang !== DEFAULT_LANG) root.classList.add('i18n-pending');

  function each(list, fn) {
    Array.prototype.forEach.call(list, fn);
  }

  function t(key, vars) {
    var dict = dicts[lang] || {};
    var text = key in dict ? dict[key] : (dicts[DEFAULT_LANG] || {})[key];
    if (text == null) return key;
    if (vars) {
      text = text.replace(/\{(\w+)\}/g, function (match, name) {
        return name in vars ? vars[name] : match;
      });
    }
    return text;
  }

  // Mensagens que o servidor manda prontas (em português): procura a chave server.*
  // cujo texto em PT bate com a mensagem e devolve a versão do idioma atual.
  function serverMessage(message) {
    if (typeof message !== 'string') return message;
    var pt = dicts[DEFAULT_LANG] || {};
    for (var key in pt) {
      if (key.indexOf('server.') !== 0) continue;
      var names = [];
      var pattern = pt[key]
        .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
        .replace(/\{(\w+)\}/g, function (match, name) {
          names.push(name);
          return '(.+?)';
        });
      var found = new RegExp('^' + pattern + '$').exec(message);
      if (found) {
        var vars = {};
        names.forEach(function (name, i) { vars[name] = found[i + 1]; });
        return t(key, vars);
      }
    }
    return message;
  }

  var ATTRS = [
    ['data-i18n-placeholder', 'placeholder'],
    ['data-i18n-title', 'title'],
    ['data-i18n-aria-label', 'aria-label'],
    ['data-i18n-alt', 'alt'],
    ['data-i18n-content', 'content']
  ];

  function apply(scope) {
    scope = scope || document;
    each(scope.querySelectorAll('[data-i18n]'), function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    ATTRS.forEach(function (pair) {
      each(scope.querySelectorAll('[' + pair[0] + ']'), function (el) {
        el.setAttribute(pair[1], t(el.getAttribute(pair[0])));
      });
    });
  }

  function syncToggles() {
    each(document.querySelectorAll('[data-lang-toggle] button[data-lang]'), function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-lang') === lang));
    });
  }

  function setLang(next) {
    if (LANGS.indexOf(next) < 0 || next === lang) return;
    lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (e) {}
    root.lang = next;
    apply();
    syncToggles();
    document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang: next } }));
  }

  document.addEventListener('DOMContentLoaded', function () {
    each(document.querySelectorAll('[data-lang-toggle]'), function (group) {
      group.addEventListener('click', function (event) {
        var button = event.target.closest('button[data-lang]');
        if (button) setLang(button.getAttribute('data-lang'));
      });
    });
    apply();
    syncToggles();
    root.classList.remove('i18n-pending');
  });

  window.I18n = {
    t: t,
    apply: apply,
    serverMessage: serverMessage,
    setLang: setLang,
    getLang: function () { return lang; }
  };
})();
