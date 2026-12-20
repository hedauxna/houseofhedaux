const WIDTH = 360;
const HEIGHT = 620;
const BALL_RADIUS = 6;
const SPEED = 270;
const PADDLE_WIDTH = 90;
const PADDLE_HEIGHT = 12;
const PADDLE_Y = 586;
const BRICK_WIDTH = 48;
const BRICK_HEIGHT = 20;
const BRICK_GAP = 7;
const BRICK_LEFT = 18.5;
const BRICK_TOP = 23;
const BRICK_CAPACITY = 30;
const BRICK_HEALTH = 5;
const BALL_DAMAGE = 2;
const SPAWN_INTERVAL = 5;
const SPAWN_ANIMATION = 0.3;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class BreakfinityGame {
  constructor() {
    this.reset();
  }

  reset() {
    this.paddleX = (WIDTH - PADDLE_WIDTH) / 2;
    this.bricks = [];
    this.particles = [];
    this.damage = 0;
    this.currency = 0;
    this.spawnTimer = 0;
    this.runStarted = false;
    this.state = "ready";
    this.parkBall();
    for (let index = 0; index < 12; index++) this.addBrick(index, false);
  }

  addBrick(index, animate = true) {
    this.bricks.push({
      index,
      x: BRICK_LEFT + (index % 6) * (BRICK_WIDTH + BRICK_GAP),
      y: BRICK_TOP + Math.floor(index / 6) * (BRICK_HEIGHT + BRICK_GAP),
      maxHealth: BRICK_HEALTH,
      health: BRICK_HEALTH,
      spawnAge: animate ? 0 : SPAWN_ANIMATION
    });
  }

  spawnBrick() {
    const occupied = new Set(this.bricks.map(brick => brick.index));
    const available = [];
    for (let index = 0; index < BRICK_CAPACITY; index++) {
      if (occupied.has(index)) continue;
      const x = BRICK_LEFT + (index % 6) * (BRICK_WIDTH + BRICK_GAP);
      const y = BRICK_TOP + Math.floor(index / 6) * (BRICK_HEIGHT + BRICK_GAP);
      if (this.ball.x + BALL_RADIUS >= x && this.ball.x - BALL_RADIUS <= x + BRICK_WIDTH &&
          this.ball.y + BALL_RADIUS >= y && this.ball.y - BALL_RADIUS <= y + BRICK_HEIGHT) continue;
      available.push(index);
    }
    if (!available.length) return false;
    this.addBrick(available[Math.floor(Math.random() * available.length)]);
    return true;
  }

  destroyBrick(brick) {
    this.bricks.splice(this.bricks.indexOf(brick), 1);
    this.currency++;
    for (let index = 0; index < 6; index++) {
      const angle = index * Math.PI / 3;
      this.particles.push({
        x: brick.x + BRICK_WIDTH / 2,
        y: brick.y + BRICK_HEIGHT / 2,
        vx: Math.cos(angle) * 55,
        vy: Math.sin(angle) * 55,
        life: 0.35
      });
    }
    if (this.bricks.length === 0) this.spawnBrick();
  }

  parkBall() {
    this.ball = { x: this.paddleX + PADDLE_WIDTH / 2, y: PADDLE_Y - BALL_RADIUS, vx: SPEED * 0.45, vy: -SPEED * Math.sqrt(1 - 0.45 ** 2) };
  }

  movePaddle(x) {
    this.paddleX = clamp(x, 0, WIDTH - PADDLE_WIDTH);
    if (this.state === "ready") this.parkBall();
  }

  launch() {
    if (this.state === "ready") {
      this.state = "playing";
      this.runStarted = true;
    }
  }

  update(dt, elapsed = dt) {
    if (this.runStarted) {
      this.spawnTimer += elapsed;
      const attempts = Math.floor(this.spawnTimer / SPAWN_INTERVAL);
      this.spawnTimer -= attempts * SPAWN_INTERVAL;
      for (let index = 0; index < attempts; index++) {
        if (!this.spawnBrick()) break;
      }
    }
    for (const brick of this.bricks) brick.spawnAge = Math.min(SPAWN_ANIMATION, brick.spawnAge + dt);
    for (const particle of this.particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
    }
    this.particles = this.particles.filter(particle => particle.life > 0);
    if (this.state !== "playing") return;
    const steps = Math.max(1, Math.ceil(SPEED * dt / (BALL_RADIUS / 2)));
    const step = dt / steps;
    for (let i = 0; i < steps && this.state === "playing"; i++) {
      const ball = this.ball;
      const previousX = ball.x;
      const previousY = ball.y;
      ball.x += ball.vx * step;
      ball.y += ball.vy * step;
      if (ball.x < BALL_RADIUS) { ball.x = BALL_RADIUS; ball.vx = Math.abs(ball.vx); }
      if (ball.x > WIDTH - BALL_RADIUS) { ball.x = WIDTH - BALL_RADIUS; ball.vx = -Math.abs(ball.vx); }
      if (ball.y < BALL_RADIUS) { ball.y = BALL_RADIUS; ball.vy = Math.abs(ball.vy); }

      if (ball.vy > 0 && previousY + BALL_RADIUS <= PADDLE_Y &&
          ball.y + BALL_RADIUS >= PADDLE_Y && ball.x + BALL_RADIUS >= this.paddleX &&
          ball.x - BALL_RADIUS <= this.paddleX + PADDLE_WIDTH) {
        const offset = clamp((ball.x - (this.paddleX + PADDLE_WIDTH / 2)) / (PADDLE_WIDTH / 2), -1, 1);
        const angle = offset * Math.PI / 3;
        ball.vx = SPEED * Math.sin(angle);
        ball.vy = -SPEED * Math.cos(angle);
        ball.y = PADDLE_Y - BALL_RADIUS;
      }

      for (const brick of this.bricks) {
        if (ball.x + BALL_RADIUS < brick.x || ball.x - BALL_RADIUS > brick.x + BRICK_WIDTH ||
            ball.y + BALL_RADIUS < brick.y || ball.y - BALL_RADIUS > brick.y + BRICK_HEIGHT) continue;
        const damage = Math.min(BALL_DAMAGE, brick.health);
        brick.health -= damage;
        this.damage += damage;
        if (brick.health === 0) this.destroyBrick(brick);
        if (previousY + BALL_RADIUS <= brick.y || previousY - BALL_RADIUS >= brick.y + BRICK_HEIGHT) {
          ball.vy = -ball.vy;
          ball.y = previousY;
        } else if (previousX + BALL_RADIUS <= brick.x || previousX - BALL_RADIUS >= brick.x + BRICK_WIDTH) {
          ball.vx = -ball.vx;
          ball.x = previousX;
        } else {
          ball.vy = -ball.vy;
          ball.y = previousY;
        }
        break;
      }
      if (ball.y - BALL_RADIUS > HEIGHT) {
        this.state = "ready";
        this.parkBall();
      }
    }
  }
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fill();
}

function render(ctx, game, time) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const background = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  background.addColorStop(0, "#102a42");
  background.addColorStop(0.55, "#091a2c");
  background.addColorStop(1, "#071421");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (const brick of game.bricks) {
    const scale = 0.8 + 0.2 * Math.min(1, brick.spawnAge / SPAWN_ANIMATION);
    ctx.save();
    ctx.globalAlpha = Math.min(1, brick.spawnAge / SPAWN_ANIMATION);
    ctx.translate(brick.x + BRICK_WIDTH / 2, brick.y + BRICK_HEIGHT / 2);
    ctx.scale(scale, scale);
    if (brick.health <= 1) ctx.globalAlpha *= 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(time / 180));
    ctx.fillStyle = brick.health === brick.maxHealth ? "#b92f40" : "#8e2635";
    roundedRect(ctx, -BRICK_WIDTH / 2, -BRICK_HEIGHT / 2, BRICK_WIDTH, BRICK_HEIGHT, 4);
    ctx.fillStyle = brick.health === brick.maxHealth ? "#ed6970" : "#c84c59";
    ctx.fillRect(-BRICK_WIDTH / 2 + 5, -BRICK_HEIGHT / 2 + 3, BRICK_WIDTH - 10, 2);
    ctx.restore();
  }
  for (const particle of game.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / 0.35, 0, 1);
    ctx.fillStyle = "#ed6970";
    ctx.fillRect(particle.x - 2, particle.y - 2, 4, 4);
    ctx.restore();
  }
  ctx.save();
  ctx.shadowBlur = 17;
  ctx.shadowColor = "#37bfff";
  ctx.fillStyle = "#5ed1ff";
  roundedRect(ctx, game.paddleX, PADDLE_Y, PADDLE_WIDTH, PADDLE_HEIGHT, 6);
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(game.ball.x, game.ball.y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function mount() {
  const game = new BreakfinityGame();
  const canvas = document.querySelector("#arena");
  const ctx = canvas.getContext("2d");
  const controls = document.querySelector("#controls");
  const message = document.querySelector("#message");
  const reset = document.querySelector(".reset-button");
  const score = document.querySelector("#score");
  const damage = document.querySelector("#damage");
  const currency = document.querySelector("#currency");
  const keys = new Set();
  let pointer = null;
  let previousTime = null;
  let shownState = "";
  let shownDamage = -1;
  let shownCurrency = -1;

  function resetGame() {
    game.reset();
  }
  reset.hidden = !new URLSearchParams(location.search).has("breakfinityDebug");
  reset.addEventListener("click", resetGame);

  canvas.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return;
    const rect = canvas.getBoundingClientRect();
    game.movePaddle((event.clientX - rect.left) * WIDTH / rect.width - PADDLE_WIDTH / 2);
  });
  canvas.addEventListener("click", () => game.launch());
  controls.addEventListener("pointerdown", event => {
    if (pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, startX: event.clientX };
    controls.setPointerCapture(event.pointerId);
  });
  controls.addEventListener("pointermove", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    game.movePaddle(game.paddleX + (event.clientX - pointer.x) * WIDTH / canvas.getBoundingClientRect().width);
    pointer.x = event.clientX;
  });
  controls.addEventListener("pointerup", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (Math.abs(event.clientX - pointer.startX) < 10) game.launch();
    pointer = null;
  });
  controls.addEventListener("pointercancel", () => { pointer = null; });
  window.addEventListener("keydown", event => {
    if (event.key === " " && event.target instanceof HTMLButtonElement) return;
    if (["ArrowLeft", "ArrowRight", "a", "d", "A", "D", " "].includes(event.key)) {
      event.preventDefault();
      keys.add(event.key.toLowerCase());
      if (event.key === " ") game.launch();
    }
  });
  window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());
  document.addEventListener("visibilitychange", () => { previousTime = null; keys.clear(); });

  function frame(time) {
    if (document.hidden) {
      previousTime = null;
      requestAnimationFrame(frame);
      return;
    }
    const elapsed = previousTime === null ? 0 : (time - previousTime) / 1000;
    const dt = Math.min(elapsed, 0.05);
    previousTime = time;
    const direction = Number(keys.has("arrowright") || keys.has("d")) - Number(keys.has("arrowleft") || keys.has("a"));
    if (direction) game.movePaddle(game.paddleX + direction * 360 * dt);
    game.update(dt, elapsed);
    if (shownState !== game.state) {
      shownState = game.state;
      message.hidden = game.state === "playing";
    }
    if (shownDamage !== game.damage) {
      shownDamage = game.damage;
      score.textContent = game.damage;
      damage.textContent = game.damage;
    }
    if (shownCurrency !== game.currency) {
      shownCurrency = game.currency;
      currency.textContent = game.currency;
    }
    render(ctx, game, time);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

mount();
