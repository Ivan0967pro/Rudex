export type ScenePlan = {
  width:number; height:number; fps:number; durationInFrames:number;
  hasDrop:boolean; drop:number; beat:number; start:number; end:number;
};
export function planScene(map: unknown, canvas: {width:number; height:number}, aspect?: string): ScenePlan;
export function stageAt(plan: ScenePlan, frame: number, acts: boolean): {zoom:number; intensity:number; afterDrop:boolean};
