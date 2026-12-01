# Briefing eval — the briefs

Twelve briefs, each typed the way a person types to a coding agent. None of them names a
twopoint5d feature: whether the agent finds the feature is what the eval measures. A line in
italics under a brief names the asset files the procedure copies into the consumer project
(paths relative to `apps/lookbook/public/assets/`); see [README.md](README.md). The italics are
for the person running the eval, not part of the brief.

1. I'm building a landing page for my band and want the hero section to have a parallax
   background: three layers of scenery that slide against each other at different speeds when
   the visitor moves the mouse or scrolls. Set it up as a Vite project and make it fill the
   whole viewport.
   *Assets: `rope-bridge/cave-back.png`, `rope-bridge/cave-mid.png`, `rope-bridge/cave-front.png`.*

2. Make me a small top-down game: a tile map I can walk around in with the arrow keys, with a
   little character on it and a text HUD in the corner that shows the player's position and
   the current frame rate.
   *Assets: `platformer/tiles.png`, `platformer/tiles.json`, `platformer/goblin.png`,
   `platformer/goblin.json`.*

3. I have a pixel-art scene, 320 by 180 pixels. It has to stay razor sharp on every screen,
   from a phone to a 4K monitor, with no blur and no shimmering edges when the window is
   resized. Show it centred in the window with the character standing in it.
   *Assets: `platformer/goblin.png`, `platformer/goblin.json`, `platformer/mountains.png`.*

4. I need a game menu with a title screen, an options screen and the game itself, and a smooth
   transition when you go from one to the next: a fade or a slide, whatever looks good. The
   buttons should react to the mouse and the keyboard.
   *No assets.*

5. I bought this asset pack and have never used it. Make me a playable scene from it: a
   character I can move with the keyboard, a level to run through and a background behind it.
   I put the whole pack in the `pack/` folder.
   *Assets: the whole folder `platformer/` (ten files), copied to `pack/`.*

6. My artist exported a character from Aseprite with a JSON file. It has tags for idle, walk
   and kick. I want it on screen, looping the idle, switching to walk while I hold the arrow
   keys and playing the kick once on space, facing the direction it walks.
   *Assets: `platformer/fighter.png`, `platformer/fighter.json`.*

7. I packed my spaceship images with TexturePacker. I get a PNG and a JSON file. Show all of
   the ships on screen in a grid, and let me pick one with the mouse and see it larger.
   *Assets: `spaceships.png`, `spaceships.json`.*

8. I have renders of a monster seen from eight sides, one atlas with ten frames for each of the eight
   views (idle, walk, attack and so on). Put the monster in a 3D scene so that it shows the right view for where
   the camera is while it walks around a pillar, like the enemies in old shooters.
   *Assets: `boomer-shooter-corridor/stalker.png`, `boomer-shooter-corridor/stalker.json`.*

9. I want a boomer-shooter style corridor: first-person view down a long hallway with a floor,
   a ceiling, walls, a door at the end and a couple of neon signs on the wall, with WASD to
   walk and the mouse to look around. Retro look, low resolution, no smoothing.
   *Assets: `boomer-shooter-corridor/wall.png`, `floor.png`, `ceiling.png`, `door.png`,
   `signs.png`, `signs.json`.*

10. Make an endless map: a world made of tiles that goes on in every direction, where the
    player can scroll as far as they like, and only what is on screen costs anything. The
    terrain can be anything, random is fine, but it has to look the same when you come back to
    a place.
    *Assets: `platformer/tiles.png`, `platformer/tiles.json`.*

11. A demo-scene effect for the front of my website: a scroller with a sine wave running
    through the text, a few hundred bouncing balls behind it and a colour cycling background.
    It should run at a steady 60 frames per second.
    *No assets.*

12. I have a 3D model with a camera animation in a `.glb` file. I want a page that loads it and
    flies the camera through it along the animation, with a button to pause and one to restart,
    and it should fit any window size.
    *Assets: `camera-rig-two-rooms/two-rooms.glb`.*
