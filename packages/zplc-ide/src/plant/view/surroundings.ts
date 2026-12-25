/**
 * What stands round the cell and lights it (PL-02 to PL-04): the hall, the finish of the floor with what it reflects, the painted line,
 * the darkening under the machines, and the room the machines reflect. Every mesh and texture here is generated in code (hall.ts,
 * floor.ts). None of it is a part: nothing here is in the bounds of the scene and nothing can be picked.
 */
import type * as THREE_NS from 'three';
import type { Bounds } from './camera';
import { contactShade, FLOOR_TILE_M, floorFinish, SHADE_SHEET_M, walkwayLine, type Footprint, type Pixels } from './floor';
import { faceShade, HALL, hallCeiling, hallSide, hallSize, reflectedRoom, SIDES, type HallBox, type Side } from './hall';
import { hallLook } from './look';
import type { Palette } from './displayModes';
import type { Look } from './quality';

type Three = typeof THREE_NS;

export interface Surroundings {
  /** The room the machines reflect, prefiltered; made once per graphics context. */
  environment(): THREE_NS.Texture;
  /** The graphics context came back: what lived in it is made again. */
  restore(): void;
  applyLook(look: Look, palette: Palette): void;
  /** Places the hall and the line round the scene; `eye` is how far the opening view stands from its middle. */
  fit(scene: Bounds, eye: number): void;
  /** Darkens the floor under the machines. */
  shade(prints: readonly Footprint[], scene: Bounds): void;
  /** Before each frame: the haze, the sides of the hall that are between the eye and the cell, and what the floor reflects. */
  prepare(camera: THREE_NS.PerspectiveCamera, distance: number, width: number, height: number): void;
  dispose(): void;
}

/** The reflection is drawn at this share of the picture: it is blurred anyway. */
const REFLECTION_SCALE = 0.5;
/** What lies on the floor is a hair over it: from across the cell the depth buffer cannot tell which of the two is in front. */
const OVER_FLOOR = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 } as const;

function boxesGeometry(THREE: Three, boxes: readonly HallBox[]): THREE_NS.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const position = new Float32Array(boxes.length * 72);
  const colour = new Float32Array(boxes.length * 72);
  const index = new Uint32Array(boxes.length * 36);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const [p, n] = [unit.getAttribute('position'), unit.getAttribute('normal')];
  const c = new THREE.Color();
  boxes.forEach(({ size, at, colour: hex, light }, b) => {
    for (let i = 0; i < 24; i++) {
      const o = (b * 24 + i) * 3;
      position.set([at[0] + p.getX(i) * size[0], at[1] + p.getY(i) * size[1], at[2] + p.getZ(i) * size[2]], o);
      c.set(hex).multiplyScalar(light ?? faceShade(n.getX(i), n.getY(i), n.getZ(i)));
      colour.set([c.r, c.g, c.b], o);
    }
    for (let i = 0; i < 36; i++) index[b * 36 + i] = b * 24 + unit.index!.getX(i);
  });
  unit.dispose();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

export function createSurroundings(
  THREE: Three,
  renderer: THREE_NS.WebGLRenderer,
  world: THREE_NS.Scene,
  floor: THREE_NS.Mesh<THREE_NS.BufferGeometry, THREE_NS.MeshStandardMaterial>,
): Surroundings {
  let look: Look | undefined;
  let palette: Palette | undefined;
  let half = 0;
  const middle = new THREE.Vector3();

  // The hall: one unlit mesh per side and one for the lights.
  const hallMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  hallMaterial.name = 'hall';
  const hall = new THREE.Group();
  const sides = new Map<Side | 'ceiling', THREE_NS.Mesh>();
  for (const side of [...SIDES, 'ceiling'] as const) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), hallMaterial);
    sides.set(side, mesh);
    hall.add(mesh);
  }
  world.add(hall);

  // On the floor: the painted line and the darkening under the machines, each a hair over it so they do not flicker with it.
  const lineMaterial = new THREE.MeshStandardMaterial({ roughness: 0.55, ...OVER_FLOOR });
  lineMaterial.name = 'line';
  const line = new THREE.Mesh(new THREE.BufferGeometry(), lineMaterial);
  line.receiveShadow = true;
  world.add(line);
  const shadeMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, ...OVER_FLOOR });
  shadeMaterial.name = 'contact';
  const shadeSheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadeMaterial);
  shadeSheet.rotation.x = -Math.PI / 2;
  shadeSheet.position.y = SHADE_SHEET_M;
  shadeSheet.renderOrder = -1;
  shadeSheet.visible = false;
  world.add(shadeSheet);

  const texture = ({ data, width, height }: Pixels, colour: boolean): THREE_NS.DataTexture => {
    const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  let finish: { colour: THREE_NS.DataTexture; roughness: THREE_NS.DataTexture } | undefined;
  const finishMaps = () => {
    if (!finish) {
      const pixels = floorFinish();
      finish = { colour: texture(pixels.colour, true), roughness: texture(pixels.roughness, false) };
      for (const t of Object.values(finish)) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1 / FLOOR_TILE_M, 1 / FLOOR_TILE_M);
      }
    }
    return finish;
  };

  // What the floor reflects: the scene from under the floor, drawn small and blurred, mixed into the floor more the flatter it is seen.
  let mirror: THREE_NS.WebGLRenderTarget | undefined;
  const under = new THREE.PerspectiveCamera();
  const uniforms = {
    mirrorMap: { value: null as THREE_NS.Texture | null },
    mirrorMatrix: { value: new THREE.Matrix4() },
    mirrorShare: { value: 0 },
  };
  floor.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix;\nvarying vec4 vMirror;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirror = mirrorMatrix * modelMatrix * vec4(position, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D mirrorMap;\nuniform float mirrorShare;\nvarying vec4 vMirror;')
      .replace(
        '#include <opaque_fragment>',
        `if (mirrorShare > 0.0) {
          vec2 at = vMirror.xy / vMirror.w;
          vec3 seen = textureLod(mirrorMap, at, 2.5).rgb * 0.36;
          seen += textureLod(mirrorMap, at + vec2(0.006, 0.004), 3.0).rgb * 0.16;
          seen += textureLod(mirrorMap, at + vec2(-0.006, 0.004), 3.0).rgb * 0.16;
          seen += textureLod(mirrorMap, at + vec2(0.0, -0.009), 3.0).rgb * 0.16;
          seen += textureLod(mirrorMap, at + vec2(0.0, 0.012), 3.5).rgb * 0.16;
          seen *= 1.15 / (1.0 + 0.75 * max(seen.r, max(seen.g, seen.b))); // a sheen of a lamp, never brighter than the thing itself
          float flatness = 1.0 - saturate(dot(normalize(vViewPosition), normal));
          float share = mirrorShare * (0.05 + 0.75 * pow(flatness, 2.6)) * (1.25 - roughnessFactor);
          outgoingLight = mix(outgoingLight, seen, clamp(share, 0.0, 0.85));
        }
        #include <opaque_fragment>`,
      );
  };
  floor.material.customProgramCacheKey = () => 'plant-floor';

  let room: THREE_NS.Texture | undefined;

  const self: Surroundings = {
    environment() {
      if (room) return room;
      const scene = new THREE.Scene();
      const geometry = boxesGeometry(THREE, reflectedRoom());
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
      scene.add(new THREE.Mesh(geometry, material));
      const filter = new THREE.PMREMGenerator(renderer);
      room = filter.fromScene(scene, 0.02).texture;
      filter.dispose();
      geometry.dispose();
      material.dispose();
      return room;
    },
    restore() {
      room?.dispose();
      room = undefined;
      mirror?.dispose();
      mirror = undefined;
    },
    applyLook(nextLook, nextPalette) {
      look = nextLook;
      palette = nextPalette;
      const h = hallLook(palette);
      hall.visible = line.visible = h !== null;
      shadeSheet.visible = h !== null && look.textures && Boolean(shadeMaterial.map);
      hallMaterial.color.setScalar(h?.brightness ?? 1);
      lineMaterial.color.set(h?.line ?? 0);
      const maps = h && look.textures ? finishMaps() : null;
      floor.material.map = maps?.colour ?? null;
      floor.material.roughnessMap = maps?.roughness ?? null;
      uniforms.mirrorShare.value = h && look.reflection ? 1 : 0;
      if (!uniforms.mirrorShare.value) {
        mirror?.dispose();
        mirror = undefined;
        uniforms.mirrorMap.value = null;
      }
    },
    fit(scene, eye) {
      middle.set((scene.min[0] + scene.max[0]) / 2, 0, (scene.min[2] + scene.max[2]) / 2);
      const reach = Math.max(scene.max[0] - scene.min[0], scene.max[2] - scene.min[2]) / 2;
      const size = hallSize(reach, eye);
      if (size !== half) {
        half = size;
        for (const [side, mesh] of sides) {
          mesh.geometry.dispose();
          mesh.geometry = boxesGeometry(THREE, side === 'ceiling' ? hallCeiling(half) : hallSide(half, side));
        }
      }
      hall.position.copy(middle);
      line.geometry.dispose();
      const strips = walkwayLine(scene);
      const corners = strips.flatMap(({ size: s, at }) => {
        const [x0, x1, z0, z1] = [at[0] - s[0] / 2, at[0] + s[0] / 2, at[2] - s[2] / 2, at[2] + s[2] / 2];
        return [x0, 0.001, z0, x0, 0.001, z1, x1, 0.001, z1, x1, 0.001, z0];
      });
      line.geometry = new THREE.BufferGeometry();
      line.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
      line.geometry.setAttribute(
        'normal',
        new THREE.BufferAttribute(new Float32Array(strips.flatMap(() => [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0])), 3),
      );
      line.geometry.setIndex(strips.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
    },
    shade(prints, scene) {
      const pixels = contactShade(prints, scene);
      shadeMaterial.map?.dispose();
      shadeMaterial.map = texture(pixels, false);
      shadeMaterial.map.flipY = false;
      shadeMaterial.needsUpdate = true;
      shadeSheet.position.set(pixels.centre[0], SHADE_SHEET_M, pixels.centre[1]);
      // The sheet lies on its back: the first row of the pixels is the far side (-z), and its texture starts at the near one.
      shadeSheet.scale.set(pixels.size[0], -pixels.size[1], 1);
      shadeSheet.visible = hall.visible && Boolean(look?.textures);
    },
    prepare(camera, distance, width, height) {
      if (!hall.visible || half === 0) return;
      const fog = world.fog as THREE_NS.Fog;
      fog.near = distance * 1.35;
      fog.far = fog.near + half * 1.75;
      const eye = camera.position.clone().sub(middle);
      const front = half - HALL.racks;
      const inside: Record<Side, boolean> = { back: eye.z > -front, front: eye.z < front, left: eye.x > -front, right: eye.x < front };
      for (const side of SIDES) sides.get(side)!.visible = inside[side];
      sides.get('ceiling')!.visible = eye.y < HALL.lightHeight - 0.5;
      if (!uniforms.mirrorShare.value) return;

      const scale = renderer.getPixelRatio() * REFLECTION_SCALE;
      const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
      mirror ??= new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
      camera.updateMatrixWorld();
      const target = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
      under.position.set(camera.position.x, -camera.position.y, camera.position.z);
      under.up.set(0, -1, 0);
      under.lookAt(target.x, -target.y, target.z);
      under.projectionMatrix.copy(camera.projectionMatrix);
      under.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      under.updateMatrixWorld();
      uniforms.mirrorMatrix.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(under.projectionMatrix)
        .multiply(under.matrixWorldInverse);
      const hidden = [floor, line, shadeSheet].filter((o) => o.visible);
      for (const o of hidden) o.visible = false;
      uniforms.mirrorMap.value = null;
      renderer.setRenderTarget(mirror);
      renderer.render(world, under);
      renderer.setRenderTarget(null);
      for (const o of hidden) o.visible = true;
      uniforms.mirrorMap.value = mirror.texture;
    },
    dispose() {
      self.restore();
      for (const mesh of sides.values()) mesh.geometry.dispose();
      hallMaterial.dispose();
      line.geometry.dispose();
      lineMaterial.dispose();
      shadeSheet.geometry.dispose();
      shadeMaterial.map?.dispose();
      shadeMaterial.dispose();
      if (finish) for (const t of Object.values(finish)) t.dispose();
    },
  };
  return self;
}
