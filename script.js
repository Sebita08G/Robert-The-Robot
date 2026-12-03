(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const loading = document.getElementById('loading');

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;

  // Sprite sheet: 1536x1024, 6 columns x 3 rows.
  const COLUMNS = 6;
  const FRAME_WIDTH = 1536 / COLUMNS;
  const FRAME_HEIGHT = 1024 / 3;

  const background = new Image();
  const robotSheet = new Image();
  background.src = 'assets/images/stage/stage.png';
  robotSheet.src = 'assets/images/player/player.png';

  const keys = new Set();
  const player = {
    x: WIDTH / 2 - 56,
    y: HEIGHT - 178,
    width: 112,
    height: 150,
    velocityX: 0,
    facing: 1,
    state: 'idle',
    dashDirection: 1,
    dashTimer: 0,
    dashCooldown: 0,
    animationTimer: 0,
    frameIndex: 0
  };

  // Sprite frames, numbered left-to-right and top-to-bottom:
  // 0-2 idle, 3-8 run, 9-11 dash. Skid/trip frames are intentionally unused.
  const animations = {
    idle: { frames: [0, 1, 2], duration: 0.24, loop: true },
    run:  { frames: [3, 4, 5, 6, 7, 8], duration: 0.105, loop: true },
    dash: { frames: [9, 10, 11], duration: 0.073, loop: false }
  };

  let previousTime = 0;
  let loaded = 0;
  let started = false;

  function assetLoaded() {
    loaded++;
    if (loaded === 2 && !started) {
      started = true;
      loading.classList.add('hidden');
      requestAnimationFrame(loop);
    }
  }

  background.addEventListener('load', assetLoaded);
  robotSheet.addEventListener('load', assetLoaded);
  background.addEventListener('error', () => loading.textContent = 'NO SE PUDO CARGAR LA HABITACIÓN');
  robotSheet.addEventListener('error', () => loading.textContent = 'NO SE PUDO CARGAR EL SPRITE DEL ROBOT');

  function setState(nextState) {
    if (player.state === nextState) return;
    player.state = nextState;
    player.animationTimer = 0;
    player.frameIndex = 0;
  }

  function horizontalInput() {
    const left = keys.has('ArrowLeft') || keys.has('a') || keys.has('A');
    const right = keys.has('ArrowRight') || keys.has('d') || keys.has('D');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  function beginDash() {
    if (player.dashCooldown > 0 || player.dashTimer > 0) return;

    const input = horizontalInput();
    player.dashDirection = input || player.facing;
    player.facing = player.dashDirection;
    player.velocityX = player.dashDirection * 860;
    player.dashTimer = 0.22;
    player.dashCooldown = 0.55;
    setState('dash');
  }

  function update(dt) {
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    const input = horizontalInput();

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      player.velocityX = player.dashDirection * 860;
      setState('dash');

      if (player.dashTimer === 0) {
        // End the dash directly: no slipping, stumbling, or recovery animation.
        player.velocityX = 0;
        setState(input !== 0 ? 'run' : 'idle');
      }
    } else if (input !== 0) {
      player.facing = input;
      player.velocityX = input * 320;
      setState('run');
    } else {
      player.velocityX = 0;
      setState('idle');
    }

    player.x += player.velocityX * dt;
    const maxX = WIDTH - player.width - 8;

    if (player.x < 8) {
      player.x = 8;
      if (player.velocityX < 0) player.velocityX = 0;
    } else if (player.x > maxX) {
      player.x = maxX;
      if (player.velocityX > 0) player.velocityX = 0;
    }

    const animation = animations[player.state];
    player.animationTimer += dt;

    while (player.animationTimer >= animation.duration) {
      player.animationTimer -= animation.duration;
      if (player.frameIndex < animation.frames.length - 1) {
        player.frameIndex++;
      } else if (animation.loop) {
        player.frameIndex = 0;
      } else {
        player.animationTimer = 0;
        break;
      }
    }
  }

  function draw() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);

    const animation = animations[player.state];
    const frame = animation.frames[player.frameIndex] ?? animation.frames[0];
    const column = frame % COLUMNS;
    const row = Math.floor(frame / COLUMNS);
    const sourceX = column * FRAME_WIDTH;
    const sourceY = row * FRAME_HEIGHT;

    ctx.save();
    if (player.facing < 0) {
      ctx.translate(player.x + player.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(
        robotSheet,
        sourceX, sourceY, FRAME_WIDTH, FRAME_HEIGHT,
        0, player.y, player.width, player.height
      );
    } else {
      ctx.drawImage(
        robotSheet,
        sourceX, sourceY, FRAME_WIDTH, FRAME_HEIGHT,
        player.x, player.y, player.width, player.height
      );
    }
    ctx.restore();
  }

  function loop(timestamp) {
    const dt = Math.min((timestamp - (previousTime || timestamp)) / 1000, 0.04);
    previousTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  document.addEventListener('keydown', event => {
    const key = event.key;
    if (['ArrowLeft', 'ArrowRight', ' ', 'Shift'].includes(key)) event.preventDefault();
    keys.add(key);
    if (key === 'Shift' || key === 'x' || key === 'X' || key === ' ') {
      if (!event.repeat) beginDash();
    }
  });

  document.addEventListener('keyup', event => keys.delete(event.key));
  window.addEventListener('blur', () => keys.clear());
})();