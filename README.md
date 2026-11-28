# userscripts

Browser userscripts for Brian's phone (Firefox for Android + Violentmonkey).

## x-save-video

Adds a download button to the action bar of x.com posts that have a video or GIF. Tap it to
save the best-quality MP4 as `<author>-<post id>.mp4`. For a quote post with no video of its
own, it saves the quoted post's video.

It asks FxTwitter's public API (`api.fxtwitter.com`) for the video's address rather than
reading X's player, because X streams video in pieces and never shows the plain MP4 link. So
it works only on public posts, and only while FxTwitter is up.

Tests: `node --test test/*.test.cjs` (logic, live API) and
`PLAYWRIGHT=<path to playwright> node test/dom.e2e.cjs` (the button on a mock x.com page in
Chromium; logged-out x.com won't render posts to an automated browser).
