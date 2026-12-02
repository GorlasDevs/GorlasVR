# Gorlas

A VR tag game in the style of Gorilla Tag, built with WebXR and three.js. It runs in the Meta Quest browser.

## Current state
- Laboratory lobby with three stations:
  - **Computer** (left wall): placeholder screen for room codes and settings
  - **Message of the Day board** (back wall): edit `motd.txt` (first line is the date, the rest is the message)
  - **Map voting** (right wall): 3 of the 5 maps (Forest, Caves, Monk.co, Canyon, Beach) are offered each round; point and pull the trigger to vote
- Movement (Gorilla Tag style): touch the floor, walls or props with your hands and push off to move. Letting go keeps your momentum and gravity pulls you down. Right stick snap-turns; left-stick walking is on for testing (`STICK_WALK` in `main.js`). On a computer: WASD + drag to look, click to vote

## Run it
1. Push this folder to your GitHub repo.
2. In the repo, go to Settings > Pages and publish from the main branch.
3. Open the Pages link in the Quest browser and press **Enter VR**.

WebXR needs HTTPS, which GitHub Pages provides.

## Next steps
- Tune locomotion feel (`ARM_SCALE`, `GRAVITY`, `MAX_SPEED` in `main.js`)
- Online lobbies and tagging (WebSocket server)
- Message of the Day loaded from a file or server
- Real maps
