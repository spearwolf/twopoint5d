import {
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  type Texture,
  Vector3,
} from 'three/webgpu';
import type {Maze} from './maze';

/** The measures of the maze, in metres (apps/lookbook/assets-src/README.md, emissive-maze). */
export const CELL = 2;
export const WALL_HEIGHT = 1.25;
export const WALL_THICKNESS = 0.5;

export interface MazeWallTextures {
  /** The face of one wall module, 2 m × 1.25 m, tiling left to right. */
  wall: Texture;
  /** The top of one wall module, 2 m × 0.5 m. */
  cap: Texture;
}

/** The world x of the west edge of column `c` and the world z of the north edge of row `r`. */
export const edgeX = (maze: Maze, c: number) => (c - maze.cols / 2) * CELL;
export const edgeZ = (maze: Maze, r: number) => (r - maze.rows / 2) * CELL;

/**
 * The walls of a maze as three.js meshes of the page's own — lit, textured, and emitting nothing —
 * and their mirror image under the floor: the same instances in a group flipped upside down, in
 * darker copies of the materials. The sprites of the figures take their mirror image from a
 * `ReflectionPass`; the walls, which are no sprites, take it from this copy.
 */
export class MazeWalls {
  readonly walls = new Group();
  readonly mirror = new Group();

  readonly #geometries: BoxGeometry[] = [];
  readonly #materials: Material[] = [];

  constructor(maze: Maze, textures: MazeWallTextures) {
    // the box of a wall module: its long faces ±z carry the wall texture, the top the cap
    const segment = this.#geometry(new BoxGeometry(CELL, WALL_HEIGHT, WALL_THICKNESS));
    segment.translate(0, WALL_HEIGHT / 2, 0);
    // a post where walls meet, a little larger than a wall, so that it covers their ends
    const post = this.#geometry(new BoxGeometry(WALL_THICKNESS + 0.06, WALL_HEIGHT + 0.04, WALL_THICKNESS + 0.06));
    post.translate(0, (WALL_HEIGHT + 0.04) / 2, 0);

    const face = new MeshStandardMaterial({map: textures.wall, roughness: 0.7, metalness: 0.15});
    const cap = new MeshStandardMaterial({map: textures.cap, roughness: 0.7, metalness: 0.15});
    const end = new MeshStandardMaterial({color: new Color('#2b313d'), roughness: 0.6, metalness: 0.2});
    const postTop = new MeshStandardMaterial({color: new Color('#454d5c'), roughness: 0.5, metalness: 0.3});
    // the order of the groups of a BoxGeometry: +x, −x, +y, −y, +z, −z
    const segmentMaterials = [end, end, cap, end, face, face];
    const postMaterials = [end, end, postTop, end, end, end];
    this.#materials.push(face, cap, end, postTop);

    const segments: Matrix4[] = [];
    const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const level = new Quaternion();
    const one = new Vector3(1, 1, 1);
    const posts = new Set<string>();
    for (let r = 0; r <= maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        if (!maze.across[r]![c]) continue;
        segments.push(new Matrix4().compose(new Vector3(edgeX(maze, c + 0.5), 0, edgeZ(maze, r)), level, one));
        posts.add(`${c},${r}`).add(`${c + 1},${r}`);
      }
    }
    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c <= maze.cols; c++) {
        if (!maze.along[r]![c]) continue;
        segments.push(new Matrix4().compose(new Vector3(edgeX(maze, c), 0, edgeZ(maze, r + 0.5)), turned, one));
        posts.add(`${c},${r}`).add(`${c},${r + 1}`);
      }
    }
    const postMatrices = [...posts].map((key) => {
      const [c, r] = key.split(',').map(Number) as [number, number];
      return new Matrix4().makeTranslation(edgeX(maze, c), 0, edgeZ(maze, r));
    });

    const build = (geometry: BoxGeometry, materials: Material[], matrices: Matrix4[]) => {
      const mesh = new InstancedMesh(geometry, materials, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      return mesh;
    };
    this.walls.add(build(segment, segmentMaterials, segments), build(post, postMaterials, postMatrices));

    // the mirror image: flipped at the floor, drawn from both sides since the flip turns the
    // winding of the faces, and darker — the floor lies over it as tinted glass
    const darker = new Map<Material, Material>();
    for (const material of this.#materials.slice()) {
      const copy = (material as MeshStandardMaterial).clone();
      copy.color.multiplyScalar(0.75);
      copy.side = DoubleSide;
      darker.set(material, copy);
      this.#materials.push(copy);
    }
    const mirrored = (materials: Material[]) => materials.map((m) => darker.get(m)!);
    this.mirror.scale.y = -1;
    this.mirror.add(build(segment, mirrored(segmentMaterials), segments), build(post, mirrored(postMaterials), postMatrices));
  }

  #geometry(geometry: BoxGeometry): BoxGeometry {
    this.#geometries.push(geometry);
    return geometry;
  }

  /** Frees the geometries and materials; the textures stay the caller's. */
  dispose(): void {
    for (const group of [this.walls, this.mirror]) {
      for (const mesh of group.children) (mesh as InstancedMesh).dispose();
      group.removeFromParent();
    }
    for (const geometry of this.#geometries) geometry.dispose();
    for (const material of this.#materials) material.dispose();
  }
}
