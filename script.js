(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const loading = document.getElementById('loading');
  const pauseButton = document.getElementById('pauseButton');
  const restartButton = document.getElementById('restartButton');

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;

  // Robert's sheet: 1536x1024, 6 columns x 3 rows.
  const ROBOT_COLUMNS = 6;
  const ROBOT_FRAME_WIDTH = 1536 / ROBOT_COLUMNS;
  const ROBOT_FRAME_HEIGHT = 1024 / 3;

  // Missa and egg sheets: 1536x1024, 4 columns x 2 rows.
  const FOUR_COLUMNS = 4;
  const SHEET_FRAME_WIDTH = 1536 / FOUR_COLUMNS;
  const SHEET_FRAME_HEIGHT = 1024 / 2;

  const background = new Image();
  const robotSheet = new Image();
  const missaSheet = new Image();
  const eggSheet = new Image();
  const bananaSheet = new Image();
  const starPaddleSheet = new Image();
  const elephantSheet = new Image();
  const elephantTextSheet = new Image();

  background.src = 'assets/images/stage/stage.png';
  robotSheet.src = 'assets/images/player/player.png';
  missaSheet.src = 'assets/images/missa/missa.png';
  eggSheet.src = 'assets/images/items/egg.png';
  bananaSheet.src = 'assets/images/items/banana.png';
  starPaddleSheet.src = 'assets/images/items/invencibility.png';
  elephantSheet.src = 'assets/images/items/ELEPHANT.png';
  elephantTextSheet.src = 'assets/images/items/elephant_text.png';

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
    frameIndex: 0,
    slipTimer: 0,
    invincibleTimer: 0,
    invinciblePulse: 0
  };

  const robotAnimations = {
    idle: { frames: [0, 1, 2], duration: 0.24, loop: true },
    run:  { frames: [3, 4, 5, 6, 7, 8], duration: 0.105, loop: true },
    dash: { frames: [9, 10, 11], duration: 0.073, loop: false },
    slip: { frames: [0, 1, 2, 3, 4], duration: 0.12, loop: false }
  };

  // Missa is deliberately drawn much larger than Robert.
  const missa = {
    x: WIDTH / 2 - 180,
    y: HEIGHT - 520,
    width: 360,
    height: 480,
    throwing: false,
    throwTimer: 0,
    animationTimer: 0,
    frameIndex: 0,
    nextThrow: 1.4,
    nextThrowSide: 'right'
  };

  const eggs = [];
  const bananas = [];
  const starPaddles = [];
  let throwsSinceStarPaddle = 0;
  let lastEggTargetX = null;
  let throwsSinceBanana = 0;
  let eggsCaught = 0;
  let eggsMissed = 0;
  let isPaused = false;
  let gameOver = false;
  let elephantCelebrationTimer = 0;
  let elephantAnimationTimer = 0;
  let elephantFrame = 0;
  let gameElapsedTime = 0;
  let previousTime = 0;
  let loaded = 0;
  let started = false;

  function assetLoaded() {
    loaded++;
    if (loaded === 8 && !started) {
      started = true;
      loading.classList.add('hidden');
      requestAnimationFrame(loop);
    }
  }

  for (const asset of [background, robotSheet, missaSheet, eggSheet, bananaSheet, starPaddleSheet, elephantSheet, elephantTextSheet]) {
    asset.addEventListener('load', assetLoaded);
    asset.addEventListener('error', () => {
      loading.textContent = 'NO SE PUDO CARGAR UNO DE LOS RECURSOS';
    });
  }

  function setRobotState(nextState) {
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
    if (player.dashCooldown > 0 || player.dashTimer > 0 || player.slipTimer > 0) return;

    const input = horizontalInput();
    player.dashDirection = input || player.facing;
    player.facing = player.dashDirection;
    player.velocityX = player.dashDirection * 860;
    player.dashTimer = 0.22;
    player.dashCooldown = 0.55;
    setRobotState('dash');
  }

  function spawnEggFromHand(side) {
    const width = 58;
    const height = 72;

    // Alternate between the two palms in Missa's final raised-hand pose
    // (frame 7: bottom row, fourth column).
    const handOffsetX = side === 'left' ? 0.18 : 0.82;
    const handX = missa.x + missa.width * handOffsetX;
    const handY = missa.y + missa.height * 0.35;
    const startX = handX - width * 0.5;
    const startY = handY - height * 0.5;

    // Give the egg enough upward speed to travel completely above the canvas,
    // then let it descend slowly enough for Robert to react to its landing zone.
    const gravity = 90;
    const launchVelocityY = -300;
    const floorY = HEIGHT - 24;
    const distanceToFloor = floorY - startY - height;
    const flightTime = (
      -launchVelocityY +
      Math.sqrt(launchVelocityY * launchVelocityY + 2 * gravity * distanceToFloor)
    ) / gravity;
    // Spread consecutive landing points farther apart to encourage dashing,
    // but keep every new target within one dash of Robert's current position.
    // Dash travel is about 189 px (860 px/s for 0.22 s); use a 180 px limit
    // to leave a small safety margin for the catch hitbox.
    const playerCenter = player.x + player.width / 2;
    const previousTarget = lastEggTargetX ?? playerCenter;
    const mapMin = 35;
    const mapMax = WIDTH - width - 35;
    const dashReach = 180;
    const targetSpacing = 420;
    const minTargetX = Math.max(mapMin, playerCenter - dashReach, previousTarget - targetSpacing);
    const maxTargetX = Math.min(mapMax, playerCenter + dashReach, previousTarget + targetSpacing);

    // If Robert has moved far away since the previous throw, prioritize a
    // reachable target rather than creating an impossible catch.
    const targetX = minTargetX <= maxTargetX
      ? minTargetX + Math.random() * (maxTargetX - minTargetX)
      : Math.max(mapMin, Math.min(mapMax,
          playerCenter + (Math.random() * 2 - 1) * dashReach
        ));
    lastEggTargetX = targetX;

    eggs.push({
      x: startX,
      y: startY,
      width,
      height,
      velocityX: (targetX - startX) / flightTime,
      velocityY: launchVelocityY,
      gravity,
      rotationFrame: 0,
      animationTimer: 0,
      broken: false,
      breakFrame: 0,
      breakTimer: 0
    });
  }

  function spawnBananaFromHand(side) {
    const width = 88;
    const height = 92;
    const handOffsetX = side === 'left' ? 0.18 : 0.82;
    const startX = missa.x + missa.width * handOffsetX - width * 0.5;
    const startY = missa.y + missa.height * 0.35 - height * 0.5;
    const gravity = 90;
    const launchVelocityY = -300;
    const floorY = HEIGHT - 24;
    const distanceToFloor = floorY - startY - height;
    const flightTime = (-launchVelocityY + Math.sqrt(launchVelocityY * launchVelocityY + 2 * gravity * distanceToFloor)) / gravity;
    const playerCenter = player.x + player.width / 2;
    const previousTarget = lastEggTargetX ?? playerCenter;
    const mapMin = 35;
    const mapMax = WIDTH - width - 35;
    const dashReach = 180;
    const targetSpacing = 420;
    const minTargetX = Math.max(mapMin, playerCenter - dashReach, previousTarget - targetSpacing);
    const maxTargetX = Math.min(mapMax, playerCenter + dashReach, previousTarget + targetSpacing);
    const targetX = minTargetX <= maxTargetX
      ? minTargetX + Math.random() * (maxTargetX - minTargetX)
      : Math.max(mapMin, Math.min(mapMax, playerCenter + (Math.random() * 2 - 1) * dashReach));
    lastEggTargetX = targetX;

    bananas.push({
      x: startX, y: startY, width, height,
      velocityX: (targetX - startX) / flightTime,
      velocityY: launchVelocityY, gravity,
      frame: 0, animationTimer: 0,
      onFloor: false, hitPlayer: false
    });
  }

  function spawnStarPaddleFromHand(side) {
    const width = 72;
    const height = 88;
    const handOffsetX = side === 'left' ? 0.18 : 0.82;
    const startX = missa.x + missa.width * handOffsetX - width * 0.5;
    const startY = missa.y + missa.height * 0.35 - height * 0.5;
    const gravity = 90;
    const launchVelocityY = -300;
    const floorY = HEIGHT - 24;
    const distanceToFloor = floorY - startY - height;
    const flightTime = (-launchVelocityY + Math.sqrt(launchVelocityY * launchVelocityY + 2 * gravity * distanceToFloor)) / gravity;
    const playerCenter = player.x + player.width / 2;
    const previousTarget = lastEggTargetX ?? playerCenter;
    const mapMin = 35;
    const mapMax = WIDTH - width - 35;
    const dashReach = 180;
    const targetSpacing = 420;
    const minTargetX = Math.max(mapMin, playerCenter - dashReach, previousTarget - targetSpacing);
    const maxTargetX = Math.min(mapMax, playerCenter + dashReach, previousTarget + targetSpacing);
    const targetX = minTargetX <= maxTargetX
      ? minTargetX + Math.random() * (maxTargetX - minTargetX)
      : Math.max(mapMin, Math.min(mapMax, playerCenter + (Math.random() * 2 - 1) * dashReach));
    lastEggTargetX = targetX;
    starPaddles.push({
      x: startX, y: startY, width, height,
      velocityX: (targetX - startX) / flightTime,
      velocityY: launchVelocityY, gravity,
      frame: 0, animationTimer: 0, onFloor: false
    });
  }

  function triggerSlip() {
    if (player.slipTimer > 0) return;
    // Five complete slip/recovery poses at 0.12 s each.
    player.slipTimer = 0.60;
    player.dashTimer = 0;
    player.velocityX = 0;
    player.dashCooldown = Math.max(player.dashCooldown, 0.45);
    setRobotState('slip');
  }

  // The throw interval gradually decreases during the first four minutes.
  // After that, it stays at its minimum so the difficulty has a clear ceiling.
  function getThrowDelay() {
    const rampDuration = 90;
    const progress = Math.min(gameElapsedTime / rampDuration, 1);
    const random = Math.random();
    const initialMin = 0.9;
    const initialMax = 1.4;
    const finalMin = 0.25;
    const finalMax = 0.4;
    const minDelay = initialMin + (finalMin - initialMin) * progress;
    const maxDelay = initialMax + (finalMax - initialMax) * progress;
    return minDelay + random * (maxDelay - minDelay);
  }

  function updateMissa(dt) {
    if (missa.throwing) {
      missa.animationTimer += dt;

      if (missa.animationTimer >= 0.12) {
        missa.animationTimer -= 0.12;
        missa.frameIndex++;

        // Release the egg only when the throwing animation reaches its raised-hand pose.
        if (missa.frameIndex === 3) {
          // Each throw has a 20% banana chance. After four eggs in a row,
          // force a banana so at least one appears in every five throws.
          throwsSinceStarPaddle++;
          if (throwsSinceStarPaddle >= 50) {
            spawnStarPaddleFromHand(missa.nextThrowSide);
            throwsSinceStarPaddle = 0;
          } else {
          const throwBanana = throwsSinceBanana >= 4 || Math.random() < 0.20;
          if (throwBanana) {
            spawnBananaFromHand(missa.nextThrowSide);
            throwsSinceBanana = 0;
          } else {
            spawnEggFromHand(missa.nextThrowSide);
            throwsSinceBanana++;
          }
          }
          missa.nextThrowSide = missa.nextThrowSide === 'right' ? 'left' : 'right';
        }
      }

      if (missa.frameIndex >= 4) {
        missa.throwing = false;
        missa.frameIndex = 0;
        missa.animationTimer = 0;
      }
    } else {
      missa.nextThrow -= dt;
      missa.animationTimer += dt;

      if (missa.animationTimer >= 0.28) {
        missa.animationTimer -= 0.28;
        missa.frameIndex = (missa.frameIndex + 1) % 4;
      }

      if (missa.nextThrow <= 0) {
        missa.throwing = true;
        missa.animationTimer = 0;
        missa.frameIndex = 0;
        // The pause gets shorter as the run progresses, then remains capped.
        missa.nextThrow = getThrowDelay();
      }
    }
  }

  function overlaps(a, b) {
    return a.x < b.x + b.width &&
      a.x + a.width > b.x &&
      a.y < b.y + b.height &&
      a.y + a.height > b.y;
  }

  function updateEggs(dt) {
    const floorY = HEIGHT - 24;
    // Shrink the upper edge of Robert's catch hitbox downward so an egg
    // must visibly reach his body before it is collected.
    const playerHitbox = {
      x: player.x + 18,
      y: player.y + 34,
      width: player.width - 36,
      height: player.height - 42
    };

    for (let i = eggs.length - 1; i >= 0; i--) {
      const egg = eggs[i];

      if (egg.broken) {
        egg.breakTimer += dt;
        if (egg.breakTimer >= 0.13) {
          egg.breakTimer -= 0.13;
          egg.breakFrame = Math.min(egg.breakFrame + 1, 2);
        }
        continue;
      }

      egg.velocityY += egg.gravity * dt;
      egg.x += egg.velocityX * dt;
      egg.y += egg.velocityY * dt;

      egg.animationTimer += dt;
      if (egg.animationTimer >= 0.09) {
        egg.animationTimer -= 0.09;
        egg.rotationFrame = (egg.rotationFrame + 1) % 4;
      }

      const eggHitbox = {
        x: egg.x + 13,
        y: egg.y + 12,
        width: egg.width - 26,
        height: egg.height - 24
      };

      // Catch the egg before checking whether it hits the floor.
      if (overlaps(playerHitbox, eggHitbox)) {
        eggs.splice(i, 1);
        eggsCaught++;
        if (eggsCaught % 100 === 0) {
          elephantCelebrationTimer = 5;
          elephantAnimationTimer = 0;
          elephantFrame = 0;
        }
        continue;
      }

      if (egg.y + egg.height >= floorY) {
        egg.y = floorY - egg.height;
        egg.broken = true;
        egg.breakFrame = 0;
        egg.breakTimer = 0;
        egg.velocityX = 0;
        egg.velocityY = 0;
        eggsMissed++;
        if (eggsMissed >= 5) gameOver = true;
      }
    }
  }

  function updateBananas(dt) {
    const floorY = HEIGHT - 24;
    const playerHitbox = {
      x: player.x + 18, y: player.y + 34,
      width: player.width - 36, height: player.height - 42
    };

    for (let i = bananas.length - 1; i >= 0; i--) {
      const banana = bananas[i];
      if (!banana.onFloor) {
        banana.velocityY += banana.gravity * dt;
        banana.x += banana.velocityX * dt;
        banana.y += banana.velocityY * dt;
        banana.animationTimer += dt;
        if (banana.animationTimer >= 0.10) {
          banana.animationTimer -= 0.10;
          banana.frame = (banana.frame + 1) % 4;
        }
      } else {
        banana.animationTimer += dt;
        if (banana.animationTimer >= 0.16) {
          banana.animationTimer -= 0.16;
          banana.frame = 4 + ((banana.frame - 4 + 1) % 4);
        }
      }

      const hitbox = {
        x: banana.x + 10, y: banana.y + 12,
        width: banana.width - 20, height: banana.height - 18
      };
      if (overlaps(playerHitbox, hitbox)) {
        // Star-paddle power removes any banana touched, in the air or on the floor.
        if (player.invincibleTimer > 0) {
          bananas.splice(i, 1);
          continue;
        }

        // A dash clears a banana that has already landed without slipping.
        if (banana.onFloor && player.dashTimer > 0) {
          bananas.splice(i, 1);
          continue;
        }

        // Any actual slip consumes the banana, whether it was airborne
        // or already on the floor, so it cannot trigger repeatedly.
        if (!banana.hitPlayer) {
          banana.hitPlayer = true;
          triggerSlip();
          bananas.splice(i, 1);
          continue;
        }
      } else {
        banana.hitPlayer = false;
      }

      if (!banana.onFloor && banana.y + banana.height >= floorY) {
        banana.y = floorY - banana.height;
        banana.velocityX = 0;
        banana.velocityY = 0;
        banana.onFloor = true;
        banana.frame = 4;
        banana.animationTimer = 0;
      }
    }
  }

  function updateStarPaddles(dt) {
    const floorY = HEIGHT - 24;
    const playerHitbox = {
      x: player.x + 18, y: player.y + 34,
      width: player.width - 36, height: player.height - 42
    };
    for (let i = starPaddles.length - 1; i >= 0; i--) {
      const star = starPaddles[i];
      if (!star.onFloor) {
        star.velocityY += star.gravity * dt;
        star.x += star.velocityX * dt;
        star.y += star.velocityY * dt;
        star.animationTimer += dt;
        if (star.animationTimer >= 0.10) {
          star.animationTimer -= 0.10;
          star.frame = (star.frame + 1) % 4;
        }
      } else {
        star.animationTimer += dt;
        if (star.animationTimer >= 0.16) {
          star.animationTimer -= 0.16;
          star.frame = 4 + ((star.frame - 4 + 1) % 4);
        }
      }
      const hitbox = {
        x: star.x + 8, y: star.y + 8,
        width: star.width - 16, height: star.height - 16
      };
      if (overlaps(playerHitbox, hitbox)) {
        player.invincibleTimer = 10;
        player.invinciblePulse = 0;
        starPaddles.splice(i, 1);
        continue;
      }
      if (!star.onFloor && star.y + star.height >= floorY) {
        star.y = floorY - star.height;
        star.velocityX = 0;
        star.velocityY = 0;
        star.onFloor = true;
        star.frame = 4;
        star.animationTimer = 0;
      }
    }
  }

  function update(dt) {
    if (gameOver || isPaused) return;
    gameElapsedTime += dt;
    if (elephantCelebrationTimer > 0) {
      elephantCelebrationTimer = Math.max(0, elephantCelebrationTimer - dt);
      elephantAnimationTimer += dt;
      if (elephantAnimationTimer >= 0.07) {
        elephantAnimationTimer -= 0.07;
        elephantFrame = 1 - elephantFrame;
      }
    }
    player.invincibleTimer = Math.max(0, player.invincibleTimer - dt);
    if (player.invincibleTimer > 0) player.invinciblePulse += dt;
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    const input = horizontalInput();

    if (player.slipTimer > 0) {
      player.slipTimer = Math.max(0, player.slipTimer - dt);
      player.velocityX = 0;
      setRobotState('slip');
      if (player.slipTimer === 0) {
        setRobotState(input !== 0 ? 'run' : 'idle');
      }
    } else if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      player.velocityX = player.dashDirection * 860;
      setRobotState('dash');

      if (player.dashTimer === 0) {
        player.velocityX = 0;
        setRobotState(input !== 0 ? 'run' : 'idle');
      }
    } else if (input !== 0) {
      player.facing = input;
      player.velocityX = input * 320;
      setRobotState('run');
    } else {
      player.velocityX = 0;
      setRobotState('idle');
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

    const animation = robotAnimations[player.state];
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

    updateMissa(dt);
    updateEggs(dt);
    updateStarPaddles(dt);
    updateBananas(dt);
  }

  function drawSheetFrame(sheet, frame, columns, x, y, width, height) {
    const frameWidth = sheet.width / columns;
    const frameHeight = sheet.height / 2;
    const sx = (frame % columns) * frameWidth;
    const sy = Math.floor(frame / columns) * frameHeight;

    ctx.drawImage(
      sheet,
      sx, sy, frameWidth, frameHeight,
      x, y, width, height
    );
  }

  function drawMissa() {
    const frame = missa.throwing ? 4 + Math.min(missa.frameIndex, 3) : missa.frameIndex;
    drawSheetFrame(missaSheet, frame, FOUR_COLUMNS, missa.x, missa.y, missa.width, missa.height);
  }

  function drawStarPaddles() {
    for (const star of starPaddles) {
      drawSheetFrame(starPaddleSheet, star.frame, FOUR_COLUMNS, star.x, star.y, star.width, star.height);
    }
  }

  function drawBananas() {
    for (const banana of bananas) {
      drawSheetFrame(bananaSheet, banana.frame, FOUR_COLUMNS, banana.x, banana.y, banana.width, banana.height);
    }
  }

  function drawEggs() {
    for (const egg of eggs) {
      if (egg.broken) {
        // Frames 5, 6 and 7 show the shell cracking and the egg breaking.
        drawSheetFrame(eggSheet, 5 + egg.breakFrame, FOUR_COLUMNS, egg.x, egg.y, egg.width, egg.height);
      } else {
        // The four top-row frames rotate while the egg is in the air.
        drawSheetFrame(eggSheet, egg.rotationFrame, FOUR_COLUMNS, egg.x, egg.y, egg.width, egg.height);
      }
    }
  }

  // The slip poses occupy custom-width areas in the bottom row, not six equal cells.
  // Cropping them as a regular 6-column sheet cuts the robot into pieces.
  const slipSourceFrames = [
    { x: 0, y: 680, width: 300, height: 290 },
    { x: 280, y: 700, width: 330, height: 270 },
    { x: 610, y: 735, width: 360, height: 235 },
    { x: 950, y: 720, width: 320, height: 250 },
    { x: 1270, y: 690, width: 266, height: 280 }
  ];

  function drawPlayer() {
    if (player.state === 'slip') {
      const source = slipSourceFrames[player.frameIndex] ?? slipSourceFrames[0];
      const scale = player.height / ROBOT_FRAME_HEIGHT;
      const drawWidth = source.width * scale;
      const drawHeight = source.height * scale;
      const drawX = player.x + (player.width - drawWidth) / 2;
      const drawY = player.y + player.height - drawHeight;

      ctx.save();
      if (player.invincibleTimer > 0) {
        const glow = 0.65 + 0.35 * Math.sin(player.invinciblePulse * 15);
        ctx.shadowColor = '#fff36b';
        ctx.shadowBlur = 18 + glow * 18;
        ctx.globalAlpha = 0.78 + glow * 0.22;
      }
      if (player.facing < 0) {
        ctx.translate(player.x + player.width / 2, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(
          robotSheet,
          source.x, source.y, source.width, source.height,
          -drawWidth / 2, drawY, drawWidth, drawHeight
        );
      } else {
        ctx.drawImage(
          robotSheet,
          source.x, source.y, source.width, source.height,
          drawX, drawY, drawWidth, drawHeight
        );
      }
      ctx.restore();
      return;
    }

    const animation = robotAnimations[player.state];
    const frame = animation.frames[player.frameIndex] ?? animation.frames[0];
    const sx = (frame % ROBOT_COLUMNS) * ROBOT_FRAME_WIDTH;
    const sy = Math.floor(frame / ROBOT_COLUMNS) * ROBOT_FRAME_HEIGHT;

    ctx.save();
    if (player.invincibleTimer > 0) {
      const glow = 0.65 + 0.35 * Math.sin(player.invinciblePulse * 15);
      ctx.shadowColor = '#fff36b';
      ctx.shadowBlur = 18 + glow * 18;
      ctx.globalAlpha = 0.78 + glow * 0.22;
    }
    if (player.facing < 0) {
      ctx.translate(player.x + player.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(
        robotSheet,
        sx, sy, ROBOT_FRAME_WIDTH, ROBOT_FRAME_HEIGHT,
        0, player.y, player.width, player.height
      );
    } else {
      ctx.drawImage(
        robotSheet,
        sx, sy, ROBOT_FRAME_WIDTH, ROBOT_FRAME_HEIGHT,
        player.x, player.y, player.width, player.height
      );
    }
    ctx.restore();
  }

  function drawElephantCelebration() {
    if (elephantCelebrationTimer <= 0) return;
    // ELEPHANT.png contains two square frames side by side: normal and sparkling.
    const frameSize = elephantSheet.height;
    const displaySize = 180;
    const sx = elephantFrame * frameSize;
    const textFrameHeight = elephantTextSheet.height / 2;
    const textWidth = 380;
    const textHeight = textWidth * textFrameHeight / elephantTextSheet.width;
    ctx.save();
    // The title sheet has two horizontal frames stacked vertically.
    ctx.drawImage(
      elephantTextSheet,
      0, elephantFrame * textFrameHeight,
      elephantTextSheet.width, textFrameHeight,
      (WIDTH - textWidth) / 2, 35,
      textWidth, textHeight
    );
    ctx.drawImage(
      elephantSheet,
      sx, 0, frameSize, frameSize,
      (WIDTH - displaySize) / 2,
      105,
      displaySize, displaySize
    );
    ctx.restore();
  }

  function drawHUD() {
    ctx.save();
    ctx.fillStyle = '#171820dd';
    ctx.fillRect(18, 18, 210, 78);
    ctx.strokeStyle = '#f5a33b';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, 210, 78);
    ctx.fillStyle = '#fff0d5';
    ctx.font = '22px monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('HUEVOS: ' + eggsCaught, 30, 39);
    ctx.fillText('PERDIDOS: ' + eggsMissed + '/5', 30, 78);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);

    // Draw the thrower behind the eggs and Robert.
    drawMissa();
    drawEggs();
    drawStarPaddles();
    drawBananas();
    drawPlayer();
    drawElephantCelebration();
    drawHUD();
    if (isPaused || gameOver) {
      ctx.save();
      ctx.fillStyle = '#10121bd9';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff0d5';
      ctx.font = '32px monospace';
      ctx.fillText(gameOver ? '¡HAS PERDIDO!' : 'PAUSA', WIDTH / 2, HEIGHT / 2 - 12);
      ctx.font = '18px monospace';
      ctx.fillText(gameOver ? 'Pulsa REINICIAR para volver a jugar' : 'Pulsa CONTINUAR para seguir', WIDTH / 2, HEIGHT / 2 + 30);
      ctx.restore();
    }
  }

  function loop(timestamp) {
    const dt = Math.min((timestamp - (previousTime || timestamp)) / 1000, 0.04);
    previousTime = timestamp;
    if (!isPaused && !gameOver) update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function restartGame() {
    eggs.length = 0;
    bananas.length = 0;
    starPaddles.length = 0;
    throwsSinceStarPaddle = 0;
    lastEggTargetX = null;
    throwsSinceBanana = 0;
    eggsCaught = 0;
    eggsMissed = 0;
    elephantCelebrationTimer = 0;
    elephantAnimationTimer = 0;
    elephantFrame = 0;
    gameElapsedTime = 0;
    isPaused = false;
    gameOver = false;
    player.x = WIDTH / 2 - 56;
    player.velocityX = 0;
    player.facing = 1;
    player.state = 'idle';
    player.dashDirection = 1;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.animationTimer = 0;
    player.frameIndex = 0;
    player.slipTimer = 0;
    player.invincibleTimer = 0;
    player.invinciblePulse = 0;
    missa.throwing = false;
    missa.animationTimer = 0;
    missa.frameIndex = 0;
    missa.nextThrow = 1.4;
    missa.nextThrowSide = 'right';
    keys.clear();
    pauseButton.textContent = 'PAUSAR';
    previousTime = 0;
  }

  pauseButton.addEventListener('click', () => {
    if (gameOver) return;
    isPaused = !isPaused;
    pauseButton.textContent = isPaused ? 'CONTINUAR' : 'PAUSAR';
    keys.clear();
  });
  restartButton.addEventListener('click', restartGame);

  document.addEventListener('keydown', event => {
    if (isPaused || gameOver) return;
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