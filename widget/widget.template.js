/* playgate widget — injected via /widget.js
 * Attaches a popup to any element with `data-playgate-app="<appId>"`.
 *
 * Replaced at serve time:
 *   __PLAYGATE_CONFIG__  ->  JSON of { serviceUrl, apps, turnstileSiteKey }
 */
(function () {
  if (window.__playgate_loaded__) return;
  window.__playgate_loaded__ = true;

  var CONFIG = __PLAYGATE_CONFIG__;
  var TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

  var STYLE_ID = 'playgate-style';
  var STYLES =
    '.playgate-overlay{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;z-index:2147483646;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}' +
    '.playgate-modal{background:#fff;color:#0f172a;border-radius:14px;max-width:420px;width:100%;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.25)}' +
    '.playgate-title{font-size:18px;font-weight:600;margin:0 0 6px}' +
    '.playgate-subtitle{font-size:13px;color:#475569;margin:0 0 16px;line-height:1.5}' +
    '.playgate-input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;outline:none}' +
    '.playgate-input:focus{border-color:#0ea5e9;box-shadow:0 0 0 3px rgba(14,165,233,.15)}' +
    '.playgate-row{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}' +
    '.playgate-btn{padding:8px 14px;border-radius:8px;border:none;font-size:14px;font-weight:500;cursor:pointer;transition:opacity .15s}' +
    '.playgate-btn[disabled]{opacity:.5;cursor:not-allowed}' +
    '.playgate-btn-primary{background:#0ea5e9;color:#fff}' +
    '.playgate-btn-secondary{background:transparent;color:#475569}' +
    '.playgate-msg{font-size:13px;margin-top:10px;padding:10px;border-radius:8px;line-height:1.5}' +
    '.playgate-msg-ok{background:#ecfdf5;color:#065f46}' +
    '.playgate-msg-err{background:#fef2f2;color:#991b1b}' +
    '.playgate-link{display:inline-block;margin-top:8px;color:#0ea5e9;font-weight:500;word-break:break-all}' +
    '.playgate-turnstile{margin-top:12px}' +
    '@media (prefers-color-scheme: dark){.playgate-modal{background:#0f172a;color:#e2e8f0}.playgate-subtitle{color:#94a3b8}.playgate-input{background:#1e293b;border-color:#334155;color:#e2e8f0}.playgate-msg-ok{background:#064e3b;color:#a7f3d0}.playgate-msg-err{background:#7f1d1d;color:#fecaca}.playgate-btn-secondary{color:#cbd5e1}}';

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLES;
    document.head.appendChild(style);
  }

  function loadTurnstile(cb) {
    if (!CONFIG.turnstileSiteKey) {
      cb();
      return;
    }
    if (window.turnstile) {
      cb();
      return;
    }
    var existing = document.querySelector('script[data-playgate-turnstile]');
    if (existing) {
      existing.addEventListener('load', cb);
      return;
    }
    var s = document.createElement('script');
    s.src = TURNSTILE_SRC;
    s.async = true;
    s.defer = true;
    s.setAttribute('data-playgate-turnstile', '1');
    s.addEventListener('load', cb);
    document.head.appendChild(s);
  }

  var TEXT = (function () {
    var lang = (document.documentElement.lang || navigator.language || 'en').toLowerCase();
    var zh = lang.indexOf('zh') === 0;
    return zh
      ? {
          title: '申请内测',
          subtitle: '请输入你 Google Play 使用的 Gmail 邮箱，我们会自动把你加入测试组。',
          email: '邮箱',
          submit: '提交',
          cancel: '取消',
          submitting: '提交中…',
          success: '已加入测试组！点击下方链接前往 Google Play 安装：',
          error_invalid_email: '邮箱格式不正确',
          error_turnstile_failed: '人机验证失败，请刷新重试',
          error_rate_limited: '24 小时内每个邮箱只能申请一次',
          error_origin_not_allowed: '当前来源未授权',
          error_unknown_app: '未知的应用',
          error_upstream_failed: '加入测试组失败，请稍后再试或联系站长',
          error_network: '网络错误，请稍后重试',
        }
      : {
          title: 'Apply for beta access',
          subtitle:
            'Enter the Gmail address you use on Google Play. We will add you to the tester list automatically.',
          email: 'Email',
          submit: 'Submit',
          cancel: 'Cancel',
          submitting: 'Submitting…',
          success: 'You are now in the tester list. Open the link below in Google Play:',
          error_invalid_email: 'Invalid email address.',
          error_turnstile_failed: 'Captcha failed, please retry.',
          error_rate_limited: 'Each email can apply once per 24 hours.',
          error_origin_not_allowed: 'This origin is not authorized.',
          error_unknown_app: 'Unknown app.',
          error_upstream_failed: 'Could not add you to the tester list. Please try again later.',
          error_network: 'Network error, please try again.',
        };
  })();

  function buildModal(appId) {
    var overlay = document.createElement('div');
    overlay.className = 'playgate-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    var modal = document.createElement('div');
    modal.className = 'playgate-modal';
    overlay.appendChild(modal);

    var title = document.createElement('h3');
    title.className = 'playgate-title';
    title.textContent = TEXT.title;
    modal.appendChild(title);

    var subtitle = document.createElement('p');
    subtitle.className = 'playgate-subtitle';
    subtitle.textContent = TEXT.subtitle;
    modal.appendChild(subtitle);

    var input = document.createElement('input');
    input.className = 'playgate-input';
    input.type = 'email';
    input.required = true;
    input.placeholder = TEXT.email;
    input.autocomplete = 'email';
    modal.appendChild(input);

    var turnstileContainer = null;
    if (CONFIG.turnstileSiteKey) {
      turnstileContainer = document.createElement('div');
      turnstileContainer.className = 'playgate-turnstile';
      modal.appendChild(turnstileContainer);
    }

    var msg = document.createElement('div');
    msg.style.display = 'none';
    modal.appendChild(msg);

    var row = document.createElement('div');
    row.className = 'playgate-row';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'playgate-btn playgate-btn-secondary';
    cancelBtn.textContent = TEXT.cancel;
    var submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'playgate-btn playgate-btn-primary';
    submitBtn.textContent = TEXT.submit;
    row.appendChild(cancelBtn);
    row.appendChild(submitBtn);
    modal.appendChild(row);

    var turnstileWidgetId = null;
    var turnstileToken = null;

    function close() {
      if (turnstileWidgetId !== null && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetId);
        } catch (e) {}
      }
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onKey);
    }

    function onKey(e) {
      if (e.key === 'Escape') close();
    }

    cancelBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', onKey);

    function showMessage(text, ok) {
      msg.style.display = 'block';
      msg.className = 'playgate-msg ' + (ok ? 'playgate-msg-ok' : 'playgate-msg-err');
      msg.textContent = text;
    }

    function showSuccess(optInUrl, message) {
      msg.style.display = 'block';
      msg.className = 'playgate-msg playgate-msg-ok';
      msg.textContent = '';
      var p = document.createElement('div');
      p.textContent = message || TEXT.success;
      msg.appendChild(p);
      var a = document.createElement('a');
      a.className = 'playgate-link';
      a.href = optInUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = optInUrl;
      msg.appendChild(a);
      input.disabled = true;
      submitBtn.style.display = 'none';
      cancelBtn.textContent = 'OK';
    }

    async function submit() {
      var email = input.value.trim();
      if (!email) {
        showMessage(TEXT.error_invalid_email, false);
        return;
      }
      if (CONFIG.turnstileSiteKey && !turnstileToken) {
        showMessage(TEXT.error_turnstile_failed, false);
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = TEXT.submitting;
      msg.style.display = 'none';
      try {
        var res = await fetch(CONFIG.serviceUrl + '/apps/' + encodeURIComponent(appId) + '/apply', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: email, turnstileToken: turnstileToken }),
        });
        var data = await res.json();
        if (data && data.ok) {
          showSuccess(data.optInUrl, data.message);
        } else {
          var key = 'error_' + (data && data.error ? data.error : 'unknown');
          showMessage(TEXT[key] || TEXT.error_upstream_failed, false);
        }
      } catch (e) {
        showMessage(TEXT.error_network, false);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = TEXT.submit;
      }
    }

    submitBtn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit();
    });

    document.body.appendChild(overlay);
    setTimeout(function () {
      input.focus();
    }, 50);

    if (turnstileContainer) {
      loadTurnstile(function () {
        if (!window.turnstile) return;
        turnstileWidgetId = window.turnstile.render(turnstileContainer, {
          sitekey: CONFIG.turnstileSiteKey,
          callback: function (token) {
            turnstileToken = token;
          },
          'expired-callback': function () {
            turnstileToken = null;
          },
          'error-callback': function () {
            turnstileToken = null;
          },
        });
      });
    }
  }

  function open(appId) {
    if (!CONFIG.apps[appId]) {
      console.error('[playgate] unknown app:', appId);
      return;
    }
    injectStyle();
    buildModal(appId);
  }

  function bind() {
    var nodes = document.querySelectorAll('[data-playgate-app]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.__playgate_bound__) continue;
      el.__playgate_bound__ = true;
      var appId = el.getAttribute('data-playgate-app');
      el.addEventListener('click', function (capturedAppId) {
        return function (e) {
          e.preventDefault();
          open(capturedAppId);
        };
      }(appId));
    }
  }

  window.playgate = { open: open, bind: bind };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
