// Pure helpers against the live FxTwitter API. Run: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const { parseStatusId, pickVideos, parseApiBody, fileName } = require('../x-save-video.user.js');

const raw = async (id) => (await fetch(`https://api.fxtwitter.com/status/${id}`, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const api = async (id) => ({ tweet: parseApiBody(await raw(id)) });

test('status ids come from post links, photo links and the bare path', () => {
  assert.equal(parseStatusId('/FoxNews/status/2045193742517141762'), '2045193742517141762');
  assert.equal(parseStatusId('/FoxNews/status/2045193742517141762/photo/1'), '2045193742517141762');
  assert.equal(parseStatusId('https://twitter.com/jack/statuses/20'), '20');
  assert.equal(parseStatusId('/home'), null);
  assert.equal(parseStatusId(undefined), null);
});

test('a video post yields its MP4 under the author and id', async () => {
  const picked = pickVideos((await api('2045193742517141762')).tweet);
  assert.equal(picked.author, 'FoxNews');
  assert.equal(picked.videos.length, 1);
  assert.match(picked.videos[0].url, /^https:\/\/video\.twimg\.com\/.+\.mp4/);
  assert.equal(fileName(picked.author, picked.id, 0, 1), 'FoxNews-2045193742517141762.mp4');
});

test('a text-only post yields nothing', async () => {
  assert.equal(pickVideos((await api('20')).tweet), null);
});

test('an unknown post (FxTwitter serves HTML) is a clean error, not a crash', async () => {
  const text = await raw('1');
  assert.throws(() => parseApiBody(text), /Post not found/);
});

test('a quote post without its own video falls back to the quoted video (fixture shape)', () => {
  const tweet = { id: '9', author: { screen_name: 'quoter' }, media: null,
    quote: { id: '8', author: { screen_name: 'orig' }, media: { videos: [{ url: 'https://video.twimg.com/a.mp4' }, { url: 'https://video.twimg.com/b.mp4' }] } } };
  const picked = pickVideos(tweet);
  assert.equal(picked.author, 'orig');
  assert.deepEqual(picked.videos.map((v, i) => fileName(picked.author, picked.id, i, 2)), ['orig-8-1.mp4', 'orig-8-2.mp4']);
});
