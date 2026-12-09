---
id: fullscreen
title: Fullscreen
topic: display
since: 0.25.0
exports:
  - DisplayFullscreen
  - DisplayFullscreenOptions
  - DisplayFullscreenChangeProps
  - DisplayOrientationLock
  - FullscreenMode
  - OnDisplayFullscreenChange
  - IOnDisplayFullscreenChange
builds: [boomer-shooter, parallax-scroller, menus-and-screens]
demos: [platformer, boomer-shooter-corridor]
guide:
  - display.md#a-fullscreen-button
  - display.md#fullscreen-when-the-phone-turns-sideways
  - display.md#without-native-fullscreen-the-pseudo-fallback
  - display.md#which-element-goes-fullscreen
  - display.md#the-fullscreen
combinesWith:
  - id: display
    why: "Under a `pixelZoom` the target is the element around the canvas, which the display measures: the art fills the screen in whole pixels, where the canvas itself as the target would be stretched."
variants:
  - name: A fullscreen button
    description: "`toggle()` in the click handler; the event keeps the button in step with Escape and the back gesture."
  - name: Fullscreen when the phone turns sideways
    description: "`onLandscape` enters on the turn and leaves on the turn back, or waits for the next tap where the browser wants one."
    demo: platformer
  - name: Sideways only
    description: "`orientationLock: 'landscape'` locks the screen once in fullscreen, where the browser grants it."
  - name: The pseudo fallback
    description: "`fallback: 'pseudo'` — where the browser has no fullscreen for elements, the iPhone or an iframe without `allow=\"fullscreen\"`, the target covers the viewport through CSS."
    demo: boomer-shooter-corridor
handRolled:
  - pattern: '\b(requestFullscreen|exitFullscreen)\s*\('
    says: a fullscreen toggle of your own
    hit: 'document.documentElement.requestFullscreen();'
    miss: 'fullscreen.toggle();'
  - pattern: 'fullscreenchange'
    says: the fullscreen state kept in step by hand
    hit: 'document.addEventListener(''fullscreenchange'', updateLabel);'
    miss: 'display.on(OnDisplayFullscreenChange, updateLabel);'
---

`display.fullscreen` puts the element around the canvas into the browser's own fullscreen — the
one that hides the address bar and the navigation bar of Android — and the display measures it, so
the drawing buffer takes the size of the screen while HTML beside the canvas stays on it. It can
enter fullscreen when a phone turns sideways, lock the screen there, and fall back to a box of CSS
over the page where the browser offers no fullscreen for elements; `OnDisplayFullscreenChange`
tells every change, retained for a button attached later.

## Good for

- A fullscreen button beside the game that also follows Escape and the back gesture of a phone.
- A phone game that goes fullscreen when the phone turns sideways, and leaves it when it turns
  back.
- A game that only plays sideways.
- A game embedded in an iframe without `allow="fullscreen"`, or played in Safari on the iPhone.
- A HUD or a menu of HTML over the canvas that has to stay on the screen in fullscreen.

## Not for

- A canvas that is to fill the browser window without leaving the page: `resize-to="window"` on
  the canvas ([The display](display.md)).
- Hiding the bars of Safari on the iPhone: the pseudo mode cannot; a web app manifest with
  `"display": "fullscreen"`, and the page added to the home screen.

## Saves you from

A `fullscreenchange` listener that brings Escape and the back gesture to the button, the race of a
request and an exit the browser has not answered yet, `screen.orientation.lock()` where it exists,
a refused request reported once on the console — and, for `onLandscape`, the wait for the next
tap —, and a fixed-position fallback that keeps the page from scrolling.
