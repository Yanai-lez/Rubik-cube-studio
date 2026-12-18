# Cube Studio

A 3D Rubik's cube simulator and solver for 2×2, 3×3 and 4×4 cubes. It runs in the browser with nothing to install.

**Try it online: https://rauf007-fusion.github.io/cube-studio/**

![Cube Studio playing a 3×3](docs/play.jpg)

## Run it

Use it online at https://rauf007-fusion.github.io/cube-studio/, the camera included.

Or download it and open `dist/index.html` in Chrome, Edge or Firefox. Keep `dist/three.min.js` next to it.
It works offline; without an internet connection it uses your system fonts.

## What it does

- **Play**
  - Turn layers by dragging them, with the turn pad, or from the keyboard.
  - Scramble, undo and redo, and a timer.
  - Type in a move sequence and run it.
- **Solve**: step-by-step solutions from any position. Play them through, step one turn at a time, or follow along by hand on your own cube.
  - Arrows on the 3D cube show which layer to turn next and which way. A small "2" marks a half turn. Switch them off under the player.
  - 3×3: fewest moves (Kociemba two-phase), CFOP, or the beginner method with two-look OLL and PLL.
  - 2×2: the shortest possible solution (at most 11 turns), or layer by layer.
  - 4×4: reduction (centres, edge pairing, then OLL and PLL parity), finished with any of the 3×3 methods.
- **Set up**
  - Paint in the colours of a real cube.
  - The app checks the position is possible and explains what is wrong if it isn't.
  - You can also type a scramble or load a pattern.
- **Camera** (the switch at the top)
  - Scan your own cube: hold each side up to the webcam as the card says. A side is taken when you hold it still. The colours land in Set up, where you can fix any the camera got wrong.
  - Press **Solve this position**, then turn your real cube. The screen follows your turns and the arrows move on to the next step, on the 3D cube and on the camera picture.
  - Turns of the back face can't be seen from the front. The card tells you when to press → (Step forward) yourself.
  - If you make a wrong turn, the screen follows it and says so. Undo it on your cube and you are back on the route.
  - The camera works on the online version and when you open the page from your own computer in Chrome or Edge. Inside Claude's artifact viewer the browser blocks it.
- **Learn**
  - All 41 F2L, 57 OLL and 21 PLL cases, plus the beginner and two-look sequences and 12 patterns.
  - Each case has a diagram and an animated demo.
  - A timed drill deals random cases to practise on.

| 4×4 solve | 2×2 layer by layer |
| --- | --- |
| ![4×4 solve](docs/4x4-solve.jpg) | ![2×2 solve](docs/2x2-solve.jpg) |

| Set up | Learn |
| --- | --- |
| ![Set up](docs/setup.jpg) | ![Learn](docs/learn.jpg) |

| Camera: scanning a side | Camera: following your turns |
| --- | --- |
| ![Scanning a side with the camera](docs/camera-scan.jpg) | ![Following turns with arrows](docs/camera-follow.jpg) |

The camera screenshots use a simulated webcam picture from the browser tests.

| Dark mode | Phone |
| --- | --- |
| ![Dark mode](docs/dark.jpg) | <img src="docs/phone.jpg" alt="Phone" width="240"> |

## Code

Plain JavaScript modules in `src/`, bundled with esbuild into one page. three.js draws the cube.

| File | What it holds |
| --- | --- |
| `src/cube.js` | The 3×3 model: stickers, moves, notation, validation |
| `src/nxn.js` | The same model for any size, used for 2×2 and 4×4 |
| `src/twophase.js` | Kociemba two-phase solver |
| `src/cfop.js` | CFOP and beginner solvers |
| `src/solve2.js` | 2×2 solvers |
| `src/solve4.js` | 4×4 reduction: centres, edges, parity |
| `src/algs*.js` | The algorithm library for the Learn tab |
| `src/view3d.js` | The 3D cube, drag-to-turn, animation and turn arrows |
| `src/arrows.js` | Where the arrows go for each move, shared by the 3D cube and the camera picture |
| `src/camera.js` | Webcam access and sampling the sticker colours |
| `src/vision.js` | Colour reading (balanced so each colour is used the right number of times), scan steps, and working out which turn you made |
| `src/app.js` | The interface |
| `src/worker.js` | Runs the solvers off the main thread |

```bash
npm install
npm run build      # writes dist/index.html and dist/three.min.js
npm test           # model, solver, colour-reading and arrow tests
node test/e2e.mjs  # browser tests with Playwright (the camera section uses a fake webcam, test/fakecam.js)
```
