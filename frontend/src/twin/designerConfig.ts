import source from "../config/designer.yaml?raw";
import { parseYamlScalars } from "../lib/yamlScalars";

const { number } = parseYamlScalars(source, "designer");

export const DESIGNER = {
  rotationStep: number("rotation_step"), quarterTurn: number("quarter_turn"),
  snapTolerance: number("snap_tolerance"), socketRadius: number("socket_radius"),
  wallMountHeight: number("wall_mount_height"), ceilingClearance: number("ceiling_clearance"),
  maxItems: number("max_items"), historyLimit: number("history_limit"), fineNudge: number("fine_nudge"),
  repeat: { maxPerAxis: number("repeat_max_per_axis"), defaultGap: number("repeat_default_gap") },
};
