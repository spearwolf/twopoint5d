import {DynamicAtlas, FeatureSprites, TexturedSpriteKind} from '@spearwolf/twopoint5d';
import {Mesh, MeshBasicNodeMaterial, PlaneGeometry} from 'three/webgpu';

const FONT = '"Arial Black", "Archivo Black", Impact, system-ui, sans-serif';

/** A line of lettering with a hard drop shadow. */
export const lettering = (text, size, color, shadow = '#0a0620') => (ctx, w, h) => {
  ctx.font = `italic 900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const depth = Math.max(2, Math.round(size / 14));
  ctx.fillStyle = shadow;
  ctx.fillText(text, w / 2 + depth, h / 2 + depth, w - 16);
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2, w - 16);
};

export const buttonFace = (text, focused) => (ctx, w, h) => {
  if (!text) return; // an empty slot: the cleared cell stays clear
  ctx.fillStyle = focused ? '#ffd400' : '#0a0620';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w - 14, h);
  ctx.lineTo(0, h);
  ctx.fill();
  ctx.fillStyle = focused ? '#ff0a3c' : '#19e3ff';
  ctx.fillRect(16, h - 5, w - 32, 3);
  lettering(text, 24, focused ? '#0a0620' : '#ffffff', focused ? '#ffffff' : '#ff2bd0')(ctx, w, h);
};

/** All lettering of one stage: one atlas, one draw call; a button is a picture and a pick target. */
export function createUi(stage, picks, capacity = 8) {
  const atlas = new DynamicAtlas({width: 1024, height: 1024, padding: 2});
  const mesh = new FeatureSprites(TexturedSpriteKind, {capacity, textures: {colorMap: atlas.texture}, transparent: true});
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  stage.scene.add(mesh);
  const drawn = new Map();
  const footer = []; // what stands on the wall below the street, on every height of the canvas

  const picture = (name, width, height, x, y, draw, onFloor = false) => {
    const sprite = mesh.createSprite();
    sprite.setFrame(atlas.add(name, draw, {width, height}));
    sprite.setSize(width, height);
    sprite.setPosition(x, y, 0);
    if (onFloor) footer.push((floorY) => sprite.setPosition(x, floorY - 76, 0));
    return (key, next) => {
      if (drawn.get(name) === key) return;
      drawn.set(name, key);
      atlas.redraw(name, next);
    };
  };

  return {
    picture,
    button(id, {x, y = 0, width = 300, height = 48, enabled = () => true, order = 0, onFloor = false}) {
      const redraw = picture(id, width, height, x, y, () => {}, onFloor);
      const hitBox = new Mesh(new PlaneGeometry(width, height), new MeshBasicNodeMaterial());
      hitBox.visible = false;
      hitBox.position.set(x, y, 0);
      stage.scene.add(hitBox);
      if (onFloor) footer.push((floorY) => (hitBox.position.y = floorY - 76));
      picks.register({id, stage, anchor: hitBox, hitObjects: [hitBox], enabled, order});
      return (text, focused) => redraw(`${focused}:${text}`, buttonFace(text, focused));
    },
    update(renderer, floorY) {
      for (const place of footer) place(floorY);
      mesh.update();
      atlas.upload(renderer);
    },
  };
}
