import { CURRENCY_SCALE, PROGRESS_KEY, displayCurrency, loadProgress, newProgress } from "./breakfinity-progress.js";
import { BRICK_TIERS, brickTier, chooseBrickTier, highestUnlockedTier, newlyUnlockedTiers, nextBrickTier, spawnDistribution } from "./breakfinity-bricks.js";
import { SKILL_BRANCHES, additionalStartingBrickCount, ballDamageForLevel, ballSpeedMultiplier, brickMultiplicationChance, brickProductionInterval, brickReplacementChance, buildSkillBranch, comboFortuneLevel, comboScoreMultiplier, elementalAbilityLevel, multiballCount, paddleWidthBonus, permanentScoreMultiplier, purchasedNodeIdsForLevels, ricochetLevel, ricochetMultiplier, skillBranch } from "./breakfinity-skills.js";
import { ELEMENTAL_ABILITIES, POWER_UP_BALANCE, abilityDefinition, unlockedAbilities } from "./breakfinity-powers.js";

const WIDTH = 360;
const HEIGHT = 620;
const BALL_RADIUS = 6;
const SPEED = 270;
const PADDLE_WIDTH = 90;
const PADDLE_HEIGHT = 12;
const PADDLE_Y = 586;
const BRICK_WIDTH = 48;
const BRICK_HEIGHT = 20;
const BALL_DAMAGE = 2;
const SPAWN_ANIMATION = 0.3;
const BRICK_AREA_TOP = 16;
const BRICK_AREA_HEIGHT = Math.floor(HEIGHT * 0.35);
const BRICK_SLOT_COLUMNS = 6;
const BRICK_SLOT_ROWS = 6;
const BRICK_COLUMN_STEP = 61;
const BRICK_ROW_STEP = 36;
const BRICK_LEFT = (WIDTH - (BRICK_SLOT_COLUMNS - 1) * BRICK_COLUMN_STEP - BRICK_WIDTH) / 2;
export const BREAKFINITY_CONFIG = Object.freeze({
  runDuration: 60,
  maxRunDuration: 120,
  brickSpawnInterval: 10,
  additionalBrickQuantity: 1,
  maxActiveBricks: 30,
  brickDestroyScore: 10,
  scoreTransferDuration: 1200
});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function scoreTransferValue(before, after, progress) {
  const normalized = clamp(progress, 0, 1);
  const eased = 1 - (1 - normalized) ** 3;
  return Math.round(before + (after - before) * eased);
}

export class BreakfinityGame {
  constructor(progress = newProgress(), persist = () => true) {
    this.progress = progress;
    this.persist = persist;
    this.reset();
  }

  get totalCurrency() { return this.progress.currencyUnits / CURRENCY_SCALE; }
  get runCurrency() { return this.runCurrencyUnits / CURRENCY_SCALE; }
  get baseScore() { return this.damage + this.bricksDestroyed * BREAKFINITY_CONFIG.brickDestroyScore; }
  get scoreSubtotal() { return this.baseScore + this.brickScoreBonus + this.comboScoreBonus; }
  get scoreMultiplier() { return this.runScoreMultiplier; }
  get runScore() { return Number((this.scoreSubtotal * this.scoreMultiplier).toFixed(4)); }

  reset() {
    this.runLevels = { ...this.progress.levels };
    this.ballDamage = ballDamageForLevel(this.runLevels.power);
    this.runDuration = Math.min(
      BREAKFINITY_CONFIG.maxRunDuration,
      BREAKFINITY_CONFIG.runDuration + 5 * this.runLevels.endurance
    );
    this.runScoreMultiplier = permanentScoreMultiplier(this.progress.purchasedNodeIds);
    this.runRicochetLevel = ricochetLevel(this.progress.purchasedNodeIds);
    this.runComboFortuneLevel = comboFortuneLevel(this.progress.purchasedNodeIds);
    this.runBallSpeedMultiplier = ballSpeedMultiplier(this.progress.purchasedNodeIds);
    this.runMultiballCount = multiballCount(this.progress.purchasedNodeIds);
    this.paddleWidth = Math.min(WIDTH * 0.48, PADDLE_WIDTH * (1 + paddleWidthBonus(this.progress.purchasedNodeIds)));
    this.runElementalLevels = Object.fromEntries(
      ELEMENTAL_ABILITIES.map(ability => [ability.id, elementalAbilityLevel(this.progress.purchasedNodeIds, ability.id)])
    );
    this.paddleX = (WIDTH - this.paddleWidth) / 2;
    this.bricks = [];
    this.particles = [];
    this.damage = 0;
    this.runCurrencyUnits = 0;
    this.bricksDestroyed = 0;
    this.brickScoreBonus = 0;
    this.comboScoreBonus = 0;
    this.currentCombo = 0;
    this.bestCombo = 0;
    this.lastHitMultiplier = 1;
    this.floatingFeedback = [];
    this.powerUps = [];
    this.activeAbility = null;
    this.abilityRemaining = 0;
    this.arcs = [];
    this.shockwaves = [];
    this.ballTrail = [];
    this.pendingAbilityActivation = null;
    this.pendingBrickSpawns = 0;
    this.timeRemaining = this.runDuration;
    this.spawnTimer = 0;
    this.brickSpawnInterval = brickProductionInterval(this.runLevels.abundance);
    this.runStarted = false;
    this.multiballInitialized = false;
    this.state = "ready";
    this.currentRunNumber = this.progress.runCount + 1;
    this.pendingUnlocks = [];
    this.scoreTransferred = false;
    this.previousTotalScore = this.progress.totalScore;
    this.completedRunScore = 0;
    this.isPersonalBest = false;
    this.parkBall();
    const startingBrickCount = Math.min(
      BREAKFINITY_CONFIG.maxActiveBricks,
      6 + additionalStartingBrickCount(this.progress.purchasedNodeIds)
    );
    for (let index = 0; index < startingBrickCount; index++) this.addBrick(null, false);
  }

  availableBrickPositions() {
    const occupied = new Set(this.bricks.map(brick => brick.index));
    const candidates = [];
    for (let row = 0; row < BRICK_SLOT_ROWS; row++) {
      for (let column = 0; column < BRICK_SLOT_COLUMNS; column++) {
        const index = row * BRICK_SLOT_COLUMNS + column;
        if (occupied.has(index)) continue;
        const x = BRICK_LEFT + column * BRICK_COLUMN_STEP;
        const y = BRICK_AREA_TOP + row * BRICK_ROW_STEP;
        if (y + BRICK_HEIGHT > BRICK_AREA_TOP + BRICK_AREA_HEIGHT) continue;
        candidates.push({ index, x, y });
      }
    }
    return candidates;
  }

  addBrick(index = null, animate = true, tierId = chooseBrickTier(this.progress.unlockedBrickTiers).id) {
    const candidates = this.availableBrickPositions();
    const ballSafe = candidates.filter(position =>
      !this.ball || !(this.ball.x + BALL_RADIUS >= position.x - 2 &&
        this.ball.x - BALL_RADIUS <= position.x + BRICK_WIDTH + 2 &&
        this.ball.y + BALL_RADIUS >= position.y - 2 &&
        this.ball.y - BALL_RADIUS <= position.y + BRICK_HEIGHT + 2));
    let pool = ballSafe.length ? ballSafe : candidates;
    if (this.bricks.length && new Set(this.bricks.map(brick => brick.y)).size === 1) {
      const varied = pool.filter(position => position.y !== this.bricks[0].y);
      if (varied.length) pool = varied;
    }
    if (!pool.length) return false;
    const requested = index === null ? null : pool.find(candidate => candidate.index === index);
    const position = requested || pool[Math.floor(Math.random() * pool.length)];
    const definition = brickTier(tierId);
    this.bricks.push({
      index: position.index,
      tier: definition.id,
      x: position.x,
      y: position.y,
      maxHealth: definition.health,
      health: definition.health,
      currencyReward: definition.baseCurrency,
      scoreBonus: definition.scoreBonus,
      burnRemaining: 0,
      burnAccumulator: 0,
      spawnAge: animate ? 0 : SPAWN_ANIMATION
    });
    return true;
  }

  spawnBrick() {
    if (this.bricks.length >= BREAKFINITY_CONFIG.maxActiveBricks) return false;
    return this.addBrick();
  }

  destroyBrick(brick) {
    if (!this.bricks.includes(brick)) return;
    this.bricks.splice(this.bricks.indexOf(brick), 1);
    this.bricksDestroyed++;
    this.brickScoreBonus += brick.scoreBonus;
    const earned = brick.currencyReward * (CURRENCY_SCALE + this.runLevels.fortune);
    this.runCurrencyUnits += earned;
    this.progress.currencyUnits += earned;
    this.persist(this.progress);
    this.maybeDropPowerUp(brick);
    this.pendingBrickSpawns += this.replacementSpawnCount();
    for (let index = 0; index < 6; index++) {
      const angle = index * Math.PI / 3;
      this.particles.push({
        x: brick.x + BRICK_WIDTH / 2,
        y: brick.y + BRICK_HEIGHT / 2,
        vx: Math.cos(angle) * 55,
        vy: Math.sin(angle) * 55,
        life: 0.35,
        color: brickTier(brick.tier).highlight
      });
    }
    if (this.bricks.length === 0 && this.pendingBrickSpawns === 0) {
      this.pendingBrickSpawns = 1;
    }
  }

  replacementSpawnCount() {
    const replacementChance = brickReplacementChance(this.progress.purchasedNodeIds);
    const multiplicationChance = brickMultiplicationChance(this.progress.purchasedNodeIds);
    const replacement = replacementChance > 0 && Math.random() < replacementChance ? 1 : 0;
    const multiplication = multiplicationChance > 0 && Math.random() < multiplicationChance ? 2 : 0;
    return replacement + multiplication;
  }

  flushBrickSpawns() {
    if (this.pendingBrickSpawns === 0 && this.bricks.length > 0) return;
    const requested = this.pendingBrickSpawns || (this.bricks.length === 0 ? 1 : 0);
    this.pendingBrickSpawns = 0;
    for (let index = 0; index < requested; index++) {
      if (!this.spawnBrick()) break;
    }
  }

  applyBrickDamage(brick, amount, { countComboScore = false } = {}) {
    if (!this.bricks.includes(brick) || amount <= 0) return 0;
    const actual = Math.min(amount, brick.health);
    brick.health -= actual;
    this.damage += actual;
    if (countComboScore) {
      const comboMultiplier = comboScoreMultiplier(this.runComboFortuneLevel, this.currentCombo);
      this.comboScoreBonus += actual * (comboMultiplier - 1);
    }
    this.floatingFeedback.push({
      x: brick.x + BRICK_WIDTH / 2,
      y: brick.y,
      damage: actual,
      combo: countComboScore ? this.currentCombo : 0,
      multiplier: countComboScore ? this.lastHitMultiplier : 1,
      life: 0.85
    });
    if (brick.health <= 0) this.destroyBrick(brick);
    return actual;
  }

  resetCombo(ball = this.ball) {
    if (ball) ball.combo = 0;
    this.currentCombo = 0;
    this.lastHitMultiplier = 1;
  }

  registerBrickHit(brick, ball = this.ball) {
    ball.combo = (ball.combo || 0) + 1;
    this.currentCombo = ball.combo;
    this.bestCombo = Math.max(this.bestCombo, ball.combo);
    if (ball.combo > this.progress.lifetimeBestCombo) {
      this.progress = { ...this.progress, lifetimeBestCombo: ball.combo };
      this.persist(this.progress);
    }
    this.lastHitMultiplier = ricochetMultiplier(this.runRicochetLevel, ball.combo);
    const moltenLevel = this.runElementalLevels.molten;
    const damageMultiplier = this.activeAbility?.id === "molten"
      ? 1 + POWER_UP_BALANCE.molten.damageBonus[moltenLevel - 1]
      : 1;
    const damage = this.applyBrickDamage(
      brick,
      this.ballDamage * this.lastHitMultiplier * damageMultiplier,
      { countComboScore: true }
    );
    this.applyElementalCollision(brick, damage);
    return damage;
  }

  applyElementalCollision(brick, collisionDamage) {
    if (!this.activeAbility) return;
    const balance = POWER_UP_BALANCE[this.activeAbility.id];
    if (this.activeAbility.id === "lightning") this.applyLightning(brick, collisionDamage);
    if (this.activeAbility.id === "flame" && this.bricks.includes(brick)) {
      brick.burnRemaining = Math.max(brick.burnRemaining, balance.burnDuration);
    }
    if (this.activeAbility.id === "explosion") this.applyExplosion(brick, collisionDamage);
  }

  applyLightning(source, originalDamage) {
    const level = this.runElementalLevels.lightning;
    const amount = Math.max(POWER_UP_BALANCE.lightning.minimumDamage,
      originalDamage * POWER_UP_BALANCE.lightning.damagePercent[level - 1]);
    const targets = this.bricks
      .filter(brick => brick !== source)
      .sort((a, b) => Math.hypot(a.x - source.x, a.y - source.y) - Math.hypot(b.x - source.x, b.y - source.y))
      .slice(0, POWER_UP_BALANCE.lightning.targetCount[level - 1]);
    for (const target of targets) {
      this.arcs.push({
        x1: source.x + BRICK_WIDTH / 2, y1: source.y + BRICK_HEIGHT / 2,
        x2: target.x + BRICK_WIDTH / 2, y2: target.y + BRICK_HEIGHT / 2,
        life: 0.18,
        level
      });
      this.applyBrickDamage(target, amount);
    }
  }

  applyExplosion(source, originalDamage) {
    const level = this.runElementalLevels.explosion;
    const radius = POWER_UP_BALANCE.explosion.radius[level - 1];
    const x = source.x + BRICK_WIDTH / 2;
    const y = source.y + BRICK_HEIGHT / 2;
    const amount = Math.max(POWER_UP_BALANCE.explosion.minimumDamage,
      originalDamage * POWER_UP_BALANCE.explosion.damagePercent[level - 1]);
    this.shockwaves.push({ x, y, life: 0.32, level });
    for (const target of [...this.bricks]) {
      if (target === source) continue;
      if (Math.hypot(target.x + BRICK_WIDTH / 2 - x, target.y + BRICK_HEIGHT / 2 - y) <= radius) {
        this.applyBrickDamage(target, amount);
      }
    }
  }

  maybeDropPowerUp(brick) {
    const unlocked = unlockedAbilities(this.progress.purchasedNodeIds);
    if (!unlocked.length || Math.random() >= POWER_UP_BALANCE.dropChance) return;
    const ability = unlocked[Math.floor(Math.random() * unlocked.length)];
    this.powerUps.push({
      abilityId: ability.id,
      x: brick.x + BRICK_WIDTH / 2,
      y: brick.y + BRICK_HEIGHT / 2,
      vy: POWER_UP_BALANCE.fallSpeed
    });
  }

  activateAbility(abilityId) {
    const ability = abilityDefinition(abilityId);
    this.activeAbility = ability;
    this.abilityRemaining = ability.duration;
    for (const ball of this.balls) ball.penetratedBricks?.clear();
    this.pendingAbilityActivation = ability;
  }

  updateEffects(dt) {
    if (this.activeAbility) {
      this.abilityRemaining = Math.max(0, this.abilityRemaining - dt);
      if (this.abilityRemaining === 0) {
        this.activeAbility = null;
        for (const ball of this.balls) ball.penetratedBricks?.clear();
      }
    }
    for (const brick of [...this.bricks]) {
      if (brick.burnRemaining <= 0) continue;
      brick.burnRemaining = Math.max(0, brick.burnRemaining - dt);
      brick.burnAccumulator += dt;
      const ticks = Math.floor(brick.burnAccumulator);
      if (ticks > 0) {
        brick.burnAccumulator -= ticks;
        const flameLevel = this.runElementalLevels.flame;
        this.applyBrickDamage(brick, ticks * POWER_UP_BALANCE.flame.damagePerSecond[flameLevel - 1]);
      }
    }
    for (const arc of this.arcs) arc.life -= dt;
    this.arcs = this.arcs.filter(arc => arc.life > 0);
    for (const wave of this.shockwaves) wave.life -= dt;
    this.shockwaves = this.shockwaves.filter(wave => wave.life > 0);
    for (const ball of this.balls) {
      this.ballTrail.push({ x: ball.x, y: ball.y, life: 0.16 });
    }
    while (this.ballTrail.length > 12 * this.balls.length) this.ballTrail.shift();
    for (const point of this.ballTrail) point.life -= dt;
    this.ballTrail = this.ballTrail.filter(point => point.life > 0);
  }

  updatePowerUps(dt) {
    for (const powerUp of this.powerUps) {
      powerUp.y += powerUp.vy * dt;
      const half = POWER_UP_BALANCE.pickupSize / 2;
      if (powerUp.y + half >= PADDLE_Y && powerUp.y - half <= PADDLE_Y + PADDLE_HEIGHT &&
          powerUp.x + half >= this.paddleX && powerUp.x - half <= this.paddleX + this.paddleWidth) {
        this.activateAbility(powerUp.abilityId);
        powerUp.caught = true;
      }
    }
    this.powerUps = this.powerUps.filter(powerUp => !powerUp.caught && powerUp.y < HEIGHT + POWER_UP_BALANCE.pickupSize);
  }

  completeRun() {
    if (this.scoreTransferred) return;
    this.scoreTransferred = true;
    this.previousTotalScore = this.progress.totalScore;
    this.completedRunScore = this.runScore;
    this.isPersonalBest = this.completedRunScore > this.progress.bestRunScore;
    const totalScore = this.previousTotalScore + this.completedRunScore;
    const unlocked = newlyUnlockedTiers(totalScore, this.progress.unlockedBrickTiers);
    this.progress = {
      ...this.progress,
      totalScore,
      bestRunScore: Math.max(this.progress.bestRunScore, this.completedRunScore),
      unlockedBrickTiers: [
        ...this.progress.unlockedBrickTiers,
        ...unlocked.map(tier => tier.id)
      ]
    };
    this.pendingUnlocks.push(...unlocked);
    this.state = "complete";
    this.activeAbility = null;
    this.abilityRemaining = 0;
    this.powerUps.length = 0;
    this.pendingAbilityActivation = null;
    this.persist(this.progress);
  }

  parkBall() {
    const speed = SPEED * this.runBallSpeedMultiplier;
    this.ball = {
      x: this.paddleX + this.paddleWidth / 2,
      y: PADDLE_Y - BALL_RADIUS,
      vx: speed * 0.45,
      vy: -speed * Math.sqrt(1 - 0.45 ** 2),
      combo: 0,
      penetratedBricks: new Set()
    };
    this.balls = [this.ball];
  }

  addRunBalls() {
    if (this.multiballInitialized) return;
    this.multiballInitialized = true;
    const speed = SPEED * this.runBallSpeedMultiplier;
    const angles = [0.72, -0.72, 0.28];
    for (let index = 1; index < this.runMultiballCount; index++) {
      const angle = angles[(index - 1) % angles.length];
      this.balls.push({
        x: this.ball.x,
        y: this.ball.y,
        vx: speed * Math.sin(angle),
        vy: -speed * Math.cos(angle),
        combo: 0,
        penetratedBricks: new Set()
      });
    }
  }

  movePaddle(x) {
    if (this.state === "complete") return;
    this.paddleX = clamp(x, 0, WIDTH - this.paddleWidth);
    if (this.state === "ready") this.parkBall();
  }

  launch() {
    if (this.state === "ready") {
      if (!this.runStarted) {
        this.progress = { ...this.progress, runCount: this.progress.runCount + 1 };
        this.currentRunNumber = this.progress.runCount;
        this.persist(this.progress);
      }
      this.addRunBalls();
      this.state = "playing";
      this.runStarted = true;
    }
  }

  update(dt, elapsed = dt) {
    if (this.state === "complete") return;
    if (this.balls && this.ball && this.balls[0] !== this.ball) {
      this.balls[0] = this.ball;
      if (!this.ball.combo) this.ball.combo = 0;
      if (!this.ball.penetratedBricks) this.ball.penetratedBricks = new Set();
    }
    let activeDt = dt;
    if (this.runStarted) {
      const activeElapsed = Math.min(elapsed, this.timeRemaining);
      if (elapsed > 0) activeDt *= Math.min(elapsed, this.timeRemaining) / elapsed;
      this.timeRemaining = Math.max(0, this.timeRemaining - elapsed);
      if (this.runLevels.abundance) {
        this.spawnTimer += activeElapsed;
        const intervals = Math.floor(this.spawnTimer / this.brickSpawnInterval);
        this.spawnTimer -= intervals * this.brickSpawnInterval;
        const attempts = intervals - (this.timeRemaining === 0 && this.spawnTimer === 0 ? 1 : 0);
        for (let index = 0; index < attempts * BREAKFINITY_CONFIG.additionalBrickQuantity; index++) {
          if (!this.spawnBrick()) break;
        }
      }
    }
    for (const brick of this.bricks) brick.spawnAge = Math.min(SPAWN_ANIMATION, brick.spawnAge + activeDt);
    for (const particle of this.particles) {
      particle.x += particle.vx * activeDt;
      particle.y += particle.vy * activeDt;
      particle.life -= activeDt;
    }
    this.particles = this.particles.filter(particle => particle.life > 0);
    const frameSpeed = SPEED * this.runBallSpeedMultiplier;
    const steps = this.state === "playing" && activeDt > 0 ? Math.ceil(frameSpeed * activeDt / (BALL_RADIUS / 2)) : 0;
    const step = steps ? activeDt / steps : 0;
    for (let i = 0; i < steps && this.state === "playing"; i++) {
      for (const ball of [...this.balls]) {
        const previousX = ball.x;
        const previousY = ball.y;
        ball.x += ball.vx * step;
        ball.y += ball.vy * step;
        if (ball.x < BALL_RADIUS) { ball.x = BALL_RADIUS; ball.vx = Math.abs(ball.vx); }
        if (ball.x > WIDTH - BALL_RADIUS) { ball.x = WIDTH - BALL_RADIUS; ball.vx = -Math.abs(ball.vx); }
        if (ball.y < BALL_RADIUS) { ball.y = BALL_RADIUS; ball.vy = Math.abs(ball.vy); }

        if (ball.vy > 0 && previousY + BALL_RADIUS <= PADDLE_Y &&
            ball.y + BALL_RADIUS >= PADDLE_Y && ball.x + BALL_RADIUS >= this.paddleX &&
            ball.x - BALL_RADIUS <= this.paddleX + this.paddleWidth) {
          const offset = clamp((ball.x - (this.paddleX + this.paddleWidth / 2)) / (this.paddleWidth / 2), -1, 1);
          const angle = offset * Math.PI / 3;
          ball.vx = frameSpeed * Math.sin(angle);
          ball.vy = -frameSpeed * Math.cos(angle);
          ball.y = PADDLE_Y - BALL_RADIUS;
          this.resetCombo(ball);
        }

        for (const brick of [...this.bricks]) {
          if (ball.x + BALL_RADIUS < brick.x || ball.x - BALL_RADIUS > brick.x + BRICK_WIDTH ||
              ball.y + BALL_RADIUS < brick.y || ball.y - BALL_RADIUS > brick.y + BRICK_HEIGHT) continue;
          if (this.activeAbility?.id === "molten" && ball.penetratedBricks.has(brick.index)) continue;
          this.registerBrickHit(brick, ball);
          if (this.activeAbility?.id === "molten") {
            ball.penetratedBricks.add(brick.index);
            continue;
          }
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
        if (this.activeAbility?.id === "molten") {
          for (const index of ball.penetratedBricks) {
            const brick = this.bricks.find(item => item.index === index);
            const overlapping = brick && ball.x + BALL_RADIUS >= brick.x &&
              ball.x - BALL_RADIUS <= brick.x + BRICK_WIDTH &&
              ball.y + BALL_RADIUS >= brick.y &&
              ball.y - BALL_RADIUS <= brick.y + BRICK_HEIGHT;
            if (!overlapping) ball.penetratedBricks.delete(index);
          }
        }
        if (ball.y - BALL_RADIUS > HEIGHT) {
          this.resetCombo(ball);
          ball.lost = true;
        }
      }
      this.balls = this.balls.filter(ball => !ball.lost);
      if (this.balls.length) {
        this.ball = this.balls[0];
      } else {
        this.state = "ready";
        this.parkBall();
      }
    }
    for (const feedback of this.floatingFeedback) {
      feedback.y -= 20 * dt;
      feedback.life -= dt;
    }
    this.floatingFeedback = this.floatingFeedback.filter(feedback => feedback.life > 0);
    this.updateEffects(activeDt);
    this.updatePowerUps(activeDt);
    this.flushBrickSpawns();
    if (this.runStarted && this.timeRemaining === 0) this.completeRun();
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
    const definition = brickTier(brick.tier);
    const scale = 0.8 + 0.2 * Math.min(1, brick.spawnAge / SPAWN_ANIMATION);
    ctx.save();
    ctx.globalAlpha = Math.min(1, brick.spawnAge / SPAWN_ANIMATION);
    ctx.translate(brick.x + BRICK_WIDTH / 2, brick.y + BRICK_HEIGHT / 2);
    ctx.scale(scale, scale);
    const healthRatio = brick.health / brick.maxHealth;
    if (healthRatio < 0.5) ctx.globalAlpha *= 0.9 + 0.1 * (0.5 + 0.5 * Math.sin(time / 180));
    ctx.fillStyle = healthRatio >= 1 ? definition.color : healthRatio >= 0.5 ? definition.damaged : definition.critical;
    roundedRect(ctx, -BRICK_WIDTH / 2, -BRICK_HEIGHT / 2, BRICK_WIDTH, BRICK_HEIGHT, 4);
    ctx.fillStyle = healthRatio >= 1 ? definition.highlight : definition.color;
    ctx.fillRect(-BRICK_WIDTH / 2 + 5, -BRICK_HEIGHT / 2 + 3, BRICK_WIDTH - 10, 2);
    if (healthRatio < 0.5) {
      ctx.strokeStyle = definition.crack;
      ctx.lineWidth = healthRatio < 0.25 ? 2 : 1.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-2, -8);
      ctx.lineTo(-5, -3);
      ctx.lineTo(0, 0);
      ctx.lineTo(-3, 5);
      ctx.lineTo(1, 8);
      ctx.moveTo(-5, -3);
      ctx.lineTo(-12, -5);
      ctx.moveTo(0, 0);
      ctx.lineTo(8, -2);
      if (healthRatio < 0.25) {
        ctx.lineTo(12, -6);
        ctx.moveTo(-3, 5);
        ctx.lineTo(-10, 7);
        ctx.moveTo(1, 8);
        ctx.lineTo(7, 6);
      }
      ctx.stroke();
    }
    if (brick.burnRemaining > 0) {
      ctx.fillStyle = "#35120a55";
      roundedRect(ctx, -BRICK_WIDTH / 2, -BRICK_HEIGHT / 2, BRICK_WIDTH, BRICK_HEIGHT, 4);
      ctx.strokeStyle = "#ff8b32";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#ff7a1a";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(-BRICK_WIDTH / 2 + 4, -BRICK_HEIGHT / 2 + 2);
      ctx.lineTo(BRICK_WIDTH / 2 - 4, -BRICK_HEIGHT / 2 + 2);
      ctx.stroke();
      for (let index = 0; index < 2; index++) {
        const lift = (time / 40 + index * 7) % 13;
        ctx.globalAlpha = 0.6 * (1 - lift / 13);
        ctx.fillStyle = index ? "#ffcf70" : "#ff6b2a";
        ctx.beginPath();
        ctx.arc(-10 + index * 17, -BRICK_HEIGHT / 2 - lift, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = "#8fa0aa";
        ctx.beginPath();
        ctx.arc(-7 + index * 15, -BRICK_HEIGHT / 2 - lift - 4, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  for (const arc of game.arcs) {
    ctx.save();
    ctx.globalAlpha = clamp(arc.life / 0.18, 0, 1);
    ctx.strokeStyle = "#7de6ff";
    ctx.shadowColor = "#44c9ff";
    ctx.shadowBlur = 10;
    ctx.lineWidth = 1.5 + arc.level;
    ctx.beginPath();
    ctx.moveTo(arc.x1, arc.y1);
    const midX = (arc.x1 + arc.x2) / 2 + Math.sin(time / 15) * 6;
    const midY = (arc.y1 + arc.y2) / 2 + Math.cos(time / 17) * 4;
    ctx.lineTo(midX, midY);
    ctx.lineTo(arc.x2, arc.y2);
    ctx.stroke();
    ctx.restore();
  }
  for (const wave of game.shockwaves) {
    const progress = 1 - wave.life / 0.32;
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = "#ff764e";
    ctx.lineWidth = 2 + wave.level;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, 8 + progress * 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const powerUp of game.powerUps) {
    const definition = abilityDefinition(powerUp.abilityId);
    const size = POWER_UP_BALANCE.pickupSize;
    ctx.save();
    ctx.translate(powerUp.x, powerUp.y);
    ctx.rotate(time / 700);
    ctx.shadowColor = definition.color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = definition.color;
    ctx.fillStyle = "#0b1a2b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-size / 2, -size / 2, size, size);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = definition.color;
    ctx.font = "700 9px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(definition.shortName[0], 0, 1);
    ctx.restore();
  }
  for (const particle of game.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / 0.35, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x - 2, particle.y - 2, 4, 4);
    ctx.restore();
  }
  for (const feedback of game.floatingFeedback) {
    ctx.save();
    ctx.globalAlpha = clamp(feedback.life / 0.6, 0, 1);
    ctx.textAlign = "center";
    ctx.shadowBlur = 8;
    ctx.shadowColor = "#0b1526";
    ctx.fillStyle = "#fff";
    ctx.font = "700 12px Segoe UI, Arial";
    ctx.fillText(`${feedback.damage}`, feedback.x, feedback.y);
    if (feedback.combo > 1) {
      ctx.fillStyle = feedback.multiplier > 1 ? "#f1d38c" : "#8fd8ff";
      ctx.font = "700 8px Segoe UI, Arial";
      const multiplier = feedback.multiplier > 1 ? ` · x${feedback.multiplier} DAMAGE` : "";
      ctx.fillText(`${feedback.combo} HIT COMBO${multiplier}`, feedback.x, feedback.y + 11);
    }
    ctx.restore();
  }
  const abilityId = game.activeAbility?.id;
  if (abilityId === "flame") {
    for (const point of game.ballTrail) {
      ctx.save();
      ctx.globalAlpha = clamp(point.life / 0.16, 0, 1);
      ctx.fillStyle = "#ff8b32";
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_RADIUS * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.save();
  ctx.shadowBlur = 17;
  ctx.shadowColor = abilityId ? abilityDefinition(abilityId).color : "#37bfff";
  ctx.fillStyle = "#5ed1ff";
  roundedRect(ctx, game.paddleX, PADDLE_Y, game.paddleWidth, PADDLE_HEIGHT, 6);
  ctx.shadowColor = abilityId ? abilityDefinition(abilityId).color : "#fff";
  ctx.shadowBlur = abilityId ? 18 : 14;
  ctx.fillStyle = abilityId === "lightning" ? "#7de6ff"
    : abilityId === "flame" ? "#ff9b3d"
      : abilityId === "explosion" ? "#ff6048"
        : abilityId === "molten" ? "#b7654c" : "#fff";
  for (const ball of game.balls) {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function mount() {
  const params = new URLSearchParams(location.search);
  const storageNotice = document.querySelector("#storage-notice");
  const storageMessage = document.querySelector("#storage-message");
  const storageRetry = document.querySelector("#storage-retry");
  const storageKey = params.has("breakfinityDebug") && params.has("breakfinityTest")
    ? "breakfinity.test.v1" : PROGRESS_KEY;
  let storage;
  let progress;
  let lastSaved;
  try {
    storage = window.localStorage;
    progress = loadProgress(storage, storageKey);
    lastSaved = storage.getItem(storageKey);
  } catch (error) {
    console.error("Could not load Breakfinity progress.", error);
    storageMessage.textContent = "Could not load progress. Check browser storage, then retry. Existing data was not changed.";
    storageNotice.classList.add("fatal");
    storageNotice.hidden = false;
    storageRetry.addEventListener("click", () => location.reload());
    return;
  }
  function persistProgress(nextProgress) {
    try {
      if (storage.getItem(storageKey) !== lastSaved) {
        console.error("Breakfinity progress changed in another tab.");
        storageMessage.textContent = "Progress changed in another tab. Reload this tab; unsaved progress here will be lost.";
        storageRetry.hidden = true;
        storageNotice.hidden = false;
        return false;
      }
      const serialized = JSON.stringify(nextProgress);
      storage.setItem(storageKey, serialized);
      lastSaved = serialized;
      storageNotice.hidden = true;
      return true;
    } catch (error) {
      console.error("Could not save Breakfinity progress.", error);
      storageMessage.textContent = "Progress is not saved. Check browser storage and retry before leaving.";
      storageRetry.hidden = false;
      storageNotice.hidden = false;
      return false;
    }
  }
  const game = new BreakfinityGame(progress, persistProgress);
  storageRetry.addEventListener("click", () => persistProgress(game.progress));
  const canvas = document.querySelector("#arena");
  const ctx = canvas.getContext("2d");
  const controls = document.querySelector("#controls");
  const message = document.querySelector("#message");
  const title = document.querySelector("#message-title");
  const hint = document.querySelector("#message-hint");
  const summary = document.querySelector("#run-summary");
  const nextRun = document.querySelector("#next-run");
  const openUpgradesButton = document.querySelector("#open-upgrades");
  const upgradeScreen = document.querySelector("#upgrades-screen");
  const upgradeBalance = document.querySelector("#upgrade-balance");
  const skillTabs = document.querySelector("#skill-tabs");
  const skillNetwork = document.querySelector("#skill-network");
  const skillDiagnostics = document.querySelector("#skill-diagnostics");
  const developerMenu = document.querySelector(".developer-menu");
  const score = document.querySelector("#score");
  const damage = document.querySelector("#damage");
  const currency = document.querySelector("#currency");
  const timeRemaining = document.querySelector("#time-remaining");
  const runNumber = document.querySelector("#run-number");
  const unlockNotice = document.querySelector("#brick-unlock");
  const abilityStatus = document.querySelector("#ability-status");
  const abilityActivation = document.querySelector("#ability-activation");
  const evolutionDiagnostics = document.querySelector("#evolution-diagnostics");
  const keys = new Set();
  let pointer = null;
  let previousTime = null;
  let shownState = "";
  let shownDamage = -1;
  let shownScore = -1;
  let shownRunNumber = -1;
  let shownCurrency = -1;
  let shownTime = -1;
  let shownAbility = "";
  let upgradesOpen = false;
  let unlockNotificationActive = false;
  let unlockNoticeTimer = 0;
  let scoreAnimationFrame = 0;
  let scoreAnimationToken = 0;
  const unlockQueue = [];
  let selectedBranchId = "power";
  let selectedSkillId = null;

  function branchNodes(branchId) {
    return buildSkillBranch(branchId, game.progress.levels[branchId]);
  }

  function skillState(node) {
    if (node.comingSoon) return "coming-soon";
    if (game.progress.purchasedNodeIds.includes(node.id)) return "purchased";
    const owned = new Set(game.progress.purchasedNodeIds);
    return node.prerequisites.every(id => owned.has(id)) ? "available" : "locked";
  }

  function renderSkillInspector(node, nodes) {
    const state = skillState(node);
    const branch = skillBranch(selectedBranchId);
    const inspector = document.querySelector("#skill-inspector");
    inspector.style.setProperty("--branch-color", branch.color);
    document.querySelector("#skill-status").textContent =
      node.id === "endurance-level-12" && state === "purchased"
        ? "MAX DURATION"
        : state.replace("-", " ").toUpperCase();
    document.querySelector("#skill-name").textContent = node.name;
    document.querySelector("#skill-description").textContent = node.description;
    document.querySelector("#skill-current-effect").textContent =
      state === "purchased" ? node.effect : "Not purchased";
    document.querySelector("#skill-effect").textContent = node.effect;
    document.querySelector("#skill-cost").textContent = node.cost === null ? "—" : `${node.cost}`;
    document.querySelector("#skill-prerequisites").textContent = node.prerequisites.length
      ? node.prerequisites.map(id => nodes.find(item => item.id === id)?.name || id).join(", ")
      : "None";
    const purchase = document.querySelector("#skill-purchase");
    const affordable = node.cost !== null && game.progress.currencyUnits >= node.cost * CURRENCY_SCALE;
    purchase.disabled = state !== "available" || !affordable;
    purchase.textContent = state === "purchased" ? "PURCHASED"
      : state === "coming-soon" ? "COMING SOON"
        : state === "locked" ? "LOCKED"
          : affordable ? "PURCHASE" : `NEED ${node.cost}`;
  }

  function renderSkillNetwork() {
    const branch = skillBranch(selectedBranchId);
    const nodes = branchNodes(selectedBranchId);
    const owned = new Set(game.progress.purchasedNodeIds);
    if (!selectedSkillId || !nodes.some(node => node.id === selectedSkillId)) {
      selectedSkillId = nodes.find(node => skillState(node) === "available")?.id || nodes[0].id;
    }
    const rowHeight = 84;
    const width = 240;
    const pathXs = [28, 88, 148, 208];
    const positions = new Map(nodes.map(node => {
      if (node.prerequisites.length === 0) return [node.id, { x: 120, y: 35 }];
      const firstRowOffset = node.updatesLevel ? 1 : 0;
      const pathGroup = Math.floor(node.pathIndex / pathXs.length);
      return [node.id, {
        x: pathXs[node.pathIndex % pathXs.length],
        y: 130 + pathGroup * 470 + (node.step - firstRowOffset) * rowHeight
      }];
    }));
    const maxY = Math.max(...Array.from(positions.values(), position => position.y));
    const height = maxY + 72;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    for (const node of nodes) {
      const target = positions.get(node.id);
      const prerequisiteId = node.prerequisites[0];
      const source = prerequisiteId ? positions.get(prerequisiteId) : { x: 120, y: 0 };
      if (!source) continue;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `M ${source.x} ${source.y} C ${source.x} ${source.y + 32}, ${target.x} ${target.y - 32}, ${target.x} ${target.y}`);
      const state = skillState(node);
      path.classList.add("skill-connection");
      if (owned.has(node.id)) path.classList.add("purchased");
      else if (state === "available") path.classList.add("available");
      svg.append(path);
    }
    const positionsElement = document.createElement("div");
    positionsElement.className = "skill-node-layer";
    for (const node of nodes) {
      const position = positions.get(node.id);
      const state = skillState(node);
      const positionElement = document.createElement("div");
      positionElement.className = `skill-node-position ${state}`;
      if (node.id === selectedSkillId) positionElement.classList.add("selected");
      positionElement.style.left = `${position.x / width * 100}%`;
      positionElement.style.top = `${position.y}px`;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "skill-node";
      button.dataset.skillId = node.id;
      button.setAttribute("aria-label", `${node.name}, ${state.replace("-", " ")}`);
      const symbol = document.createElement("span");
      symbol.className = "skill-node-symbol";
      symbol.textContent = state === "purchased" ? "✓" : node.level ? `L${node.level}` : "•";
      button.append(symbol);
      const label = document.createElement("span");
      label.className = "skill-node-label";
      label.textContent = node.name;
      const cost = document.createElement("span");
      cost.className = "skill-node-cost";
      cost.textContent = node.cost === null ? "" : `${node.cost}`;
      button.addEventListener("click", () => {
        selectedSkillId = node.id;
        renderSkillNetwork();
        document.querySelector("#skill-inspector").scrollIntoView({ block: "nearest" });
      });
      positionElement.append(button, label, cost);
      positionsElement.append(positionElement);
    }
    const paths = [...new Set(nodes.map(node => node.path))];
    for (const pathId of paths) {
      const node = nodes.find(item => item.path === pathId);
      const position = positions.get(node.prerequisites.length ? node.id : node.id);
      const lane = document.createElement("span");
      lane.className = "skill-lane-label";
      lane.style.left = `${position.x / width * 100}%`;
      lane.style.top = `${node.prerequisites.length ? Math.max(93, position.y - 34) : 86}px`;
      lane.textContent = pathId.replaceAll("-", " ");
      positionsElement.append(lane);
    }
    skillNetwork.replaceChildren(svg, positionsElement);
    skillNetwork.style.height = `${height}px`;
    skillNetwork.style.setProperty("--branch-color", branch.color);
    renderSkillInspector(nodes.find(node => node.id === selectedSkillId), nodes);
  }

  function renderTreeEvolution() {
    const highest = highestUnlockedTier(game.progress.unlockedBrickTiers);
    const next = nextBrickTier(game.progress.unlockedBrickTiers);
    document.querySelector("#tree-total-score").textContent = game.progress.totalScore.toLocaleString();
    document.querySelector("#tree-highest-brick").textContent = highest.name.toUpperCase();
    document.querySelector("#tree-next-brick").textContent = next ? next.name.toUpperCase() : "ALL";
    const fill = document.querySelector("#tree-evolution-fill");
    if (!next) {
      fill.style.width = "100%";
      document.querySelector("#tree-evolution-target").textContent = "ALL BRICK TIERS UNLOCKED";
      return;
    }
    fill.style.width = `${Math.min(100, game.progress.totalScore / next.unlockScore * 100)}%`;
    document.querySelector("#tree-evolution-target").textContent =
      `${game.progress.totalScore.toLocaleString()} / ${next.unlockScore.toLocaleString()}`;
  }

  function renderSkillTabs() {
    skillTabs.replaceChildren(...SKILL_BRANCHES.map(branch => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "skill-tab";
      button.textContent = branch.name;
      button.style.setProperty("--branch-color", branch.color);
      button.classList.toggle("active", branch.id === selectedBranchId);
      button.setAttribute("aria-pressed", String(branch.id === selectedBranchId));
      button.addEventListener("click", () => {
        selectedBranchId = branch.id;
        selectedSkillId = null;
        renderSkillTree();
      });
      return button;
    }));
  }

  function refreshSkillTree() {
    renderSkillTabs();
    renderTreeEvolution();
    renderSkillNetwork();
    upgradeBalance.textContent = displayCurrency(game.progress.currencyUnits);
  }

  function renderSkillTree() {
    refreshSkillTree();
  }

  function refreshSkillDiagnostics() {
    const expectedIds = [
      ...purchasedNodeIdsForLevels(game.progress.levels),
      ...game.progress.purchasedNodeIds.filter(id =>
        /^(abundance-starting|power-ricochet|fortune-combo-fortune)-[1-3]$/.test(id) ||
        /^fortune-score-multiplier-[1-5]$/.test(id) ||
        /^power-(lightning|flame|explosion|molten)$/.test(id))
    ];
    const ownershipMatches = expectedIds.length === game.progress.purchasedNodeIds.length &&
      expectedIds.every(id => game.progress.purchasedNodeIds.includes(id));
    const migration = `Migration: ${ownershipMatches ? "VALID" : "RECONCILIATION REQUIRED"}`;
    skillDiagnostics.textContent = [migration, ...SKILL_BRANCHES.map(branch => {
      const nodes = branchNodes(branch.id);
      const owned = nodes.filter(node => game.progress.purchasedNodeIds.includes(node.id));
      const available = nodes.filter(node => skillState(node) === "available");
      return [
        `${branch.name} level: ${game.progress.levels[branch.id]}`,
        `  Purchased: ${owned.map(node => node.id).join(", ") || "none"}`,
        `  Available: ${available.map(node => node.id).join(", ") || "none"}`,
        ...nodes.map(node => `  ${node.id} <- [${node.prerequisites.join(", ") || "root"}] => ${node.effect}`)
      ].join("\n");
    }), `Elemental balancing:
  Drop chance: ${POWER_UP_BALANCE.dropChance * 100}%
  Lightning: ${POWER_UP_BALANCE.lightning.damagePercent * 100}% damage, ${POWER_UP_BALANCE.lightning.duration}s
  Flame: ${POWER_UP_BALANCE.flame.damagePerSecond} HP/s for ${POWER_UP_BALANCE.flame.burnDuration}s, ability ${POWER_UP_BALANCE.flame.duration}s
  Explosion: ${POWER_UP_BALANCE.explosion.damagePercent * 100}% damage, radius ${POWER_UP_BALANCE.explosion.radius}
  Molten Lead: +${POWER_UP_BALANCE.molten.damageBonus * 100}% damage, ${POWER_UP_BALANCE.molten.duration}s`].join("\n\n");
  }

  document.querySelector("#skill-purchase").addEventListener("click", () => {
    const nodes = branchNodes(selectedBranchId);
    const node = nodes.find(item => item.id === selectedSkillId);
    if (!node || skillState(node) !== "available" || node.cost === null) return;
    if (game.progress.currencyUnits < node.cost * CURRENCY_SCALE) return;
    const level = node.level;
    const updated = {
      ...game.progress,
      currencyUnits: game.progress.currencyUnits - node.cost * CURRENCY_SCALE,
      levels: node.updatesLevel
        ? { ...game.progress.levels, [selectedBranchId]: level }
        : game.progress.levels,
      purchasedNodeIds: [...game.progress.purchasedNodeIds, node.id]
    };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    if (!game.runStarted && game.state === "ready") game.reset();
    const pathNodes = nodes.filter(item => item.path === node.path);
    const pathIndex = pathNodes.findIndex(item => item.id === node.id);
    selectedSkillId = pathNodes[pathIndex + 1]?.id || node.id;
    renderSkillTree();
    refreshSkillDiagnostics();
  });

  function openUpgrades() {
    upgradesOpen = true;
    keys.clear();
    message.hidden = true;
    upgradeScreen.hidden = false;
    selectedBranchId = "power";
    selectedSkillId = null;
    refreshSkillTree();
    document.querySelector("#close-upgrades").focus();
  }
  function closeUpgrades() {
    upgradesOpen = false;
    upgradeScreen.hidden = true;
    message.hidden = false;
    openUpgradesButton.focus({ preventScroll: true });
  }
  openUpgradesButton.addEventListener("click", openUpgrades);
  document.querySelector("#close-upgrades").addEventListener("click", closeUpgrades);

  function refreshEvolutionSummary(deferPendingUnlocks = false) {
    const deferred = deferPendingUnlocks ? game.pendingUnlocks.length : 0;
    const unlocked = game.progress.unlockedBrickTiers.slice(0, game.progress.unlockedBrickTiers.length - deferred);
    const highest = highestUnlockedTier(unlocked);
    const next = nextBrickTier(unlocked);
    const total = game.progress.totalScore;
    const best = game.progress.bestRunScore;
    const tracker = document.querySelector("#tier-tracker");
    tracker.replaceChildren(...BRICK_TIERS.map((tier, index) => {
      const chip = document.createElement("span");
      chip.className = "tier-chip";
      chip.textContent = tier.name;
      chip.title = `${tier.name}: ${tier.health} HP, ${tier.baseCurrency} base currency`;
      chip.style.setProperty("--tier-color", tier.highlight);
      if (index < unlocked.length) chip.classList.add("unlocked");
      if (next && index === unlocked.length) chip.classList.add("next");
      return chip;
    }));
    document.querySelector("#highest-tier").textContent = `Highest: ${highest.name}`;
    document.querySelector("#personal-best").textContent = `Best: ${best.toLocaleString()}`;
    const target = document.querySelector("#evolution-target");
    const fill = document.querySelector("#evolution-progress-fill");
    const progressBar = fill.parentElement;
    if (!next) {
      target.textContent = "ALL BRICK TIERS UNLOCKED";
      fill.style.width = "100%";
      progressBar.setAttribute("aria-valuenow", "100");
      progressBar.setAttribute("aria-valuetext", "All brick tiers unlocked");
      return;
    }
    const percent = Math.min(100, Math.round(total / next.unlockScore * 100));
    target.textContent = `NEXT UNLOCK: ${next.name.toUpperCase()} · ${total.toLocaleString()} / ${next.unlockScore.toLocaleString()}`;
    fill.style.width = `${percent}%`;
    progressBar.setAttribute("aria-valuenow", String(percent));
    progressBar.setAttribute("aria-valuetext", `${total} of ${next.unlockScore} total points toward ${next.name}`);
  }

  function refreshEvolutionDiagnostics() {
    const unlocked = game.progress.unlockedBrickTiers;
    const next = nextBrickTier(unlocked);
    evolutionDiagnostics.textContent = [
      `Unlocked: ${unlocked.join(", ")}`,
      `Highest: ${highestUnlockedTier(unlocked).name}`,
      `Next threshold: ${next ? `${next.name} at ${next.unlockScore}` : "All unlocked"}`,
      "Spawn probabilities:",
      ...spawnDistribution(unlocked).map(entry => `  ${brickTier(entry.id).name}: ${entry.weight}%`),
      `Total score: ${game.progress.totalScore}`,
      `Personal best: ${game.progress.bestRunScore}`,
      `Lifetime best combo: ${game.progress.lifetimeBestCombo}`,
      "Scoring validation:",
      `  Damage: ${game.damage}`,
      `  Base score: ${game.baseScore}`,
      `  Brick bonuses: ${game.brickScoreBonus}`,
      `  Combo bonuses: ${game.comboScoreBonus}`,
      `  Permanent multiplier: x${game.scoreMultiplier}`,
      `  Final run score: ${game.runScore}`,
      `  Saved total score: ${game.progress.totalScore}`,
      `  Active ability: ${game.activeAbility?.name || "none"}`
    ].join("\n");
  }

  function showNextUnlock() {
    if (unlockNotificationActive || unlockQueue.length === 0) return;
    unlockNotificationActive = true;
    const tier = unlockQueue.shift();
    unlockNotice.style.setProperty("--unlock-color", tier.highlight);
    document.querySelector("#unlock-name").textContent = tier.name.toUpperCase();
    document.querySelector("#unlock-details").textContent = `${tier.health} HP · ${tier.baseCurrency} Base Currency`;
    unlockNotice.hidden = false;
    unlockNoticeTimer = window.setTimeout(() => {
      unlockNoticeTimer = 0;
      unlockNotice.hidden = true;
      unlockNotificationActive = false;
      showNextUnlock();
    }, 2700);
  }

  function setSummaryActionsEnabled(enabled) {
    openUpgradesButton.disabled = !enabled;
    nextRun.disabled = !enabled;
  }

  function animateTotalScoreTransfer() {
    const token = ++scoreAnimationToken;
    const before = game.previousTotalScore;
    const after = game.progress.totalScore;
    const previousElement = document.querySelector("#total-score-previous");
    const valueElement = document.querySelector("#total-score-value");
    previousElement.textContent = before.toLocaleString();
    valueElement.textContent = before.toLocaleString();
    valueElement.classList.add("score-transferring");
    setSummaryActionsEnabled(false);
    const startedAt = performance.now();
    function advance(now) {
      if (token !== scoreAnimationToken) return;
      const progress = Math.min(1, (now - startedAt) / BREAKFINITY_CONFIG.scoreTransferDuration);
      valueElement.textContent = scoreTransferValue(before, after, progress).toLocaleString();
      if (progress < 1) {
        scoreAnimationFrame = requestAnimationFrame(advance);
        return;
      }
      scoreAnimationFrame = 0;
      valueElement.textContent = after.toLocaleString();
      valueElement.classList.remove("score-transferring");
      setSummaryActionsEnabled(true);
      refreshEvolutionSummary();
      if (game.pendingUnlocks.length) {
        unlockQueue.push(...game.pendingUnlocks.splice(0));
        showNextUnlock();
        refreshEvolutionDiagnostics();
      }
    }
    scoreAnimationFrame = requestAnimationFrame(advance);
  }

  function formatTime(seconds) {
    const whole = Math.ceil(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }

  function clearScorePresentation() {
    scoreAnimationToken++;
    if (scoreAnimationFrame) cancelAnimationFrame(scoreAnimationFrame);
    scoreAnimationFrame = 0;
    unlockQueue.length = 0;
    if (unlockNoticeTimer) window.clearTimeout(unlockNoticeTimer);
    unlockNoticeTimer = 0;
    unlockNotice.hidden = true;
    unlockNotificationActive = false;
    setSummaryActionsEnabled(true);
  }

  function refreshAbilityStatus() {
    const ability = game.activeAbility;
    if (!ability) {
      abilityStatus.hidden = true;
      shownAbility = "";
      return;
    }
    const seconds = Math.ceil(game.abilityRemaining);
    const key = `${ability.id}:${seconds}`;
    if (shownAbility === key) return;
    shownAbility = key;
    abilityStatus.hidden = false;
    abilityStatus.style.setProperty("--ability-color", ability.color);
    document.querySelector("#ability-name").textContent = ability.shortName;
    document.querySelector("#ability-time").textContent = `${seconds}s`;
  }

  function showAbilityActivation() {
    const ability = game.pendingAbilityActivation;
    if (!ability) return;
    game.pendingAbilityActivation = null;
    abilityActivation.style.setProperty("--ability-color", ability.color);
    abilityActivation.textContent = `${ability.name.toUpperCase()} ACTIVATED`;
    abilityActivation.hidden = false;
    window.setTimeout(() => { abilityActivation.hidden = true; }, 1250);
  }

  function resetGame() {
    clearScorePresentation();
    game.reset();
    previousTime = null;
    keys.clear();
    upgradesOpen = false;
    upgradeScreen.hidden = true;
    shownState = "";
    developerMenu.open = false;
    canvas.focus({ preventScroll: true });
  }
  developerMenu.hidden = !params.has("breakfinityDebug");
  developerMenu.addEventListener("toggle", () => {
    refreshEvolutionDiagnostics();
    refreshSkillDiagnostics();
  });
  document.querySelector("#reset-run").addEventListener("click", resetGame);
  document.querySelector("#reset-upgrades").addEventListener("click", () => {
    if (!window.confirm("Reset all skill-tree purchases? Currency will be kept.")) return;
    const updated = { ...game.progress, levels: newProgress().levels, purchasedNodeIds: [] };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    if (!game.runStarted && game.state === "ready") game.reset();
    if (upgradesOpen) refreshSkillTree();
    refreshSkillDiagnostics();
    developerMenu.open = false;
  });
  document.querySelector("#reset-currency").addEventListener("click", () => {
    if (!window.confirm("Reset all saved currency? Upgrades will be kept.")) return;
    const updated = { ...game.progress, currencyUnits: 0 };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    if (upgradesOpen) refreshSkillTree();
    developerMenu.open = false;
  });
  document.querySelector("#reset-all").addEventListener("click", () => {
    if (!window.confirm("Reset ALL Breakfinity progress, including skill nodes, currency, run count and brick evolution?")) return;
    const updated = newProgress();
    if (!persistProgress(updated)) return;
    game.progress = updated;
    resetGame();
  });
  document.querySelector("#reset-evolution").addEventListener("click", () => {
    if (!window.confirm("Reset all brick evolution unlocks, total score and personal best? Upgrades and currency will be kept.")) return;
    const fresh = newProgress();
    const updated = {
      ...game.progress,
      totalScore: 0,
      unlockedBrickTiers: fresh.unlockedBrickTiers,
      bestRunScore: 0
    };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    resetGame();
  });
  document.querySelector("#new-game").addEventListener("click", () => {
    if (!window.confirm("Are you sure you want to end your current game? This resets all skills, currency, score, damage, brick evolution and run progress to Run 1.")) return;
    const updated = newProgress();
    if (!persistProgress(updated)) return;
    game.progress = updated;
    resetGame();
  });
  nextRun.addEventListener("click", () => {
    clearScorePresentation();
    game.reset();
    previousTime = null;
    keys.clear();
    nextRun.blur();
  });

  canvas.addEventListener("pointermove", event => {
    if (upgradesOpen || event.pointerType !== "mouse") return;
    const rect = canvas.getBoundingClientRect();
    game.movePaddle((event.clientX - rect.left) * WIDTH / rect.width - game.paddleWidth / 2);
  });
  canvas.addEventListener("click", () => { if (!upgradesOpen) game.launch(); });
  controls.addEventListener("pointerdown", event => {
    if (upgradesOpen || pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, startX: event.clientX };
    controls.setPointerCapture(event.pointerId);
  });
  controls.addEventListener("pointermove", event => {
    if (upgradesOpen || !pointer || pointer.id !== event.pointerId) return;
    game.movePaddle(game.paddleX + (event.clientX - pointer.x) * WIDTH / canvas.getBoundingClientRect().width);
    pointer.x = event.clientX;
  });
  controls.addEventListener("pointerup", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!upgradesOpen && Math.abs(event.clientX - pointer.startX) < 10) game.launch();
    pointer = null;
  });
  controls.addEventListener("pointercancel", () => { pointer = null; });
  window.addEventListener("keydown", event => {
    if (upgradesOpen) return;
    if (event.key === " " && event.target instanceof HTMLElement && event.target.closest("button, summary")) return;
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
    refreshAbilityStatus();
    showAbilityActivation();
    if (shownState !== game.state) {
      shownState = game.state;
      message.hidden = upgradesOpen || game.state === "playing";
      const complete = game.state === "complete";
      title.textContent = complete ? "RUN COMPLETE" : "TAP TO START";
      hint.hidden = complete;
      summary.hidden = !complete;
      message.classList.toggle("message-complete", complete);
      if (complete) {
        unlockQueue.length = 0;
        unlockNotice.hidden = true;
        unlockNotificationActive = false;
        document.querySelector("#summary-score").textContent = game.runScore;
        document.querySelector("#total-score-run").textContent = game.runScore;
        document.querySelector("#summary-damage").textContent = game.damage;
        document.querySelector("#summary-bricks").textContent = game.bricksDestroyed;
        document.querySelector("#summary-combo").textContent = game.bestCombo;
        document.querySelector("#summary-base-score").textContent = game.baseScore;
        document.querySelector("#summary-brick-bonus").textContent = `+${game.brickScoreBonus}`;
        document.querySelector("#summary-combo-bonus").textContent = `+${game.comboScoreBonus}`;
        document.querySelector("#summary-score-multiplier").textContent = `x${game.scoreMultiplier}`;
        document.querySelector("#summary-final-score").textContent = game.runScore;
        if (game.isPersonalBest) {
          const badge = document.createElement("small");
          badge.textContent = "NEW PERSONAL BEST";
          title.append(badge);
        }
        document.querySelector("#summary-currency").textContent = displayCurrency(game.runCurrencyUnits);
        document.querySelector("#summary-duration").textContent = formatTime(game.runDuration);
        refreshEvolutionSummary(true);
        animateTotalScoreTransfer();
        keys.clear();
      }
    }
    if (shownScore !== game.runScore) {
      shownScore = game.runScore;
      score.textContent = game.runScore;
    }
    if (shownDamage !== game.damage) {
      shownDamage = game.damage;
      damage.textContent = game.damage;
    }
    if (shownCurrency !== game.progress.currencyUnits) {
      shownCurrency = game.progress.currencyUnits;
      currency.textContent = displayCurrency(game.progress.currencyUnits);
    }
    const displayedTime = Math.ceil(game.timeRemaining);
    if (shownTime !== displayedTime) {
      shownTime = displayedTime;
      timeRemaining.textContent = formatTime(game.timeRemaining);
    }
    if (shownRunNumber !== game.currentRunNumber) {
      shownRunNumber = game.currentRunNumber;
      runNumber.textContent = `RUN ${game.currentRunNumber}`;
    }
    render(ctx, game, game.state === "complete" ? 0 : time);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

mount();
