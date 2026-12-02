# Gorlas

A VR tag game in the style of Gorilla Tag, built with WebXR and three.js. It runs in the Meta Quest browser.

## Current state
- Laboratory lobby with three stations:
  - **Computer** (left wall): placeholder screen for room codes and settings
  - **Message of the Day board** (back wall): static text for now
  - **Map voting** (right wall): 3 of the 5 maps (Forest, Caves, Monk.co, Canyon, Beach) are offered each round; point and pull the trigger to vote
- Placeholder movement: hold grip and pull your hand to push yourself around

## Run it
1. Push this folder to your GitHub repo.
2. In the repo, go to Settings > Pages and publish from the main branch.
3. Open the Pages link in the Quest browser and press **Enter VR**.

WebXR needs HTTPS, which GitHub Pages provides.

## Next steps
- Real arm-swing locomotion and collisions
- Online lobbies and tagging (WebSocket server)
- Message of the Day loaded from a file or server
- Real maps
