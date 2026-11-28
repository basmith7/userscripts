// ==UserScript==
// @name         X: Save video
// @namespace    https://github.com/basmith7/userscripts
// @version      1.0.0
// @description  Adds a Save button to x.com posts with video or GIFs. Downloads the best-quality MP4 via the FxTwitter API.
// @match        https://x.com/*
// @match        https://mobile.x.com/*
// @match        https://twitter.com/*
// @match        https://mobile.twitter.com/*
// @grant        GM_xmlhttpRequest
// @connect      api.fxtwitter.com
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/basmith7/userscripts/main/x-save-video.user.js
// @updateURL    https://raw.githubusercontent.com/basmith7/userscripts/main/x-save-video.user.js
// ==/UserScript==

(function () {
  'use strict';

  const BTN_CLASS = 'xsv-save';
  const VIDEO_SELECTOR = '[data-testid="videoPlayer"], [data-testid="videoComponent"], video';

  // ---- pure helpers (exported for tests) ----

  function parseStatusId(href) {
    const m = /\/status(?:es)?\/(\d+)/.exec(href || '');
    return m ? m[1] : null;
  }

  // The post's own videos; for a quote post with no video of its own, the quoted post's.
  function pickVideos(tweet) {
    const own = (tweet && tweet.media && tweet.media.videos) || [];
    if (own.length) return { author: tweet.author.screen_name, id: tweet.id, videos: own };
    const q = tweet && tweet.quote;
    const quoted = (q && q.media && q.media.videos) || [];
    if (quoted.length) return { author: q.author.screen_name, id: q.id, videos: quoted };
    return null;
  }

  // FxTwitter answers an unknown or deleted post with a 200 HTML page, not JSON.
  function parseApiBody(text) {
    let body;
    try { body = JSON.parse(text); } catch { throw new Error('Post not found'); }
    if (body.code !== 200 || !body.tweet) throw new Error(body.message || 'Post not found');
    return body.tweet;
  }

  function fileName(author, id, index, count) {
    return `${author}-${id}${count > 1 ? `-${index + 1}` : ''}.mp4`;
  }

  // ---- network ----

  function fetchTweet(id) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url: `https://api.fxtwitter.com/status/${id}`,
        onload: (r) => {
          try { resolve(parseApiBody(r.responseText)); } catch (err) { reject(err); }
        },
        onerror: () => reject(new Error('network error')),
      });
    });
  }

  // video.twimg.com sends Access-Control-Allow-Origin: *, so a plain fetch works and the
  // blob URL is same-origin, which lets the download attribute name the file.
  async function saveFile(url, name) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`video HTTP ${res.status}`);
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  // ---- DOM ----

  function statusIdFor(article) {
    const timeLink = article.querySelector('a[href*="/status/"] time');
    return parseStatusId(timeLink ? timeLink.closest('a').getAttribute('href') : location.pathname);
  }

  const ICON = {
    idle: '<path d="M12 3v11.6l4.3-4.3 1.4 1.4L12 18.4l-5.7-5.7 1.4-1.4 4.3 4.3V3h2zM5 19h14v2H5z"/>',
    busy: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="12 38"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/></circle>',
    done: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
    fail: '<path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z"/>',
  };

  function setState(btn, state, title) {
    btn.dataset.state = state;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.querySelector('svg').innerHTML = ICON[state];
  }

  async function onClick(e, btn, article) {
    e.preventDefault();
    e.stopPropagation(); // keep X from opening the post
    if (btn.dataset.state === 'busy') return;
    const id = statusIdFor(article);
    if (!id) return setState(btn, 'fail', 'No post link found');
    setState(btn, 'busy', 'Saving…');
    try {
      const picked = pickVideos(await fetchTweet(id));
      if (!picked) throw new Error('No video in this post');
      for (const [i, v] of picked.videos.entries()) {
        await saveFile(v.url, fileName(picked.author, picked.id, i, picked.videos.length));
      }
      setState(btn, 'done', 'Saved');
    } catch (err) {
      console.warn('[x-save-video]', err);
      setState(btn, 'fail', `Save failed: ${err.message}. Tap to retry.`);
    }
  }

  function decorate(article) {
    if (!article.querySelector(VIDEO_SELECTOR)) return;
    const bar = [...article.querySelectorAll('[role="group"]')].pop(); // last group = the post's action bar
    if (!bar || bar.querySelector(`.${BTN_CLASS}`)) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"></svg>';
    setState(btn, 'idle', 'Save video');
    btn.addEventListener('click', (e) => onClick(e, btn, article));
    bar.appendChild(btn);
  }

  function scan(root) {
    root.querySelectorAll('article[data-testid="tweet"]').forEach(decorate);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseStatusId, pickVideos, parseApiBody, fileName };
    return;
  }

  const style = document.createElement('style');
  style.textContent = `
    .${BTN_CLASS} { background: none; border: 0; padding: 8px; margin: 0; cursor: pointer;
      color: rgb(113, 118, 123); display: inline-flex; align-items: center; border-radius: 9999px; }
    .${BTN_CLASS}:hover { color: rgb(29, 155, 240); background: rgba(29, 155, 240, 0.1); }
    .${BTN_CLASS}[data-state="done"] { color: rgb(0, 186, 124); }
    .${BTN_CLASS}[data-state="fail"] { color: rgb(244, 33, 46); }`;
  document.head.appendChild(style);

  scan(document);
  // X is a single-page app that renders posts lazily and re-renders them; rescan on change.
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(document); });
  }).observe(document.body, { childList: true, subtree: true });
})();
