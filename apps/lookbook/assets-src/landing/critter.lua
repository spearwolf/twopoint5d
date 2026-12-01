-- Builds critter.aseprite, the mascot of the landing page, through Aseprite's Lua API.
-- generate.mjs paints the frames (critter.mjs), writes them with a layout.json into a directory of
-- their own and runs
--
--   aseprite -b --script-param dir=<that directory> --script-param out=<path>.aseprite --script critter.lua
--
-- The script makes the file the sheet is exported from: one layer, a frame per picture with its
-- duration, a tag per animation and a slice "pivot" over the whole canvas whose pivot is the pixel
-- the critter stands on.

local dir = app.params["dir"]
local out = app.params["out"]
if dir == nil or dir == "" or out == nil or out == "" then
  error("critter.lua: give --script-param dir=<frames> and --script-param out=<path>.aseprite")
end

local file = assert(io.open(dir .. "/layout.json", "r"))
local layout = json.decode(file:read("a"))
file:close()

local int = math.tointeger
local size = int(layout.size)

local sprite = Sprite(size, size, ColorMode.RGB)
local layer = sprite.layers[1]
layer.name = "critter"

-- a frame per picture, Aseprite counts frames from 1; the cel cut to the box of its pixels
for i, name in ipairs(layout.frames) do
  if i > 1 then
    sprite:newEmptyFrame(i)
  end
  sprite.frames[i].duration = layout.durations[i] / 1000
  local image = Image { fromFile = dir .. "/" .. name }
  local box = image:shrinkBounds()
  if box.width == 0 or box.height == 0 then
    error("critter.lua: " .. name .. " holds no pixel")
  end
  sprite:newCel(layer, i, Image(image, box), Point(box.x, box.y))
end

for _, t in ipairs(layout.tags) do
  local tag = sprite:newTag(int(t.from) + 1, int(t.to) + 1)
  tag.name = t.name
  tag.aniDir = t.direction == "pingpong" and AniDir.PING_PONG or AniDir.FORWARD
  tag.color = Color { r = tonumber(t.color:sub(2, 3), 16), g = tonumber(t.color:sub(4, 5), 16), b = tonumber(t.color:sub(6, 7), 16) }
end

local slice = sprite:newSlice(Rectangle(0, 0, size, size))
slice.name = "pivot"
-- the red the platformer's sheets give their pivot; one made through the Lua API has no color
slice.color = Color { r = 0xff, g = 0, b = 0, a = 0xff }
slice.pivot = Point(int(layout.pivot.x), int(layout.pivot.y))

sprite:saveAs(out)
