// Types for scene-meta.js (static facts about each coin scene; no three.js).
import type { SceneInfo, StageScene } from "./stage";

export const SCENE_META: Record<StageScene, Omit<SceneInfo, "name">>;
/** The state a scene's intro starts from (its still shows while the stage loads). */
export function introFrom(scene: StageScene, state?: string): string;
