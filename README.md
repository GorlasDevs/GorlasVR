# Gorlas

A VR tag game in the style of Gorilla Tag, built with WebXR and three.js. It runs in the Meta Quest browser.

## Current state
- Laboratory lobby with three stations:
  - **Computer** (left wall): screen with four buttons. COLOR changes your hand color, TURN cycles snap / smooth / off for the right stick, ACCOUNT lets you pick a name (3-12 letters/numbers) with an on-screen keyboard; it is locked after you confirm. ROOM joins a public room (1-9) or a private room with a 4-digit code
  - **Mirror** (left wall, just left of the computer): a working mirror that shows your gorilla body in the color you picked
  - **Release info board** (back wall, left of the message of the day): shows the release date and the latest update date. Edit `info.txt` to change them
  - **Message of the Day board** (back wall): edit `motd.txt` (first line is the date, the rest is the message)
  - **Map voting** (right wall): 3 of the 6 maps (Forest, Caves, Monk.co, Canyon, Beach, Backrooms) are offered each round; point and pull the trigger to vote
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

## Online play
The game server lives in `server/` (setup steps in `server/README.md`). After it is deployed, put its `wss://` address in `config.js`.

## Maps and the infection game
- **Starting a game:** vote on the map wall. When more than half of the players in your room vote for the same map, a 5 second countdown starts and everyone is sent there. Without a majority, the normal 30 second countdown picks the most-voted map (needs 2 players).
- **Voting alone, outside a room:** sends you to that map to practice. Hold both grips (Escape on a computer) to go back to the lobby.
- **Forest** (`forest.js`): stone walls, pine trees made of cones that you can climb, and a pond you can swim in.
- **Caves** (`caves.js`): a dark cavern lit by glowing crystals, with pillars, stalagmites and stalactites you can grab, rock ledges to climb, and an underground pool.
- **Canyon** (`canyon.js`): a red-rock desert canyon with tall layered cliff walls, flat-topped mesas and mushroom-shaped hoodoos you can climb, a natural stone arch, rock ledges up the cliffs, cacti, and a small oasis you can swim in.
- **Start countdown:** every game begins with a 5 second black screen. A big number counts down how long until you can see (it also says whether you are infected or healthy). During it nobody can move, turn or tag (even walking around your real room does not move you), and the server ignores tags. The 5 minute game clock starts when the screen clears. The length is `countdownMs` in `server/lobby.js` for online games and `COUNTDOWN_SECONDS` in `main.js` for practice games.
- **Backrooms** (`backrooms.js`, `maze.js`): endless-feeling yellow hallways and rooms. Dull wallpaper with stains, worn damp mustard carpet, a low acoustic-tile ceiling with rows of harsh fluorescent lights (a few buzz and flicker, and some areas are dim), no windows or furniture, long hallways, open rooms, bare columns and awkward corners. Small blocky textures and film grain make it look like an old security camera. The layout is planned from a fixed seed, so every player gets the same maze. Maps can ask for film grain with `grain: true` in their world.
- **Infection:** one player starts infected (red). Tag healthy players with your hands. The game ends when everyone is infected or after 5 minutes, then everyone returns to the lobby. Maps that are not built yet (Monk.co, Beach) play the Forest for now.
- To test a game alone in a room, set `MIN_PLAYERS=1` on the server, or just vote: a majority of one starts it (a solo game is practice: nobody is infected).

## Player model
Every player is a low-poly gorilla (head with brow and muzzle, chest, short legs, long arms that stretch to your hands). Other players wear their own color with a name tag, and turn red when infected. The model code is in `main.js` under "Player model".

## Shop, Shiny Pebbles, bundles, ATM and gamemodes
The lobby's back wall now has a doorway. The layout follows the design drawing (lobby at the bottom, a corridor up to a hub, then two angled arms):
- **Corridor:** the **ATM** is on the right wall. Check your balance, claim your daily **10 Shiny Pebbles** (once every 24 hours), and see when the next reward is ready.
- **Hub:** the **Bundle stand** is in the middle (5 bundles, each with several cosmetics at a lower price than buying them separately). Signs point to the two arms.
- **Left arm: the Shop.** 20 cosmetics on stands, each with its price and a BUY / EQUIP / UNEQUIP button, your Shiny Pebbles balance on the far wall, and a gorilla in the middle that wears what you have equipped.
- **Right arm: Gamemodes.** An empty room that only says "coming soon :)".
- Point at a button and pull the trigger (click on a computer). You cannot buy what you cannot afford. One item per slot can be worn at a time (a second hat replaces the first).
- Your outfit shows on your gorilla in the mirror and to other players in your room.

**Saving:** with the server set up, your Shiny Pebbles, cosmetics, equipped items and daily claim are saved on the server (tied to your browser's private ID, like your name). Without a server they are saved in the browser.

**Changing prices or items:** edit the same thing in two places: `catalog.js` (the game) and `server/catalog.json` (the server checks every purchase). `node test.js` in the server folder checks that they match. New cosmetics also need a model in `cosmetics.js`. `economy.js` (game) is a copy of `server/economy.js`; keep them the same.

## Voice chat (mics)
Players in the same room can talk to each other. Voices come from where the gorilla is: louder when close, quieter when far. Voices go straight between players; the server only helps them connect, and nothing is recorded.
- **Turn it on:** click the **Microphone** button at the top right of the page (do this before putting the headset on, because the browser asks permission there), or press **MIC** on the lobby computer. It cycles **OFF**, **OPEN MIC**, and **PUSH TO TALK**. The mic starts OFF.
- **On a Quest:** click either thumbstick to mute or unmute. In push-to-talk, hold **A** or **X** to talk. A small mic icon in the corner of your view is green when you are talking, red when muted, gray when ready.
- **On a computer:** press **M** to mute, hold **V** to talk in push-to-talk.
- Others see a green mic icon over a gorilla's name tag while that player is talking.
- Choosing OFF fully releases the microphone, so the browser's mic light goes off.
- **Limits:** a few networks (strict school or office networks) block direct connections; those players will not hear each other unless a relay (TURN) server is added. There are no player reports, per-player mute or voice moderation yet, so think about that before opening the game to the public.

## Color codes
Your color (picked with COLOR on the lobby computer) has a color code, like `#1E88E5`. The computer shows your own. Other players in your room see your gorilla in your color, with your color code written under your name on your name tag. The server passes the code along (`color` messages in `server/lobby.js`).

## Sound effects
The sound files are in the `sounds/` folder, and `sound.js` plays them.
- `tagged.wav`: plays for you when you get tagged.
- `tag-bonus.wav`: plays for you when you tag someone.
- `round-end.wav`: plays when a round ends (everyone infected, time up, or a practice game running out).
- `grass-step.mp3`: plays when your hand touches grass (the Forest's ground).
- `stone-step.mp3`: plays when your hand touches stone: the Forest's stone walls and blocks, and everything in the Caves and the Canyon.
- The lobby, the shop and the Forest's trees make no step sound. Each map lists which sound each kind of surface makes in its `sounds:` line (in `forest.js`, `caves.js`, `canyon.js`).
- Browsers only play sound after a click, so the very first sounds wait until you have clicked or put the headset on.

## Loading screen
When the game page opens, a loading screen covers it (it is in `index.html`, with the gorilla portrait in `loading.js`):
- The real gorilla player model (head and shoulders) in green, wearing a beanie and a black band, above the pixel **GORLAS** logo.
- A pixel bar under the logo fills with green from left to right as the game loads. It never fills faster than about 3.5 seconds, so you can see it move, and it waits near 90% until everything (all the code and the sound files) is ready.
- Then a **PLAY** button appears. Pressing it removes the loading screen and unlocks the game's sound (browsers need a click first).
- If something fails to load, the red error message shows on the loading screen too.
- To change how long the bar takes at least, change `minMs` in `index.html`.
