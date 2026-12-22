import { cross, faceDirection, normalLocal, normalize, positionLocal, transformNormalToView, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

type Height = (point: Node<"vec3">) => Node<"float">;

/** Bends the shading normal along a procedural height field in object space, so no UVs or textures are needed. */
export function bumpNormal(height: Height, strength: number, step = 0.0015): Node<"vec3"> {
  // Collapsed triangles (leaf tips, weld points) carry zero normals; nudge them so normalising never yields NaN.
  const normal = normalize(normalLocal.add(vec3(0.0001, 0.0002, 0.0001)));
  const tangent = normalize(cross(normal, vec3(0.31, 0.87, 0.38)));
  const bitangent = cross(normal, tangent);
  const base = height(positionLocal);
  const du = height(positionLocal.add(tangent.mul(step))).sub(base).div(step);
  const dv = height(positionLocal.add(bitangent.mul(step))).sub(base).div(step);
  return transformNormalToView(normalize(normal.sub(tangent.mul(du).add(bitangent.mul(dv)).mul(strength)))).mul(faceDirection);
}
