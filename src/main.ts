import { SceneManager } from './core/SceneManager';
import { RenderLoop } from './core/RenderLoop';
import { TimeManager } from './core/TimeManager';
import { InputManager } from './core/InputManager';
import { MaterialFactory } from './rendering/MaterialFactory';
import { LightingSetup } from './rendering/LightingSetup';
import { CameraController } from './rendering/CameraController';
import { PostProcessing } from './rendering/PostProcessing';
import { Snake } from './snake/Snake';
import { snakeConfig } from './config/snakeConfig';

function main(): void {
  const container = document.getElementById('app')!;
  const stateLabel = document.getElementById('state-label')!;

  const sceneManager = new SceneManager(container);
  new LightingSetup(sceneManager.scene);
  const mats = new MaterialFactory();

  const cameraCtl = new CameraController(sceneManager.camera);
  const input = new InputManager(document.body, sceneManager.camera);
  const post = new PostProcessing(sceneManager.scene, cameraCtl, sceneManager.renderer);
  const snake = new Snake(sceneManager.scene, mats, input);

  const time = new TimeManager(snakeConfig.simHz);
  time.onFixedStep((h) => snake.fixedStep(h));

  const loop = new RenderLoop();

  let hudTimer = 0;
  loop.onFrame((_dt, now) => {
    const frameDt = time.beginFrame(now);
    if (frameDt > 0) {
      input.update(frameDt);
      snake.frameUpdate(frameDt, now);
      time.drainFixedSteps();
      snake.postFrame();

      cameraCtl.update(frameDt, now, snake.headPos, snake.isStriking);
      post.update(frameDt, cameraCtl);

      hudTimer -= frameDt;
      if (hudTimer <= 0) {
        hudTimer = 0.25;
        stateLabel.textContent = snake.behavior.stateId;
      }
    }
    post.render();
  });

  // Page visibility: pause cleanly, resume without time jumps.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      loop.stop();
    } else {
      time.reset();
      loop.resume();
    }
  });
  window.addEventListener('blur', () => loop.stop());
  window.addEventListener('focus', () => {
    time.reset();
    loop.resume();
  });

  loop.start();
}

main();
