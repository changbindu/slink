import { SceneManager } from './core/SceneManager';
import { RenderLoop } from './core/RenderLoop';
import { LightingSetup } from './rendering/LightingSetup';
import { CameraController } from './rendering/CameraController';
import { PostProcessing } from './rendering/PostProcessing';
import { StaticSnake } from './snake/StaticSnake';

function main(): void {
  const container = document.getElementById('app');
  if (!container) throw new Error('Missing #app mount point');

  const sceneManager = new SceneManager(container);
  new LightingSetup(sceneManager.scene);

  // The static asset is the only snake path mounted in this presentation.
  // Dynamic snake/FSM modules remain available for the later interaction pass.
  const camera = new CameraController(sceneManager.camera);
  const post = new PostProcessing(sceneManager.scene, camera, sceneManager.renderer);
  let snake: StaticSnake;
  snake = new StaticSnake(
    sceneManager.scene,
    sceneManager.camera,
    () => camera.focusPoint.copy(snake.focusPoint),
    (error) => console.error(error),
  );

  const loop = new RenderLoop();
  loop.onFrame((dt, now) => {
    snake.update(now);
    camera.focusPoint.copy(snake.focusPoint);
    post.update(dt, camera);
    window.__slinkBokehFocusDistance = camera.focusDistance;
    post.render();
  });
  loop.start();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      loop.stop();
    } else {
      loop.resume();
    }
  });
}

main();
