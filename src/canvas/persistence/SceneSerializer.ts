import type { SceneData } from '../core/types';

export interface SerializedSceneEnvelope {
  type: 'excalicanvas';
  version: number;
  title: string;
  elements: SceneData['elements'];
  files: SceneData['files'];
  appState?: SceneData['appState'];
}

export function serializeScene(
  scene: SceneData,
  title = 'Untitled canvas',
): string {
  const envelope: SerializedSceneEnvelope = {
    type: 'excalicanvas',
    version: 1,
    title,
    elements: scene.elements.filter((el) => !el.isDeleted),
    files: scene.files ?? {},
    appState: scene.appState,
  };
  return JSON.stringify(envelope, null, 2);
}
