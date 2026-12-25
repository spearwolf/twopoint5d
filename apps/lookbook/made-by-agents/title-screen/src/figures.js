import {FeatureSprites} from '@spearwolf/twopoint5d';
import {BotKind, FighterKind} from './art.js';

const spawn = (mesh, animations, name, offset) => {
  const sprite = mesh.createSprite();
  sprite.setSize(384, 304); // the untrimmed canvas of both sheets
  sprite.setAnchorFromPivot(animations.animation(name).frames[0]);
  sprite.animId = animations.animId(name);
  sprite.animOffset = offset;
  return sprite;
};

export function createBots(stage, {bot, palette}) {
  const mesh = new FeatureSprites(BotKind, {
    capacity: 4, textures: {colorMap: bot.colorMap, animsMap: bot.animsMap, palette}, transparent: true,
  });
  mesh.frustumCulled = false;
  stage.scene.add(mesh);

  // one per colour of the palette; two roll each way
  const bots = [0, 1, 2, 3].map((row) => {
    const sprite = spawn(mesh, bot.animations, 'roll', row * 0.13);
    const direction = row % 2 ? -1 : 1;
    sprite.paletteRow = row;
    sprite.flipX = direction < 0 ? 1 : 0;
    return {sprite, direction, speed: 130 + row * 35, travelled: 190 + row * 330};
  });

  return {
    update(now, deltaTime, floorY, pace) {
      const span = stage.width + 500; // off screen on both sides before it comes round
      for (const b of bots) {
        b.travelled += b.speed * pace * deltaTime;
        const x = (b.travelled % span) - span / 2;
        b.sprite.setPosition(Math.round(x * b.direction), floorY, 0);
      }
      mesh.setUniform('time', now);
      mesh.update();
    },
  };
}

export function createFighter(stage, {fighter}) {
  const mesh = new FeatureSprites(FighterKind, {
    capacity: 1, textures: {colorMap: fighter.colorMap, animsMap: fighter.animsMap}, transparent: true,
  });
  mesh.frustumCulled = false;
  stage.scene.add(mesh);
  const sprite = spawn(mesh, fighter.animations, 'idle', 0);

  return {
    update(now, floorY) {
      sprite.setPosition(0, floorY, 0);
      mesh.setUniform('time', now);
      mesh.update();
    },
  };
}
