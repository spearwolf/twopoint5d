import {
  AtlasFrame, defineSprite, FeatureSprites, FlatPlacement, InstancePosition, QuadBase, QuadSize, TextureColor,
} from '@spearwolf/twopoint5d';
import type {Scene, Texture} from 'three/webgpu';

const Layer = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor],
});

// Pixel art parallax: the layers lie on the orthographic plane and move by their own share of the
// camera, in whole units. Each is as many copies of its image side by side as the view needs.
export function createLayer(
  scene: Scene, texture: Texture, width: number, height: number, bottom: number, factor: number, z: number,
) {
  const mesh = new FeatureSprites(Layer, {capacity: 4, grow: true, textures: {colorMap: texture}, transparent: true, depthWrite: false});
  mesh.frustumCulled = false;
  mesh.renderOrder = z;
  scene.add(mesh);
  const copies: ReturnType<typeof mesh.createSprite>[] = [];

  return (camX: number, camY: number, baseY: number, viewWidth: number) => {
    while (copies.length < Math.ceil(viewWidth / width) + 1) {
      const sprite = mesh.createSprite()!;
      sprite.setSize(width, height);
      sprite.setTexCoords(0, 0, 1, 1);
      copies.push(sprite);
    }
    const start = Math.round(camX - viewWidth / 2 - ((camX * factor) % width));
    const y = Math.round(bottom + (camY - baseY) * (1 - factor)) + height / 2;
    copies.forEach((sprite, i) => sprite!.setPosition(start + i * width + width / 2, y, z));
    mesh.update();
  };
}
