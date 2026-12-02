const gameArea = document.querySelector('.game-area');
const basket = document.getElementById('basket');
const scoreElement = document.getElementById('score');
const missesElement = document.getElementById('misses');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayMessage = document.getElementById('overlay-message');
const startButton = document.getElementById('start-button');

const fruitTypes = ['🍎', '🍊', '🍐', '🍓', '🍇', '🍌', '🍉', '🍒'];
const keys = { ArrowLeft: false, ArrowRight: false };
let basketX = 0;
let score = 0;
let misses = 0;
let fruits = [];
let running = false;
let lastTime = 0;
let spawnTimer = 0;
let animationId = null;
let speed = 180;

function setBasketPosition() {
  const max = gameArea.clientWidth - basket.offsetWidth;
  basketX = Math.max(0, Math.min(max, basketX));
  basket.style.left = `${basketX}px`;
  basket.style.transform = 'none';
}

function resetGame() {
  fruits.forEach(fruit => fruit.element.remove());
  fruits = [];
  score = 0;
  misses = 0;
  speed = 180;
  spawnTimer = 0;
  scoreElement.textContent = score;
  missesElement.textContent = `${misses} / 10`;
  basketX = (gameArea.clientWidth - basket.offsetWidth) / 2;
  setBasketPosition();
}

function spawnFruit() {
  const element = document.createElement('div');
  element.className = 'fruit';
  element.textContent = fruitTypes[Math.floor(Math.random() * fruitTypes.length)];
  const x = Math.random() * (gameArea.clientWidth - 38);
  element.style.left = `${x}px`;
  gameArea.appendChild(element);
  fruits.push({ element, x, y: -45, size: 34 });
}

function endGame() {
  running = false;
  cancelAnimationFrame(animationId);
  overlayTitle.textContent = '¡Fin de la partida!';
  overlayMessage.textContent = `Has atrapado ${score} fruta${score === 1 ? '' : 's'}. ¡Inténtalo de nuevo y supera tu récord!`;
  startButton.textContent = 'Volver a jugar';
  overlay.classList.remove('hidden');
}

function update(timestamp) {
  if (!running) return;
  const delta = Math.min((timestamp - lastTime) / 1000 || 0, 0.04);
  lastTime = timestamp;

  if (keys.ArrowLeft) basketX -= 360 * delta;
  if (keys.ArrowRight) basketX += 360 * delta;
  setBasketPosition();

  spawnTimer += delta;
  const spawnInterval = Math.max(0.48, 1.05 - score * 0.012);
  if (spawnTimer >= spawnInterval) {
    spawnFruit();
    spawnTimer = 0;
  }

  const basketRect = {
    left: basketX + 5,
    right: basketX + basket.offsetWidth - 5,
    top: gameArea.clientHeight - basket.offsetHeight - 22,
    bottom: gameArea.clientHeight - 18
  };

  fruits = fruits.filter(fruit => {
    fruit.y += speed * delta;
    fruit.element.style.top = `${fruit.y}px`;

    const fruitLeft = fruit.x + 5;
    const fruitRight = fruit.x + fruit.size - 5;
    const fruitBottom = fruit.y + fruit.size;
    const caught = fruitRight > basketRect.left &&
      fruitLeft < basketRect.right &&
      fruitBottom >= basketRect.top &&
      fruit.y < basketRect.bottom;

    if (caught) {
      fruit.element.remove();
      score++;
      scoreElement.textContent = score;
      speed = Math.min(330, 180 + score * 3);
      return false;
    }

    if (fruit.y > gameArea.clientHeight) {
      fruit.element.remove();
      misses++;
      missesElement.textContent = `${misses} / 10`;
      if (misses >= 10) {
        endGame();
      }
      return false;
    }
    return true;
  });

  if (running) animationId = requestAnimationFrame(update);
}

function startGame() {
  resetGame();
  overlay.classList.add('hidden');
  running = true;
  lastTime = 0;
  animationId = requestAnimationFrame(update);
}

document.addEventListener('keydown', event => {
  if (event.key in keys) {
    event.preventDefault();
    keys[event.key] = true;
  }
});
document.addEventListener('keyup', event => {
  if (event.key in keys) keys[event.key] = false;
});
window.addEventListener('blur', () => {
  keys.ArrowLeft = false;
  keys.ArrowRight = false;
});
window.addEventListener('resize', () => {
  if (!running) {
    basketX = (gameArea.clientWidth - basket.offsetWidth) / 2;
    setBasketPosition();
  } else {
    setBasketPosition();
  }
});
startButton.addEventListener('click', startGame);

basketX = (gameArea.clientWidth - basket.offsetWidth) / 2;
setBasketPosition();
