import { memo, Suspense, useLayoutEffect, useRef, type ReactNode } from "react";
import { Box3, Group, InstancedMesh, Mesh, Vector3 } from "three";
import { EquipmentModule } from "../models/EquipmentModule";
import { PROCEDURAL_MODELS } from "../models/proceduralRegistry";
import type { TwinPerformanceProfile } from "../performance";
import type { LayoutItem } from "../tentLayout";

/** Scales any model into a unit box standing on y = 0, so an item's size maps to it directly. */
function Normalize({ children }: { children: ReactNode }) {
  const content = useRef<Group>(null);
  useLayoutEffect(() => {
    const group = content.current;
    if (!group) return;
    group.position.set(0, 0, 0); group.scale.set(1, 1, 1); group.updateWorldMatrix(true, true);
    // Measure in this group's local frame so parent placement cannot change the result.
    const bounds = new Box3();
    group.traverse((object) => {
      if (!(object instanceof Mesh) || object.userData.effect) return;
      object.geometry.computeBoundingBox();
      if (object.geometry.boundingBox) {
        const transform = group.matrixWorld.clone().invert().multiply(object.matrixWorld);
        if (object instanceof InstancedMesh) {
          const matrix = transform.clone();
          for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, matrix); bounds.union(object.geometry.boundingBox.clone().applyMatrix4(transform.clone().multiply(matrix))); }
        } else bounds.union(object.geometry.boundingBox.clone().applyMatrix4(transform));
      }
    });
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
    group.scale.set(1 / Math.max(size.x, .001), 1 / Math.max(size.y, .001), 1 / Math.max(size.z, .001));
    group.position.set(-center.x * group.scale.x, -bounds.min.y * group.scale.y, -center.z * group.scale.z);
  }, []);
  return <group ref={content}>{children}</group>;
}

/** Specifications that change a model's outline, and so need it measured again. */
const outlineKey = ({ kind, props }: Pick<LayoutItem, "kind" | "props">) => `${kind}/${props.levels ?? ""}/${props.stage ?? ""}/${props.channels ?? ""}/${props.zones ?? ""}/${props.nozzles ?? ""}/${props.outlets ?? ""}`;

export const EquipmentModel = memo(function EquipmentModel({ item, quality }: { item: Pick<LayoutItem, "kind" | "props" | "size" | "rotation">; quality: TwinPerformanceProfile }) {
  const Model = PROCEDURAL_MODELS[item.kind];
  return <group rotation={[0, item.rotation * Math.PI / 180, 0]} scale={item.size}>
    <Suspense fallback={<mesh position={[0, .5, 0]}><boxGeometry /><meshStandardMaterial wireframe color="#93c67c" /></mesh>}>
      <Normalize key={outlineKey(item)}>{Model ? <Model props={item.props} quality={quality} /> : <EquipmentModule kind={item.kind} props={item.props} detailed={quality.name !== "low-power"} />}</Normalize>
    </Suspense>
  </group>;
});
