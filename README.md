# Wordleverse

- **Wordoodle** turns a pattern you paint into guesses for a Wordle answer you pick.
- **Play Wordle** is classic Wordle with unlimited rounds.
- **Wordle Solver** finds answers that fit the guesses and tile colors you enter, then suggests what to try next.

## Tech stack

- React, TypeScript, and CSS
- Vite
- C++20 compiled to WebAssembly with Emscripten

## Run locally

Use Node.js 24. If you use nvm, run `nvm use` in this folder first.

```sh
npm ci
npm run dev
```

Open the URL that Vite prints in your terminal.

Use `npm run build` to build the site into `dist/` and `npm run preview` to try that build locally. On Vercel, use the Vite preset.

## Deploy

GitHub Actions runs lint and tests on pushes and pull requests. It rebuilds the WebAssembly with Emscripten 7.0.4, checks it against the copy in the repo, and runs browser smoke tests on the production build. Pushes also get a downloadable `wordleverse-site` artifact.

For GitHub Pages, pick **GitHub Actions** as the publishing source in the repo’s Pages settings. Run the **Wordleverse** workflow on `main` with **Publish this build to GitHub Pages** checked. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Rebuild the solver

The repo includes `src/shared/solver.wasm`. If you edit the C++ files in `cpp/`, activate Emscripten 7.0.4 and run `npm run build:solver`. Vite includes the rebuilt module as a hashed asset. [Emscripten setup](https://emscripten.org/docs/getting_started/downloads.html) · [Vite asset handling](https://vite.dev/guide/assets.html)

## Run the tests

`npm test` checks the browser-side logic and the WebAssembly interface. Run `npm run test:cpp` to test the game rules directly with a C++20 compiler such as g++ or clang++.

To try the main flows in a browser, install Chromium once, then build and run the smoke tests. [Playwright browser setup](https://playwright.dev/docs/browsers)

```sh
npx playwright install --only-shell chromium
npm run build
npm run test:browser
```

## Word list

Play Wordle picks answers and checks guesses against the same 8,635 words in `src/shared/words.json`. Vite gives the dictionary a new asset URL when the list changes so browsers can reuse the cached file between builds.

Every word appears in both the public-domain ENABLE1 list by Alan Beale and M. Leo Cooper and a community snapshot of Wordle guesses. [ENABLE1](https://github.com/dolph/dictionary/blob/233d25a56b9ac8bef906916ccf091a976995cce0/enable1.txt) · [Wordle guess snapshot](https://github.com/tabatkins/wordle-list/tree/255b9469c4dad99a3b95cc4ddbe139b3d3747868)
