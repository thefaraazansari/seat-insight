<div align="center">

<img src="public/favicon.svg" alt="" width="110">

# SeatInsight

**See your seat's view before you buy the ticket.**

[![Deploy](https://github.com/thefaraazansari/seat-insight/actions/workflows/deploy.yml/badge.svg)](https://github.com/thefaraazansari/seat-insight/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-000000?logo=threedotjs&logoColor=white)](https://threejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vitejs.dev)

### [🏟️ Live Demo](https://thefaraazansari.github.io/seat-insight/)

</div>

Buying a ticket usually means guessing from a flat seating chart, and you only learn about a blocked view or a long throw to the pitch once you are in your seat. SeatInsight is an interactive 3D seat-view previewer for cricket and football stadiums that removes the guesswork. Nothing to install and no account needed.

## Features

- 🏟️ **Stadiums in 3D**: Wankhede Stadium and the Allianz Arena, with their surroundings
- 💺 **Seat views**: Pick a stand, block and seat, then look around from exactly there, with its elevation, distance from the pitch and viewing angle
- 🏏 **Watch a six**: See a ball hit from the pitch all the way to your seat
- ⚽ **Watch a goal**: At the Allianz Arena, follow a shot into the net from your seat
- 🎥 **Drone View**: A drone flight over the city and the stadium
- 🔊 **Sound**: Crowd, applause, traffic and sea, depending on where you are, with a mute button
- 🌗 **Afternoon, evening and night** lighting
- 🌳 **Living surroundings**: Soft shadows, flowing water, swaying fractal trees, drifting clouds, a match being played, a waving crowd, birds by day and fireworks at night
- 🎟️ **Booking links** to ticket sites once you find a seat
- 🔗 **Shareable links** that remember the stadium, time of day and seat
- 📱 **Responsive glass UI** for desktop, tablet and phone, with a draggable panel on phones

<table>
  <tr>
    <td align="center">
      <img src="docs/previews/stadium.jpg" alt="Wankhede Stadium overview in the evening with the stadium card collapsed" width="420"><br>
      🏏 Wankhede Stadium · Evening
    </td>
    <td width="40"></td>
    <td align="center">
      <img src="docs/previews/seat-view.jpg" alt="View of the pitch from a Wankhede seat in the evening, with booking links" width="420"><br>
      💺 Wankhede seat view · Evening
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/previews/allianz-night.jpg" alt="Allianz Arena overview at night with the stadium card collapsed" width="420"><br>
      ⚽ Allianz Arena · Night
    </td>
    <td width="40"></td>
    <td align="center">
      <img src="docs/previews/allianz-seat-night.jpg" alt="View of the pitch from an Allianz Arena seat at night, with booking links" width="420"><br>
      💺 Allianz Arena seat view · Night
    </td>
  </tr>
</table>

## Tech Stack

![Stack](https://skillicons.dev/icons?i=react,ts,vite,threejs,tailwind,blender) <a href="https://freesound.org"><img src="https://freesound.org/static/bw-frontend/public/favicons/apple-touch-icon.209c3d3b1a59.png" alt="Freesound" width="48"></a>

| Role    | Tech                                             |
| ------- | ------------------------------------------------ |
| UI      | React 19, Tailwind CSS 4                         |
| 3D      | Three.js, React Three Fiber, drei                |
| Models  | Blender                                          |
| Sound   | Web Audio with CC0 recordings from Freesound     |
| Tooling | TypeScript, Vite, Biome (linting and formatting) |

## Quick Start

1. Clone the repo and enter it:

```sh
git clone https://github.com/thefaraazansari/seat-insight.git
cd seat-insight
```

2. Install dependencies:

```sh
npm install
```

3. Start the dev server:

```sh
npm run dev
```

4. Open the local URL Vite prints, usually http://localhost:5173.

| Command           | What it does                        |
| ----------------- | ----------------------------------- |
| `npm run dev`     | Start the dev server                |
| `npm run build`   | Type-check and build into `dist/`   |
| `npm run preview` | Serve the production build          |
| `npm run lint`    | Lint and check formatting (Biome)   |
| `npm run format`  | Auto-fix lint issues and formatting |

The 3D models in `public/models/` are generated. To rebuild them, install Blender and run:

```sh
blender -b -P scripts/blender/models.py
```

## Deployment & Releases

Every push to `main` runs the workflow in `.github/workflows/deploy.yml`. It has three jobs that run in order, and each one starts only if the previous one succeeds:

1. **Build.** Checks out the code, installs dependencies with `npm ci` on Node 22, runs the lint and self-checks and `npm run build`, and uploads `dist/` as the Pages artifact.
2. **Deploy.** Publishes that artifact to GitHub Pages, which updates the live site.
3. **Release.** Creates a GitHub release with auto-generated notes. It is named `SeatInsight vX.Y.Z` and tagged `vX.Y.Z`. The workflow finds the latest `v1.*.*` tag and raises the patch number by one. The first release is `v1.0.0`.

A push that arrives while a run is in progress waits for it to finish instead of cancelling it. If several pushes arrive during one run, only the newest one waits and the older ones are skipped, so they get no release of their own. A failed build or deploy means no release is created.

One-time setup: in the repo go to Settings → Pages → Source and choose **GitHub Actions**.

## License

[MIT](LICENSE) © 2026 Faraaz Ansari

---

<div align="center">⭐ Star the repo if SeatInsight helped you pick a seat · Made with ❤️ by Faraaz Ansari</div>
