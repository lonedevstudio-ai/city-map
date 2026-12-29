# City map

A separate Quest 3 WebXR map. It is not part of the Handwell chamber.

The avenue runs one mile. Curved side streets branch off it into neighborhoods of hospitals, residential buildings, and commercial buildings, with T-junctions and dead ends.

Desktop: drag to look, WASD or arrow keys to walk, Shift to move faster.
Quest: open this folder over HTTPS in the headset browser, then tap Enter Quest and use the thumbstick.

Needs the `three` module from the import map in `index.html` (loaded from the network).

## Changed and added files

- `city.js` (changed): replaced the old grid with the new city, added collision for doorways and walls, and retained the WebXR thumbstick controls, fog, warm palette, glowing windows, and distance HUD.
- `layout.js` (added): deterministic curved streets, irregular building footprints, building distribution, and selection of enterable buildings.
- `interiors.js` (added): hospital, residential, and commercial floor plans and collision.
- `scenery.js` (added): renders streets, sidewalks, doors, signs, and interiors. Interiors are merged geometry loaded only near the player and use no additional dynamic lights.
- `index.html` (changed): added a nearby-entrance indicator below the existing distance marker.
- `README.md` (changed): updated description and testing instructions.

## Testing on Quest 3

WebXR requires HTTPS or localhost.

1. Serve the extracted `city-map-main` folder over HTTPS and open that address in Quest Browser, **or** connect the Quest to your computer by USB (with developer mode and USB debugging enabled) and run these commands from the folder containing `index.html`:

   ```sh
   python3 -m http.server 8000
   adb reverse tcp:8000 tcp:8000
   ```

   Run the second command in another terminal, then open `http://localhost:8000/` in Quest Browser.
2. Tap **Enter Quest** and allow the VR session. Use a thumbstick to walk in the direction you are looking.
3. Look for open doorways with bright frames and a sign above them: **HOSPITAL**, **APARTMENTS**, or **MARKET / OFFICES**. Cross the sidewalk and walk straight through. Dark, closed doors belong to solid scenery buildings.
4. From the starting point on the avenue, the nearest apartment entrance is about 14 m to your right. Walk forward about 63 m for a hospital on the left, or about 101 m for a market on the right. Other residential buildings are mostly along the side streets.

About 12–13% of buildings are enterable. Use the same open doorway to leave a building.
