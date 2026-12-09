# Wordleverse

- **Wordoodle** turns a pattern you paint into guesses for a Wordle answer you pick.
- **Play Wordle** is classic Wordle with unlimited rounds.
- **Wordle Solver** finds answers that fit the guesses and tile colors you enter.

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

## Rebuild the solver

The repo includes `public/solver.wasm`. If you edit the C++ files in `cpp/`, activate Emscripten and run `npm run build:solver`. [Emscripten setup](https://emscripten.org/docs/getting_started/downloads.html)

## Run the tests

`npm test` checks the game, word list, and solver through the bundled WebAssembly. Run `npm run test:cpp` to check scoring and matching directly with a C++20 compiler such as g++ or clang++.

## Word list

Play Wordle picks answers and checks guesses against the same 8,635 words in `public/words.json`.

Every word appears in both the public-domain ENABLE1 list by Alan Beale and M. Leo Cooper and a community snapshot of Wordle guesses. [ENABLE1](https://github.com/dolph/dictionary/blob/233d25a56b9ac8bef906916ccf091a976995cce0/enable1.txt) · [Wordle guess snapshot](https://github.com/tabatkins/wordle-list/tree/255b9469c4dad99a3b95cc4ddbe139b3d3747868)
