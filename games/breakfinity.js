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
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class BreakfinityGame {
  constructor() {
    this.reset();
  }

  reset() {
    this.paddleX = (WIDTH - PADDLE_WIDTH) / 2;
    this.bricks = Array.from({ length: 30 }, (_, index) => ({
      x: BRICK_LEFT + (index % 6) * (BRICK_WIDTH + BRICK_GAP),
      y: BRICK_TOP + Math.floor(index / 6) * (BRICK_HEIGHT + BRICK_GAP),
      alive: true
    }));
    this.state = "ready";
    this.parkBall();
  }

  parkBall() {
    this.ball = { x: this.paddleX + PADDLE_WIDTH / 2, y: PADDLE_Y - BALL_RADIUS, vx: SPEED * 0.45, vy: -SPEED * Math.sqrt(1 - 0.45 ** 2) };
  }

  movePaddle(x) {
    this.paddleX = clamp(x, 0, WIDTH - PADDLE_WIDTH);
    if (this.state === "ready") this.parkBall();
  }

  launch() {
    if (this.state === "ready") this.state = "playing";
  }

  update(dt) {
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
        if (!brick.alive || ball.x + BALL_RADIUS < brick.x || ball.x - BALL_RADIUS > brick.x + BRICK_WIDTH ||
            ball.y + BALL_RADIUS < brick.y || ball.y - BALL_RADIUS > brick.y + BRICK_HEIGHT) continue;
        brick.alive = false;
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
        if (this.bricks.every(item => !item.alive)) this.state = "cleared";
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

function render(ctx, game) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const background = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  background.addColorStop(0, "#102a42");
  background.addColorStop(0.55, "#091a2c");
  background.addColorStop(1, "#071421");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (const brick of game.bricks) {
    if (!brick.alive) continue;
    ctx.fillStyle = "#b92f40";
    roundedRect(ctx, brick.x, brick.y, BRICK_WIDTH, BRICK_HEIGHT, 4);
    ctx.fillStyle = "#ed6970";
    ctx.fillRect(brick.x + 5, brick.y + 3, BRICK_WIDTH - 10, 2);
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
  const title = document.querySelector("#message-title");
  const hint = document.querySelector("#message-hint");
  const restart = document.querySelector("#restart");
  const reset = document.querySelector(".reset-button");
  const keys = new Set();
  let pointer = null;
  let previousTime = null;
  let shownState = "";

  function resetGame() {
    game.reset();
    for (const id of ["score", "damage", "currency"]) document.getElementById(id).textContent = "0";
  }
  reset.hidden = !new URLSearchParams(location.search).has("breakfinityDebug");
  reset.addEventListener("click", resetGame);
  restart.addEventListener("click", resetGame);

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
    const dt = previousTime === null ? 0 : Math.min((time - previousTime) / 1000, 0.05);
    previousTime = time;
    const direction = Number(keys.has("arrowright") || keys.has("d")) - Number(keys.has("arrowleft") || keys.has("a"));
    if (direction) game.movePaddle(game.paddleX + direction * 360 * dt);
    game.update(dt);
    if (shownState !== game.state) {
      shownState = game.state;
      message.hidden = game.state === "playing";
      title.textContent = game.state === "cleared" ? "WALL CLEARED" : "TAP TO START";
      hint.textContent = game.state === "cleared" ? "THE TEST WALL IS COMPLETE" : "CLICK OR PRESS SPACE";
      restart.hidden = game.state !== "cleared";
    }
    render(ctx, game);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

mount();
