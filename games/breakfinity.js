import { CURRENCY_SCALE, PROGRESS_KEY, abandonCampaign, cashRewardUnits, cashUnits, displayCash, formatWholeNumber, loadProgress, newProgress, startCampaignAfterVictory, startNewCampaign, wholeCash } from "./breakfinity-progress.js";
import { BRICK_TIERS, brickEvolutionProgress, brickTier, campaignSpawnProbabilities, chooseCampaignBrickTier, highestUnlockedTier, newlyUnlockedTiers, nextBrickTier } from "./breakfinity-bricks.js";
import { PHASE_47_PRICE_ADJUSTMENTS, PREVIOUS_UPGRADE_COSTS, SKILL_BRANCHES, UPGRADE_COSTS, activeNodeIds, ballDamage, ballSpeedMultiplier, brickMultiplicationChance, brickProductionInterval, buildSkillBranch, criticalChance, criticalDamageMultiplier, currencyMultiplier, durationCalculation, elementalEffectiveness, expandedArenaRows, hasAbility, multiballCount, orderedSkillPaths, permanentScoreMultiplier, powerUpDurationMultiplier, powerUpScoreMultiplier, purchasedPathLevels, ricochetFactor, ricochetScoreMultiplier, skillBranch, startingBrickCount } from "./breakfinity-skills.js";
import { ELEMENTAL_ABILITIES, POWER_UP_BALANCE, POWER_UP_VISUALS, abilityDefinition } from "./breakfinity-powers.js";
import { advanceCampaignCheckpoint, recordCampaignRun, regressionStage } from "./breakfinity-campaign.js";
import { BREAKFINITY_COUNTRIES, countryFlag, createSubmissionId, fetchLeaderboard, playerId, submitLeaderboardScore, validLeaderboardPayload } from "./breakfinity-cloud.js";

const WIDTH = 440;
const HEIGHT = 620;
const BALL_RADIUS = 6;
const SPEED = 270;
const PADDLE_WIDTH = 90;
const PADDLE_HEIGHT = 12;
const PADDLE_Y = 586;
const BRICK_HEIGHT = 20;
const BALL_DAMAGE = 2;
const SPAWN_ANIMATION = 0.3;
const BRICK_AREA_TOP = 16;
const BRICK_AREA_HEIGHT = 360;
const BRICK_SLOT_COLUMNS = 6;
const BRICK_SLOT_ROWS = 10;
const BRICK_AREA_PADDING = 10;
const BRICK_GRID_GAP = 6;
const BRICK_HORIZONTAL_GAP = BRICK_GRID_GAP;
const BRICK_VERTICAL_GAP = BRICK_GRID_GAP;
export const BRICK_GEOMETRY = Object.freeze({
  arenaWidth: WIDTH,
  columnCount: BRICK_SLOT_COLUMNS,
  padding: BRICK_AREA_PADDING,
  gap: BRICK_HORIZONTAL_GAP,
  verticalGap: BRICK_VERTICAL_GAP,
  rowStep: BRICK_HEIGHT + BRICK_VERTICAL_GAP,
  width: (WIDTH - BRICK_AREA_PADDING * 2 -
    BRICK_HORIZONTAL_GAP * (BRICK_SLOT_COLUMNS - 1)) / BRICK_SLOT_COLUMNS
});
const BRICK_WIDTH = BRICK_GEOMETRY.width;
const BRICK_ROW_STEP = BRICK_GEOMETRY.rowStep;
const BRICK_COLUMN_STEP = BRICK_WIDTH + BRICK_HORIZONTAL_GAP;
const BRICK_LEFT = BRICK_AREA_PADDING;
export const BREAKFINITY_CONFIG = Object.freeze({
  runDuration: 60,
  maxRunDuration: 120,
  brickSpawnInterval: 10,
  additionalBrickQuantity: 1,
  maxActiveBricks: 60,
  baseBrickRows: 5,
  brickDestroyScore: 10,
  missedBallTimePenalty: 10,
  multiballRegenerationSeconds: 30,
  brickDescent: Object.freeze({
    intervalSeconds: 10,
    distanceRows: 1,
    animationSeconds: 0.25,
    warningSeconds: 2,
    lowerBoundary: PADDLE_Y - 28
  }),
  scoreTransferDuration: 1200
});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function brickVisualStage(health, maxHealth) {
  if (health <= 0) return "destroyed";
  const ratio = health / maxHealth;
  if (ratio >= 1) return "normal";
  return ratio >= 0.5 ? "damaged" : "critical";
}

export function scoreTransferValue(before, after, progress) {
  const normalized = clamp(progress, 0, 1);
  const eased = 1 - (1 - normalized) ** 3;
  return Math.round(before + (after - before) * eased);
}

export function compactUpgradeCost(cost) {
  if (cost < 1000) return formatWholeNumber(cost);
  const units = [
    [1_000_000, "M"],
    [1000, "K"]
  ];
  for (const [amount, suffix] of units) {
    if (cost < amount) continue;
    const compact = cost / amount;
    return `${Number.isInteger(compact) ? compact : compact.toFixed(1)}${suffix}`;
  }
  return formatWholeNumber(cost);
}

export class BreakfinityGame {
  constructor(progress = newProgress(), persist = () => true) {
    this.progress = { ...progress, currencyUnits: cashUnits(progress.currencyUnits) };
    this.persist = persist;
    this.reset();
  }

  get totalCurrency() { return wholeCash(this.progress.currencyUnits); }
  get runCurrency() { return wholeCash(this.runCurrencyUnits); }
  get baseScore() { return this.damage + this.bricksDestroyed * BREAKFINITY_CONFIG.brickDestroyScore; }
  get scoreSubtotal() { return this.baseScore + this.brickScoreBonus + this.comboScoreBonus + this.powerUpScoreBonus; }
  get scoreMultiplier() { return this.runScoreMultiplier; }
  get runScore() { return Number((this.scoreSubtotal * this.scoreMultiplier).toFixed(4)); }
  get liveStageScore() { return this.progress.stageScore + this.runScore; }
  get liveCampaignScore() { return this.progress.campaignScore + this.runScore; }
  get stageProgressRatio() { return clamp(this.liveStageScore / this.progress.stageTarget, 0, 1); }

  reset() {
    this.durationInputs = durationCalculation(this.progress);
    if (new URLSearchParams(location.search).has("breakfinityDebug")) {
      console.info("RUN DURATION DEBUG", {
        ...this.durationInputs,
        actualTimerInitialised: this.durationInputs.calculatedDuration
      });
    }
    this.runLevels = { ...this.progress.levels };
    this.ballDamage = ballDamage(this.progress);
    this.runDuration = this.durationInputs.calculatedDuration;
    this.runScoreMultiplier = permanentScoreMultiplier(this.progress);
    this.runRicochetFactor = ricochetFactor(this.progress);
    this.runRicochetScoreMultiplier = ricochetScoreMultiplier(this.progress);
    this.runPowerUpScoreMultiplier = powerUpScoreMultiplier(this.progress);
    this.runElementalEffectiveness = elementalEffectiveness(this.progress);
    this.runCurrencyMultiplier = currencyMultiplier(this.progress);
    this.runPowerUpDurationMultiplier = powerUpDurationMultiplier(this.progress);
    this.runCriticalChance = criticalChance(this.progress);
    this.runCriticalDamageMultiplier = criticalDamageMultiplier(this.progress);
    this.availableBrickRows = Math.min(BRICK_SLOT_ROWS, expandedArenaRows(this.progress));
    this.surgeSettings = this.progress.legacyEffects?.brickSurge || null;
    this.surgeCooldownRemaining = 0;
    this.runBallSpeedMultiplier = ballSpeedMultiplier(this.progress);
    this.runMultiballCount = multiballCount(this.progress);
    this.paddleWidth = Math.min(WIDTH * 0.48, PADDLE_WIDTH * (this.progress.legacyEffects?.paddleWidthMultiplier || 1));
    this.unlockedAbilityIds = new Set([
      ...ELEMENTAL_ABILITIES.filter(ability => hasAbility(this.progress, ability.id)).map(ability => ability.id),
      ...(this.progress.legacyEffects?.unlockedAbilities || [])
    ]);
    this.paddleX = (WIDTH - this.paddleWidth) / 2;
    this.bricks = [];
    this.particles = [];
    this.damage = 0;
    this.runCurrencyUnits = 0;
    this.runPlaytimeSeconds = 0;
    this.runPowerUpsCollected = 0;
    this.bricksDestroyed = 0;
    this.brickScoreBonus = 0;
    this.comboScoreBonus = 0;
    this.powerUpScoreBonus = 0;
    this.currentCombo = 0;
    this.bestCombo = 0;
    this.lastHitMultiplier = 1;
    this.floatingFeedback = [];
    this.powerUps = [];
    this.powerUpStates = new Map(ELEMENTAL_ABILITIES.map(ability =>
      [ability.id, "available"]
    ));
    this.activeAbilities = new Map();
    this.arcs = [];
    this.shockwaves = [];
    this.fireTransfers = [];
    this.ballTrail = [];
    this.pendingAbilityActivation = null;
    this.pendingMissedBallPenalty = null;
    this.pendingBrickSpawns = 0;
    this.timeRemaining = this.runDuration;
    this.spawnTimer = 0;
    this.brickSpawnInterval = brickProductionInterval(this.progress);
    this.brickDescentOffset = 0;
    this.brickDescentTimer = BREAKFINITY_CONFIG.brickDescent.intervalSeconds;
    this.brickDescentAnimation = null;
    this.brickDescentStopped = false;
    this.runStarted = false;
    this.multiballInitialized = false;
    this.multiballRegenerationCooldowns = [];
    this.state = this.progress.campaignComplete ? "complete" : "ready";
    this.missedBallPenaltyApplied = false;
    this.currentRunNumber = this.progress.stageRunsCompleted + 1;
    this.campaignCheckpoint = null;
    this.campaignCheckpointCycle = this.progress.cycle;
    this.campaignCheckpointStage = null;
    this.campaignCheckpointTarget = null;
    this.campaignCheckpointScore = 0;
    this.stageTargetReached = this.progress.stageTargetAchieved;
    this.pendingStageTargetAchieved = false;
    this.pendingUnlocks = [];
    this.scoreTransferred = false;
    this.previousTotalScore = this.progress.totalScore;
    this.previousCampaignScore = this.progress.campaignScore;
    this.completedRunScore = 0;
    this.isPersonalBest = false;
    this.parkBall();
    if (this.progress.campaignComplete) {
      this.scoreTransferred = true;
      this.campaignCheckpoint = this.progress.campaignVictory
        ? "campaign-victory"
        : "campaign-complete";
      this.campaignCheckpointCycle = this.progress.cycle;
      this.campaignCheckpointStage = this.progress.stage;
      this.campaignCheckpointTarget = this.progress.stageTarget;
      this.campaignCheckpointScore = this.progress.stageScore;
    }
    const initialBrickCount = Math.min(BREAKFINITY_CONFIG.maxActiveBricks, startingBrickCount(this.progress));
    for (let index = 0; index < initialBrickCount; index++) this.addBrick(null, false);
  }

  availableBrickPositions() {
    const occupied = new Set(this.bricks.map(brick => brick.index));
    const candidates = [];
    for (let row = 0; row < this.availableBrickRows; row++) {
      for (let column = 0; column < BRICK_SLOT_COLUMNS; column++) {
        const index = row * BRICK_SLOT_COLUMNS + column;
        if (occupied.has(index)) continue;
        const x = BRICK_LEFT + column * BRICK_COLUMN_STEP;
        const y = BRICK_AREA_TOP + row * BRICK_ROW_STEP + this.brickDescentOffset;
        if (y + BRICK_HEIGHT > BRICK_AREA_TOP + BRICK_AREA_HEIGHT) continue;
        candidates.push({ index, x, y });
      }
    }
    return candidates;
  }

  addBrick(index = null, animate = true, tierId = chooseCampaignBrickTier(
    this.progress.unlockedBrickTiers,
    this.progress.stage,
    this.ballDamage
  ).id) {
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
      dropRolled: false,
      spawnAge: animate ? 0 : SPAWN_ANIMATION
    });
    return true;
  }

  spawnBrick() {
    if (this.bricks.length >= BREAKFINITY_CONFIG.maxActiveBricks) return false;
    if (this.brickDescentAnimation) return false;
    return this.addBrick();
  }

  destroyBrick(brick) {
    if (!this.bricks.includes(brick)) return;
    const wasBurning = brick.burnRemaining > 0;
    this.bricks.splice(this.bricks.indexOf(brick), 1);
    if (wasBurning) this.spreadLegacyFire(brick);
    this.bricksDestroyed++;
    this.brickScoreBonus += brick.scoreBonus;
    this.applyPowerUpScoreAmplification(
      BREAKFINITY_CONFIG.brickDestroyScore + brick.scoreBonus
    );
    const earned = cashRewardUnits(brick.currencyReward, this.runCurrencyMultiplier);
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
    const replacementChance = this.progress.legacyEffects?.brickReplacementChance || 0;
    const multiplicationChance = brickMultiplicationChance(this.progress);
    const replacement = replacementChance > 0 && Math.random() < replacementChance ? 1 : 0;
    const multiplication = multiplicationChance > 0 && Math.random() < multiplicationChance ? 2 : 0;
    return replacement + multiplication;
  }

  spreadLegacyFire(source) {
    const chance = this.progress.legacyEffects?.flameSpreadChance || 0;
    if (!chance || Math.random() >= chance) return;
    const sourceX = source.x + BRICK_WIDTH / 2;
    const sourceY = source.y + BRICK_HEIGHT / 2;
    const targets = this.bricks
      .filter(brick => brick.burnRemaining <= 0)
      .filter(brick => Math.hypot(
        brick.x + BRICK_WIDTH / 2 - sourceX,
        brick.y + BRICK_HEIGHT / 2 - sourceY
      ) <= 62)
      .sort((a, b) =>
        Math.hypot(a.x - source.x, a.y - source.y) -
        Math.hypot(b.x - source.x, b.y - source.y)
      )
      .slice(0, this.progress.legacyEffects?.flameSpreadTargets || 0);
    for (const target of targets) {
      target.burnRemaining = POWER_UP_BALANCE.flame.duration;
      target.burnAccumulator = 0;
    }
  }

  flushBrickSpawns() {
    if (this.brickDescentAnimation) return;
    if (this.pendingBrickSpawns === 0 && this.bricks.length > 0) return;
    const requested = this.pendingBrickSpawns || (this.bricks.length === 0 ? 1 : 0);
    this.pendingBrickSpawns = 0;
    for (let index = 0; index < requested; index++) {
      if (!this.spawnBrick()) break;
    }
  }

  applyBrickDamage(brick, amount, { countComboScore = false, critical = false } = {}) {
    if (!this.bricks.includes(brick) || amount <= 0) return 0;
    const actual = Math.min(amount, brick.health);
    brick.health -= actual;
    this.damage += actual;
    if (countComboScore) {
      const ricochetBonus = this.currentCombo > 1
        ? actual * (ricochetScoreMultiplier(this.progress, this.currentCombo) - 1)
        : 0;
      const comboBonus = ricochetBonus;
      this.comboScoreBonus += comboBonus;
      this.applyPowerUpScoreAmplification(actual + comboBonus);
    } else {
      this.applyPowerUpScoreAmplification(actual);
    }
    this.floatingFeedback.push({
      x: brick.x + BRICK_WIDTH / 2,
      y: brick.y,
      damage: actual,
      combo: countComboScore ? this.currentCombo : 0,
      multiplier: countComboScore ? this.lastHitMultiplier : 1,
      critical,
      life: 0.85
    });
    if (brick.health <= 0) this.destroyBrick(brick);
    return actual;
  }

  applyPowerUpScoreAmplification(score) {
    if (this.activeAbilities.size === 0 || this.runPowerUpScoreMultiplier <= 1 || score <= 0) return;
    this.powerUpScoreBonus += score * (this.runPowerUpScoreMultiplier - 1);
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
    this.lastHitMultiplier = this.runRicochetFactor ** Math.max(0, ball.combo - 1);
    const critical = this.runCriticalChance > 0 && Math.random() < this.runCriticalChance;
    const collisionDamage = this.ballDamage * this.lastHitMultiplier *
      (this.activeAbilities.has("molten")
        ? (1 + (this.progress.legacyEffects?.moltenDamageBonus || 0)) *
          this.runElementalEffectiveness : 1) *
      (critical ? this.runCriticalDamageMultiplier : 1);
    const directDamage = collisionDamage *
      (this.activeAbilities.has("explosive")
        ? POWER_UP_BALANCE.explosive.directDamageMultiplier : 1);
    const baseCollisionDamage = Math.min(collisionDamage, brick.health);
    const damage = this.applyBrickDamage(
      brick,
      directDamage,
      { countComboScore: true, critical }
    );
    this.applyElementalCollision(brick, baseCollisionDamage);
    return damage;
  }

  applyElementalCollision(brick, collisionDamage) {
    if (this.activeAbilities.has("lightning")) this.applyLightning(brick, collisionDamage);
    if (this.activeAbilities.has("flame") && this.bricks.includes(brick)) {
      brick.burnRemaining = Math.max(
        brick.burnRemaining,
        POWER_UP_BALANCE.flame.duration * this.runPowerUpDurationMultiplier
      );
    }
    if (this.activeAbilities.has("explosive")) this.applyExplosion(brick, collisionDamage);
  }

  applyLightning(source, originalDamage) {
    const amount = Math.max(1, originalDamage * POWER_UP_BALANCE.lightning.damageMultiplier *
      this.runElementalEffectiveness);
    const eligible = this.bricks.filter(brick => brick !== source && brick.health > 0);
    for (let index = eligible.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [eligible[index], eligible[swapIndex]] = [eligible[swapIndex], eligible[index]];
    }
    const targets = eligible.slice(0, POWER_UP_BALANCE.lightning.targetCount);
    for (const target of targets) {
      this.arcs.push({
        x1: source.x + BRICK_WIDTH / 2, y1: source.y + BRICK_HEIGHT / 2,
        x2: target.x + BRICK_WIDTH / 2, y2: target.y + BRICK_HEIGHT / 2,
        life: 0.18,
        level: 1
      });
      this.applyBrickDamage(target, amount);
    }
  }

  applyExplosion(source, originalDamage) {
    const sourceRow = Math.floor(source.index / BRICK_SLOT_COLUMNS);
    const sourceColumn = source.index % BRICK_SLOT_COLUMNS;
    const x = source.x + BRICK_WIDTH / 2;
    const y = source.y + BRICK_HEIGHT / 2;
    const amount = Math.max(1, originalDamage * POWER_UP_BALANCE.explosive.damageMultiplier *
      this.runElementalEffectiveness);
    this.shockwaves.push({ x, y, life: 0.32, level: 1 });
    for (const target of [...this.bricks]) {
      if (target === source) continue;
      const targetRow = Math.floor(target.index / BRICK_SLOT_COLUMNS);
      const targetColumn = target.index % BRICK_SLOT_COLUMNS;
      if (Math.abs(targetRow - sourceRow) <= 1 &&
          Math.abs(targetColumn - sourceColumn) <= 1) {
        this.applyBrickDamage(target, amount);
      }
    }
  }

  maybeDropPowerUp(brick) {
    if (brick.dropRolled) return;
    brick.dropRolled = true;
    const unlocked = ELEMENTAL_ABILITIES.filter(ability =>
      this.unlockedAbilityIds.has(ability.id)
    );
    if (!unlocked.length || Math.random() >= POWER_UP_BALANCE.dropChance) return;
    const eligible = unlocked.filter(ability =>
      this.powerUpStates.get(ability.id) === "available"
    );
    if (!eligible.length) return;
    const ability = eligible[Math.floor(Math.random() * eligible.length)];
    this.powerUpStates.set(ability.id, "dropping");
    this.powerUps.push({
      abilityId: ability.id,
      x: brick.x + BRICK_WIDTH / 2,
      y: brick.y + BRICK_HEIGHT / 2,
      vy: POWER_UP_BALANCE.fallSpeed
    });
  }

  activateAbility(abilityId) {
    const ability = abilityDefinition(abilityId);
    if (!this.unlockedAbilityIds.has(abilityId)) return;
    if (this.powerUpStates.get(abilityId) !== "dropping" &&
        this.activeAbilities.has(abilityId)) return;
    this.activeAbilities.set(abilityId, ability.duration * this.runPowerUpDurationMultiplier);
    this.powerUpStates.set(abilityId, "active");
    this.pendingAbilityActivation = ability;
  }

  updateEffects(dt) {
    for (const [abilityId, remaining] of this.activeAbilities) {
      const next = Math.max(0, remaining - dt);
      if (next) this.activeAbilities.set(abilityId, next);
      else {
        this.activeAbilities.delete(abilityId);
        this.powerUpStates.set(abilityId, "available");
      }
    }
    for (const brick of [...this.bricks]) {
      if (brick.burnRemaining <= 0) continue;
      brick.burnRemaining = Math.max(0, brick.burnRemaining - dt);
      brick.burnAccumulator += dt;
      const ticks = Math.floor(brick.burnAccumulator);
      if (ticks > 0) {
        brick.burnAccumulator -= ticks;
        const burnDamage = Math.max(
          this.ballDamage * POWER_UP_BALANCE.flame.damageMultiplier,
          this.progress.legacyEffects?.flameDamagePerSecond || 0
        );
        this.applyBrickDamage(brick, ticks * burnDamage * this.runElementalEffectiveness);
      }
    }
    for (const arc of this.arcs) arc.life -= dt;
    this.arcs = this.arcs.filter(arc => arc.life > 0);
    for (const wave of this.shockwaves) wave.life -= dt;
    this.shockwaves = this.shockwaves.filter(wave => wave.life > 0);
    for (const transfer of this.fireTransfers) transfer.life -= dt;
    this.fireTransfers = this.fireTransfers.filter(transfer => transfer.life > 0);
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
        this.runPowerUpsCollected++;
        powerUp.caught = true;
      }
    }
    this.powerUps = this.powerUps.filter(powerUp => {
      const remains = !powerUp.caught &&
        powerUp.y < HEIGHT + POWER_UP_BALANCE.pickupSize;
      if (!remains && !powerUp.caught &&
          this.powerUpStates.get(powerUp.abilityId) === "dropping") {
        this.powerUpStates.set(powerUp.abilityId, "available");
      }
      return remains;
    });
  }

  completeRun() {
    if (this.scoreTransferred) return;
    this.scoreTransferred = true;
    this.previousTotalScore = this.progress.totalScore;
    this.previousCampaignScore = this.progress.campaignScore;
    this.completedRunScore = this.runScore;
    this.isPersonalBest = this.completedRunScore > this.progress.bestRunScore;
    const totalScore = this.previousTotalScore + this.completedRunScore;
    const unlocked = newlyUnlockedTiers(this.progress.campaignScore + this.completedRunScore, this.progress.unlockedBrickTiers);
    const campaignProgress = recordCampaignRun(this.progress, this.completedRunScore);
    const previousStats = this.progress.campaignStats || {};
    const campaignStats = {
      highestStage: Math.max(this.progress.stage, previousStats.highestStage || 1),
      runsCompleted: (previousStats.runsCompleted || 0) + 1,
      campaignScore: this.progress.campaignScore + this.completedRunScore,
      highestRunScore: Math.max(
        previousStats.highestRunScore || 0,
        this.completedRunScore
      ),
      totalDamage: (previousStats.totalDamage || 0) + this.damage,
      bricksDestroyed: (previousStats.bricksDestroyed || 0) + this.bricksDestroyed,
      bestCombo: Math.max(previousStats.bestCombo || 0, this.bestCombo),
      currencyEarned: (previousStats.currencyEarned || 0) + wholeCash(this.runCurrencyUnits),
      playtimeSeconds: (previousStats.playtimeSeconds || 0) + this.runPlaytimeSeconds,
      powerUpsCollected: (previousStats.powerUpsCollected || 0) +
        this.runPowerUpsCollected
    };
    if (campaignProgress.campaignVictory &&
        !this.progress.completedCampaignResult) {
      campaignProgress.completedCampaignResult = {
        submission_id: createSubmissionId(),
        completed_at: new Date().toISOString(),
        cycle_number: this.progress.cycle,
        isPersonalBest: campaignStats.campaignScore >
          (this.progress.bestCampaignScore || 0),
        ...campaignStats
      };
      campaignProgress.leaderboardSubmission = {
        status: "pending",
        rank: null
      };
    }
    this.campaignCheckpointStage = this.progress.stage;
    this.campaignCheckpointCycle = this.progress.cycle;
    this.campaignCheckpointTarget = this.progress.stageTarget;
    this.campaignCheckpointScore = this.progress.stageScore + this.completedRunScore;
    this.campaignCheckpoint = campaignProgress.checkpointOutcome;
    this.progress = {
      ...this.progress,
      ...campaignProgress,
      campaignStats,
      totalScore,
      bestRunScore: Math.max(this.progress.bestRunScore, this.completedRunScore),
      bestCampaignScore: Math.max(
        this.progress.bestCampaignScore || 0,
        campaignProgress.campaignVictory ? campaignStats.campaignScore : 0
      ),
      unlockedBrickTiers: campaignProgress.campaignComplete
        ? ["red"]
        : [
            ...this.progress.unlockedBrickTiers,
            ...unlocked.map(tier => tier.id)
          ]
    };
    if (!campaignProgress.campaignComplete) this.pendingUnlocks.push(...unlocked);
    this.state = "complete";
    this.multiballRegenerationCooldowns.length = 0;
    this.activeAbilities.clear();
    this.powerUps.length = 0;
    for (const abilityId of this.powerUpStates.keys()) {
      this.powerUpStates.set(abilityId, "available");
    }
    this.brickDescentAnimation = null;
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
      isAdditional: false,
      slotId: "main",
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
        isAdditional: true,
        slotId: `additional-${index}`,
        penetratedBricks: new Set()
      });
    }
  }

  scheduleMultiballRegeneration(ball) {
    if (!ball?.isAdditional || !ball.slotId || this.state !== "playing" ||
        this.multiballRegenerationCooldowns.some(cooldown =>
          cooldown.slotId === ball.slotId)) return;
    this.multiballRegenerationCooldowns.push({
      slotId: ball.slotId,
      remaining: BREAKFINITY_CONFIG.multiballRegenerationSeconds
    });
  }

  regenerateMultiball(cooldown) {
    if (this.state !== "playing" ||
        !cooldown?.slotId ||
        this.balls.some(ball => ball.slotId === cooldown.slotId) ||
        this.balls.length >= this.runMultiballCount) return false;
    const speed = SPEED * this.runBallSpeedMultiplier;
    const offset = (this.balls.length % 2 ? 1 : -1) * 18;
    const x = clamp(
      this.paddleX + this.paddleWidth / 2 + offset,
      BALL_RADIUS,
      WIDTH - BALL_RADIUS
    );
    const angle = 0.38;
    this.balls.push({
      x,
      y: PADDLE_Y - BALL_RADIUS - 2,
      vx: speed * Math.sin(angle),
      vy: -speed * Math.cos(angle),
      combo: 0,
      isAdditional: true,
      slotId: cooldown.slotId,
      penetratedBricks: new Set()
    });
    for (let index = 0; index < 10; index++) {
      const burstAngle = index * Math.PI / 5;
      this.particles.push({
        x,
        y: PADDLE_Y - BALL_RADIUS,
        vx: Math.cos(burstAngle) * 48,
        vy: Math.sin(burstAngle) * 48,
        life: 0.35,
        color: "#8bdbff"
      });
    }
    return true;
  }

  updateMultiballRegeneration(dt) {
    if (this.state !== "playing" || !this.runStarted || this.timeRemaining <= 0) return;
    for (const cooldown of [...this.multiballRegenerationCooldowns]) {
      cooldown.remaining -= dt;
      if (cooldown.remaining > 0 || !this.regenerateMultiball(cooldown)) continue;
      this.multiballRegenerationCooldowns.splice(
        this.multiballRegenerationCooldowns.indexOf(cooldown),
        1
      );
    }
  }

  movePaddle(x) {
    if (this.state === "complete") return;
    this.paddleX = clamp(x, 0, WIDTH - this.paddleWidth);
    if (this.state === "ready") this.parkBall();
  }

  launch() {
    if (this.state === "ready") {
      this.missedBallPenaltyApplied = false;
      if (!this.runStarted) {
        this.progress = { ...this.progress, runCount: this.progress.runCount + 1 };
        this.currentRunNumber = this.progress.stageRunsCompleted + 1;
        this.persist(this.progress);
      }
      this.addRunBalls();
      this.state = "playing";
      this.runStarted = true;
    }
  }

  beginBrickDescent() {
    if (this.brickDescentStopped || this.brickDescentAnimation ||
        this.state !== "playing" || !this.bricks.length) return false;
    const distance = BRICK_ROW_STEP *
      BREAKFINITY_CONFIG.brickDescent.distanceRows;
    const lowestBrick = Math.max(...this.bricks.map(brick =>
      brick.y + BRICK_HEIGHT));
    if (lowestBrick + distance > BREAKFINITY_CONFIG.brickDescent.lowerBoundary) {
      this.brickDescentStopped = true;
      this.brickDescentTimer = BREAKFINITY_CONFIG.brickDescent.intervalSeconds;
      return false;
    }
    this.brickDescentAnimation = {
      elapsed: 0,
      duration: BREAKFINITY_CONFIG.brickDescent.animationSeconds,
      distance,
      starts: new Map(this.bricks.map(brick => [brick, brick.y]))
    };
    return true;
  }

  updateBrickDescent(dt) {
    if (!this.runStarted || this.state !== "playing" || this.timeRemaining <= 0 ||
        this.brickDescentStopped) return;
    if (this.brickDescentAnimation) {
      this.brickDescentAnimation.elapsed += dt;
      const progress = clamp(
        this.brickDescentAnimation.elapsed /
          this.brickDescentAnimation.duration,
        0,
        1
      );
      const eased = progress * progress * (3 - 2 * progress);
      for (const brick of this.bricks) {
        const start = this.brickDescentAnimation.starts.get(brick);
        if (start !== undefined) {
          brick.y = start + this.brickDescentAnimation.distance * eased;
        }
      }
      if (progress >= 1) {
        this.brickDescentOffset += this.brickDescentAnimation.distance;
        this.brickDescentAnimation = null;
      }
      return;
    }
    this.brickDescentTimer = Math.max(0, this.brickDescentTimer - dt);
    if (this.brickDescentTimer === 0) {
      this.brickDescentTimer = BREAKFINITY_CONFIG.brickDescent.intervalSeconds;
      this.beginBrickDescent();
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
      this.runPlaytimeSeconds += activeElapsed;
      if (this.brickSpawnInterval) {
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
          const penetrating = this.activeAbilities.has("molten");
          if (penetrating && ball.penetratedBricks.has(brick.index)) continue;
          this.registerBrickHit(brick, ball);
          if (penetrating) {
            ball.penetratedBricks.add(brick.index);
            continue;
          }
          if (previousY + BALL_RADIUS <= brick.y ||
              previousY - BALL_RADIUS >= brick.y + BRICK_HEIGHT) {
            ball.vy = -ball.vy;
            ball.y = previousY;
          } else if (previousX + BALL_RADIUS <= brick.x || previousX - BALL_RADIUS >= brick.x + BRICK_WIDTH) {
            ball.vx = -ball.vx;
            ball.x = previousX;
          } else {
            const brickCenterY = brick.y + BRICK_HEIGHT / 2;
            if (ball.y <= brickCenterY) {
              ball.vy = -Math.abs(ball.vy);
              ball.y = brick.y - BALL_RADIUS - 0.01;
            } else {
              ball.vy = Math.abs(ball.vy);
              ball.y = brick.y + BRICK_HEIGHT + BALL_RADIUS + 0.01;
            }
          }
          break;
        }
        if (this.activeAbilities.has("molten")) {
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
          this.scheduleMultiballRegeneration(ball);
        }
      }
      this.balls = this.balls.filter(ball => !ball.lost);
      if (this.balls.length) {
        this.ball = this.balls[0];
      } else {
        this.applyMissedBallPenalty();
        if (this.state !== "complete") this.parkBall();
      }
    }
    if (this.state === "complete") return;
    for (const feedback of this.floatingFeedback) {
      feedback.y -= 20 * dt;
      feedback.life -= dt;
    }
    this.floatingFeedback = this.floatingFeedback.filter(feedback => feedback.life > 0);
    this.updateEffects(activeDt);
    this.updateMultiballRegeneration(activeDt);
    this.updatePowerUps(activeDt);
    this.updateBrickDescent(activeDt);
    this.updateBrickSurge(activeDt);
    this.flushBrickSpawns();
    this.checkStageTarget();
    if (this.runStarted && this.timeRemaining === 0) this.completeRun();
  }

  checkStageTarget() {
    if (this.pendingStageTargetAchieved || this.stageTargetReached ||
        this.liveStageScore < this.progress.stageTarget) return false;
    this.stageTargetReached = true;
    this.pendingStageTargetAchieved = true;
    return true;
  }

  updateBrickSurge(dt) {
    this.surgeCooldownRemaining = Math.max(0, this.surgeCooldownRemaining - dt);
    if (!this.runStarted || this.timeRemaining === 0 || !this.surgeSettings ||
        this.bricks.length >= 3 || this.surgeCooldownRemaining > 0) return;
    this.pendingBrickSpawns += this.surgeSettings.amount;
    this.surgeCooldownRemaining = this.surgeSettings.cooldown;
  }

  applyMissedBallPenalty() {
    if (this.state !== "playing" || this.missedBallPenaltyApplied) return false;
    this.missedBallPenaltyApplied = true;
    this.timeRemaining = Math.max(
      0,
      this.timeRemaining - BREAKFINITY_CONFIG.missedBallTimePenalty
    );
    this.pendingMissedBallPenalty = BREAKFINITY_CONFIG.missedBallTimePenalty;
    if (this.timeRemaining === 0) this.completeRun();
    else this.state = "ready";
    return true;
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
    const visualStage = brickVisualStage(brick.health, brick.maxHealth);
    const isGold = brick.tier === "gold";
    if (visualStage === "critical") ctx.globalAlpha *= 0.9 + 0.1 * (0.5 + 0.5 * Math.sin(time / 180));
    if (isGold && visualStage === "normal") {
      const metallic = ctx.createLinearGradient(
        -BRICK_WIDTH / 2,
        -BRICK_HEIGHT / 2,
        BRICK_WIDTH / 2,
        BRICK_HEIGHT / 2
      );
      metallic.addColorStop(0, "#6f4307");
      metallic.addColorStop(0.35, definition.color);
      metallic.addColorStop(0.52, "#f4cf62");
      metallic.addColorStop(0.68, definition.color);
      metallic.addColorStop(1, "#714608");
      ctx.fillStyle = metallic;
      ctx.shadowColor = "#e9b832";
      ctx.shadowBlur = 7;
    } else {
      ctx.fillStyle = visualStage === "normal" ? definition.color :
        visualStage === "damaged" ? definition.damaged : definition.critical;
    }
    roundedRect(ctx, -BRICK_WIDTH / 2, -BRICK_HEIGHT / 2, BRICK_WIDTH, BRICK_HEIGHT, 4);
    ctx.shadowBlur = 0;
    if (isGold) {
      ctx.strokeStyle = visualStage === "critical" ? "#c78c22" : "#ffe6a3";
      ctx.lineWidth = 1.25;
      roundedRect(ctx, -BRICK_WIDTH / 2 + 0.5, -BRICK_HEIGHT / 2 + 0.5,
        BRICK_WIDTH - 1, BRICK_HEIGHT - 1, 3.5);
      ctx.stroke();
    }
    ctx.fillStyle = visualStage === "normal" ? definition.highlight : definition.color;
    ctx.fillRect(-BRICK_WIDTH / 2 + 5, -BRICK_HEIGHT / 2 + 3, BRICK_WIDTH - 10, 2);
    if (isGold && visualStage === "normal") {
      ctx.fillStyle = "#fff7d0";
      ctx.fillRect(-BRICK_WIDTH / 2 + 7, -BRICK_HEIGHT / 2 + 3, 9, 2);
      ctx.fillStyle = "#7d4b08";
      ctx.globalAlpha *= 0.45;
      ctx.fillRect(-BRICK_WIDTH / 2 + 5, BRICK_HEIGHT / 2 - 4, BRICK_WIDTH - 10, 1);
      ctx.globalAlpha = Math.min(1, brick.spawnAge / SPAWN_ANIMATION);
    }
    if (visualStage === "critical") {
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
      const intensity = clamp(brick.burnRemaining /
        (POWER_UP_BALANCE.flame.duration * game.runPowerUpDurationMultiplier), 0, 1);
      ctx.fillStyle = `rgba(255, 79, 24, ${0.08 + intensity * 0.14})`;
      roundedRect(ctx, -BRICK_WIDTH / 2, -BRICK_HEIGHT / 2, BRICK_WIDTH, BRICK_HEIGHT, 4);
      ctx.strokeStyle = intensity > 0.5 ? "#ffb14a" : "#ff6b2a";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#ff4d1a";
      ctx.shadowBlur = 7 + intensity * 7;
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
        ctx.globalAlpha = 0.12 + intensity * 0.1;
        ctx.fillStyle = "#9ca2a7";
        ctx.beginPath();
        ctx.arc(-5 + index * 13, -BRICK_HEIGHT / 2 - lift - 8, 3 + lift * 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = "#8fa0aa";
        ctx.beginPath();
        ctx.arc(-7 + index * 15, -BRICK_HEIGHT / 2 - lift - 4, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (game.brickDescentAnimation) {
      ctx.globalAlpha = 0.42;
      ctx.shadowColor = "#e5ae4d";
      ctx.shadowBlur = 5;
      ctx.strokeStyle = "#f0c66f";
      ctx.lineWidth = 1.25;
      roundedRect(ctx, -BRICK_WIDTH / 2 - 1, -BRICK_HEIGHT / 2 - 1,
        BRICK_WIDTH + 2, BRICK_HEIGHT + 2, 5);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (game.state === "playing" && !game.brickDescentStopped &&
      !game.brickDescentAnimation &&
      game.brickDescentTimer <= BREAKFINITY_CONFIG.brickDescent.warningSeconds) {
    ctx.save();
    ctx.globalAlpha = 0.48 + 0.12 *
      Math.sin(game.brickDescentTimer * Math.PI);
    ctx.fillStyle = "#f1c56a";
    ctx.font = "800 10px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "1px";
    ctx.fillText("BRICKS DESCENDING", WIDTH / 2, 408);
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
  for (const transfer of game.fireTransfers) {
    ctx.save();
    ctx.globalAlpha = clamp(transfer.life / 0.28, 0, 1);
    ctx.strokeStyle = "#ff8b32";
    ctx.shadowColor = "#ff4d1a";
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(transfer.x1, transfer.y1);
    ctx.quadraticCurveTo(
      (transfer.x1 + transfer.x2) / 2,
      Math.min(transfer.y1, transfer.y2) - 9,
      transfer.x2,
      transfer.y2
    );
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
    const criticalScale = feedback.critical ? 1 + 0.16 * clamp(feedback.life / 0.85, 0, 1) : 1;
    ctx.translate(feedback.x, feedback.y);
    ctx.scale(criticalScale, criticalScale);
    ctx.shadowBlur = feedback.critical ? 14 : 8;
    ctx.shadowColor = feedback.critical ? "#f1d38c" : "#0b1526";
    ctx.fillStyle = feedback.critical ? "#ffe39b" : "#fff";
    ctx.font = feedback.critical ? "800 17px Segoe UI, Arial" : "700 12px Segoe UI, Arial";
    if (feedback.critical) {
      ctx.strokeStyle = "#f7dd9f";
      ctx.lineWidth = 1.5;
      ctx.globalAlpha *= 0.55;
      ctx.beginPath();
      ctx.arc(0, -5, 10 + (1 - feedback.life / 0.85) * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = clamp(feedback.life / 0.6, 0, 1);
    }
    ctx.fillText(formatWholeNumber(feedback.damage), 0, 0);
    if (feedback.critical) {
      ctx.fillStyle = "#f7c94d";
      ctx.font = "800 8px Segoe UI, Arial";
      ctx.fillText("CRITICAL!", 0, 11);
    }
    if (feedback.combo > 1) {
      ctx.fillStyle = feedback.multiplier > 1 ? "#f1d38c" : "#8fd8ff";
      ctx.font = "700 8px Segoe UI, Arial";
      const multiplier = feedback.multiplier > 1 ? ` · x${feedback.multiplier} DAMAGE` : "";
      ctx.fillText(`${feedback.combo} HIT COMBO${multiplier}`, 0, feedback.critical ? 22 : 11);
    }
    ctx.restore();
  }
  if (game.activeAbilities.has("flame")) {
    for (const point of game.ballTrail) {
      ctx.save();
      ctx.globalAlpha = clamp(point.life / 0.16, 0, 1);
      ctx.fillStyle = POWER_UP_VISUALS.flame.trail;
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_RADIUS * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  if (game.activeAbilities.has("explosive")) {
    for (let index = 0; index < game.ballTrail.length; index += 2) {
      const point = game.ballTrail[index];
      ctx.save();
      ctx.globalAlpha = clamp(point.life / 0.16, 0, 1) * 0.5;
      ctx.fillStyle = index % 4 ? POWER_UP_VISUALS.explosive.trail : POWER_UP_VISUALS.explosive.glow;
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_RADIUS * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  if (game.activeAbilities.has("molten")) {
    for (let index = 1; index < game.ballTrail.length; index += 2) {
      const point = game.ballTrail[index];
      ctx.save();
      ctx.globalAlpha = clamp(point.life / 0.16, 0, 1) * 0.42;
      ctx.fillStyle = POWER_UP_VISUALS.molten.trail;
      ctx.shadowColor = POWER_UP_VISUALS.molten.glow;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_RADIUS * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const hasMolten = game.activeAbilities.has("molten");
  const hasLightning = game.activeAbilities.has("lightning");
  const hasFlame = game.activeAbilities.has("flame");
  const hasExplosive = game.activeAbilities.has("explosive");
  const explosivePulse = hasExplosive ? 0.5 + 0.5 * Math.sin(time / 85) : 0;
  ctx.save();
  ctx.shadowBlur = 17;
  ctx.shadowColor = hasMolten ? POWER_UP_VISUALS.molten.glow
    : hasLightning ? POWER_UP_VISUALS.lightning.glow
      : hasFlame ? POWER_UP_VISUALS.flame.glow
        : hasExplosive ? POWER_UP_VISUALS.explosive.glow : "#37bfff";
  ctx.fillStyle = "#5ed1ff";
  roundedRect(ctx, game.paddleX, PADDLE_Y, game.paddleWidth, PADDLE_HEIGHT, 6);
  ctx.shadowColor = hasMolten ? POWER_UP_VISUALS.molten.glow
    : hasLightning ? POWER_UP_VISUALS.lightning.glow
      : hasFlame ? POWER_UP_VISUALS.flame.glow
        : hasExplosive ? POWER_UP_VISUALS.explosive.glow : "#fff";
  ctx.shadowBlur = hasExplosive ? 14 + explosivePulse * 16 : 18;
  ctx.fillStyle = hasMolten ? POWER_UP_VISUALS.molten.base
    : hasLightning ? POWER_UP_VISUALS.lightning.base
      : hasFlame ? POWER_UP_VISUALS.flame.base
        : hasExplosive ? POWER_UP_VISUALS.explosive.base : "#fff";
  for (const ball of game.balls) {
    if (hasMolten) {
      const shimmer = ctx.createRadialGradient(
        ball.x - 2, ball.y - 2, 1,
        ball.x, ball.y, BALL_RADIUS
      );
      shimmer.addColorStop(0, "#fff");
      shimmer.addColorStop(0.45, "#e6edf2");
      shimmer.addColorStop(1, "#7d8c99");
      ctx.fillStyle = shimmer;
    }
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    if (hasExplosive) {
      ctx.save();
      ctx.globalAlpha = 0.18 + explosivePulse * 0.22;
      ctx.strokeStyle = POWER_UP_VISUALS.explosive.glow;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_RADIUS + 2 + explosivePulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (hasLightning) {
      ctx.save();
      ctx.strokeStyle = POWER_UP_VISUALS.lightning.arc;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(ball.x - 5, ball.y - 2);
      ctx.lineTo(ball.x - 1, ball.y - 5);
      ctx.lineTo(ball.x + 1, ball.y - 1);
      ctx.lineTo(ball.x + 5, ball.y - 4);
      ctx.stroke();
      ctx.restore();
    }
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
  if (params.has("breakfinityTest")) window.breakfinityTestGame = game;
  storageRetry.addEventListener("click", () => persistProgress(game.progress));
  const canvas = document.querySelector("#arena");
  const ctx = canvas.getContext("2d");
  const gameShell = document.querySelector(".game-shell");
  const controls = document.querySelector("#controls");
  const message = document.querySelector("#message");
  const title = document.querySelector("#message-title");
  const hint = document.querySelector("#message-hint");
  const summary = document.querySelector("#run-summary");
  const gameOverExplanation = document.querySelector("#game-over-explanation");
  const startNextRun = document.querySelector("#start-next-run");
  const openUpgradesButton = document.querySelector("#open-upgrades");
  const upgradeScreen = document.querySelector("#upgrades-screen");
  const upgradeBalance = document.querySelector("#upgrade-balance");
  const skillTabs = document.querySelector("#skill-tabs");
  const skillPathsElement = document.querySelector("#skill-paths");
  const skillDiagnostics = document.querySelector("#skill-diagnostics");
  const upgradeModal = document.querySelector("#upgrade-modal");
  const upgradeModalPurchase = document.querySelector("#upgrade-modal-purchase");
  const upgradeModalMessage = document.querySelector("#upgrade-modal-message");
  const upgradeConfirmation = document.querySelector("#upgrade-confirmation");
  const developerMenu = document.querySelector(".developer-menu");
  const score = document.querySelector("#score");
  const damage = document.querySelector("#damage");
  const currency = document.querySelector("#currency");
  const timeRemaining = document.querySelector("#time-remaining");
  const unlockNotice = document.querySelector("#brick-unlock");
  const abilityStatus = document.querySelector("#ability-status");
  const headerLiveStatus = document.querySelector("#header-live-status");
  const multiballRespawnStatus = document.querySelector("#multiball-respawn-status");
  const multiballRespawnTime = document.querySelector("#multiball-respawn-time");
  const abilityActivation = document.querySelector("#ability-activation");
  const missedBallNotice = document.querySelector("#missed-ball-notice");
  const stageProgressFill = document.querySelector("#stage-progress-fill");
  const stageProgressLabel = document.querySelector("#stage-progress-label");
  const stageProgressValue = document.querySelector("#stage-progress-value");
  const targetAchievedNotice = document.querySelector("#target-achieved");
  const resetCampaignDialog = document.querySelector("#reset-campaign-dialog");
  const legacyReward = document.querySelector("#legacy-reward");
  const legacyChoices = document.querySelector("#legacy-choices");
  const legacyOverview = document.querySelector("#legacy-overview");
  const legacyOverviewContent = document.querySelector("#legacy-overview-content");
  const evolutionDiagnostics = document.querySelector("#evolution-diagnostics");
  const victoryScreen = document.querySelector("#victory-screen");
  const leaderboardScreen = document.querySelector("#leaderboard-screen");
  const leaderboardForm = document.querySelector("#leaderboard-form");
  const leaderboardName = document.querySelector("#leaderboard-name");
  const leaderboardCountry = document.querySelector("#leaderboard-country");
  const leaderboardMessage = document.querySelector("#leaderboard-submit-message");
  const leaderboardSubmit = document.querySelector("#submit-leaderboard-score");
  const keys = new Set();
  let pointer = null;
  let previousTime = null;
  let shownState = "";
  let shownDamage = -1;
  let shownScore = -1;
  let shownCurrency = -1;
  let shownTime = -1;
  let shownAbility = "";
  let shownMultiballRespawn = "";
  let upgradesOpen = false;
  let unlockNotificationActive = false;
  let unlockNoticeTimer = 0;
  let scoreAnimationFrame = 0;
  let scoreAnimationToken = 0;
  const unlockQueue = [];
  let selectedBranchId = "power";
  let legacyRewardSelecting = false;
  let modalReturnFocus = null;
  let confirmationTimer = 0;
  let missedBallNoticeTimer = 0;
  let targetAchievedTimer = 0;
  let leaderboardOpen = false;
  let victoryPresentationToken = 0;

  function branchNodes(branchId) {
    return buildSkillBranch(branchId);
  }

  function skillState(node) {
    if (node.comingSoon) return "coming-soon";
    if (activeNodeIds(game.progress).includes(node.id)) return "purchased";
    const owned = new Set(activeNodeIds(game.progress));
    return node.prerequisites.every(id => owned.has(id)) ? "available" : "locked";
  }

  function pathName(pathNodes) {
    const name = pathNodes[0].name.replace(/\s[IVXLCDM]+$/, "");
    return pathNodes[0].path === "duration" ? "Run Duration" : name;
  }

  function pathView(pathNodes, allNodes) {
    const purchasable = pathNodes.filter(node => !node.comingSoon);
    const purchased = purchasable.filter(node => skillState(node) === "purchased");
    const next = pathNodes.find(node => !node.comingSoon && skillState(node) !== "purchased");
    const lastPurchased = purchased[purchased.length - 1] || null;
    const state = !next ? (purchasable.length > 0 && purchased.length === purchasable.length ? "maxed" : "coming-soon")
      : skillState(next) === "available"
        ? (wholeCash(game.progress.currencyUnits) >= next.cost ? "available" : "insufficient")
        : "locked";
    const prerequisites = next?.prerequisites.length
      ? next.prerequisites.map(id => allNodes.find(node => node.id === id)?.name || id).join(", ")
      : next ? "None" : "";
    return { purchasable, purchased, next, lastPurchased, state, prerequisites };
  }

  function basePathEffect(path) {
    const effects = {
      damage: "2 base damage",
      critical: "5% critical chance, x2 critical damage",
      ricochet: "No ricochet multiplier",
      "power-ups": "No power-ups unlocked",
      duration: "60-second run",
      speed: "100% ball speed",
      multiball: "1 starting ball",
      "power-up-duration": "100% power-up duration",
      currency: "x1 cash",
      score: "x1 final score",
      "ricochet-score": "x1 consecutive-hit score",
      "power-up-score": "x1 active power-up score",
      production: "Brick production disabled",
      "starting-bricks": "6 starting bricks",
      "expanded-arena": "6 columns x 5 rows",
      multiplication: "0% extra-brick chance"
    };
    return effects[path] || "Not purchased";
  }

  function purchaseSkillNode(node) {
    if (!node || node.cost === null || skillState(node) !== "available" ||
        wholeCash(game.progress.currencyUnits) < node.cost) return false;
    const purchasedNodeIds = [...game.progress.purchasedNodeIds, node.id];
    const updated = {
      ...game.progress,
      currencyUnits: game.progress.currencyUnits - node.cost * CURRENCY_SCALE,
      levels: purchasedPathLevels(purchasedNodeIds),
      purchasedNodeIds
    };
    if (!persistProgress(updated)) return false;
    game.progress = updated;
    if (!game.runStarted && game.state === "ready") game.reset();
    renderSkillTree();
    refreshSkillDiagnostics();
    return true;
  }

  function renderSkillPathCards() {
    const branch = skillBranch(selectedBranchId);
    const nodes = branchNodes(selectedBranchId);
    const paths = orderedSkillPaths(selectedBranchId, nodes);
    skillPathsElement.replaceChildren(...paths.map(pathNodes => {
      const pathId = pathNodes[0].path;
      const view = pathView(pathNodes, nodes);
      const article = document.createElement("article");
      article.className = "skill-path";
      article.style.setProperty("--branch-color", branch.color);
      article.dataset.skillPath = pathId;

      const header = document.createElement("div");
      const heading = document.createElement("span");
      heading.className = "skill-path-heading";
      const name = document.createElement("span");
      name.className = "skill-path-name";
      name.textContent = pathName(pathNodes);
      heading.append(name);
      header.append(heading);
      const circles = document.createElement("span");
      circles.className = "path-node-row";
      for (const node of pathNodes) {
        const prerequisiteState = skillState(node);
        const nodeState = prerequisiteState === "available" &&
          wholeCash(game.progress.currencyUnits) < node.cost
          ? "insufficient" : prerequisiteState;
        const cell = document.createElement("span");
        cell.className = `path-node-cell ${nodeState}`;
        const circle = document.createElement("button");
        circle.type = "button";
        circle.className = `path-progress-node ${nodeState}`;
        circle.dataset.skillId = node.id;
        circle.dataset.level = `${node.level}`;
        const tier = document.createElement("span");
        tier.className = "path-node-tier";
        tier.textContent = ["I", "II", "III", "IV", "V"][node.level - 1];
        circle.append(tier);
        if (nodeState !== "purchased") {
          const cost = document.createElement("span");
          cost.className = "path-node-cost";
          cost.textContent = `$${compactUpgradeCost(node.cost)}`;
          cell.append(cost);
        }
        circle.title = `${node.name} · ${nodeState.replace("-", " ")}${node.cost === null ? "" : ` · Cost ${node.cost}`}`;
        circle.addEventListener("click", () => openUpgradeModal(node, nodes, view, branch, circle));
        cell.prepend(circle);
        circles.append(cell);
      }
      article.append(header, circles);
      return article;
    }));
  }

  function openUpgradeModal(node, allNodes, view, branch, trigger) {
    const state = skillState(node);
    modalReturnFocus = trigger;
    upgradeModal.style.setProperty("--branch-color", branch.color);
    document.querySelector("#upgrade-modal-kicker").textContent = branch.name;
    document.querySelector("#upgrade-modal-title").textContent = node.name.toUpperCase();
    document.querySelector("#upgrade-modal-description").textContent = node.description;
    document.querySelector("#upgrade-modal-current").textContent = state === "purchased"
      ? node.effect : view.lastPurchased?.effect || basePathEffect(node.path);
    document.querySelector("#upgrade-modal-next").textContent = state === "purchased"
      ? "Already purchased" : node.effect;
    document.querySelector("#upgrade-modal-cost").textContent = `$${formatWholeNumber(node.cost)}`;
    document.querySelector("#upgrade-modal-balance").textContent = displayCash(game.progress.currencyUnits);
    document.querySelector("#upgrade-modal-prerequisites").textContent = node.prerequisites
      .map(id => allNodes.find(item => item.id === id)?.name || id).join(", ") || "None";
    const canPurchase = node.id === view.next?.id && state === "available" &&
      wholeCash(game.progress.currencyUnits) >= node.cost;
    upgradeModalPurchase.disabled = !canPurchase;
    upgradeModalPurchase.textContent = state === "purchased" ? "PURCHASED" :
      canPurchase ? "PURCHASE" : state === "available" ? "INSUFFICIENT" : "LOCKED";
    upgradeModalMessage.textContent = state === "purchased" ? "This upgrade is already active."
      : state === "available" && !canPurchase
        ? `$${formatWholeNumber(Math.max(0, node.cost - wholeCash(game.progress.currencyUnits)))} more cash needed.`
        : state === "locked" ? `Requires ${node.prerequisites
          .map(id => allNodes.find(item => item.id === id)?.name || id).join(", ")}.`
          : "";
    upgradeModalPurchase.onclick = () => {
      if (!purchaseSkillNode(node)) {
        upgradeModalMessage.textContent = "Purchase could not be saved. Try again.";
        return;
      }
      closeUpgradeModal(false);
      showPurchaseConfirmation(node, branch.color);
    };
    upgradeModal.hidden = false;
    document.querySelector("#upgrade-modal-close").focus();
  }

  function closeUpgradeModal(restoreFocus = true) {
    if (upgradeModal.hidden) return;
    upgradeModal.hidden = true;
    if (restoreFocus && modalReturnFocus?.isConnected) modalReturnFocus.focus();
  }

  function showPurchaseConfirmation(node, color) {
    window.clearTimeout(confirmationTimer);
    upgradeConfirmation.style.setProperty("--branch-color", color);
    upgradeConfirmation.textContent = `${node.name.toUpperCase()} UNLOCKED`;
    upgradeConfirmation.hidden = false;
    const purchasedNode = skillPathsElement.querySelector(`[data-skill-id="${node.id}"]`);
    purchasedNode?.classList.add("just-unlocked");
    confirmationTimer = window.setTimeout(() => {
      upgradeConfirmation.hidden = true;
      purchasedNode?.classList.remove("just-unlocked");
    }, 1100);
  }

  function renderTreeEvolution() {
    const journey = brickEvolutionProgress(
      game.progress.campaignScore,
      game.progress.unlockedBrickTiers
    );
    const unlocked = new Set(BRICK_TIERS
      .filter(tier => tier.unlockScore <= game.progress.campaignScore)
      .map(tier => tier.id));
    document.querySelector("#tree-lifetime-score").textContent =
      journey.next
        ? `CAMPAIGN SCORE: ${formatWholeNumber(game.progress.campaignScore)} / ${formatWholeNumber(journey.next.unlockScore)}`
        : `CAMPAIGN SCORE: ${formatWholeNumber(game.progress.campaignScore)}`;
    document.querySelector("#tree-current-label").textContent = `CURRENT: ${journey.current.name.toUpperCase()}`;
    document.querySelector("#tree-next-label").textContent = journey.next
      ? `NEXT: ${journey.next.name.toUpperCase()}` : "ALL BRICKS UNLOCKED";
    const journeyElement = document.querySelector("#brick-evolution-journey");
    journeyElement.replaceChildren(...BRICK_TIERS.map(tier => {
      const item = document.createElement("span");
      item.className = "brick-evolution-step";
      item.style.setProperty("--brick-color", tier.highlight);
      item.classList.toggle("unlocked", unlocked.has(tier.id));
      item.classList.toggle("locked", !unlocked.has(tier.id));
      item.classList.toggle("current", tier.id === journey.current.id);
      item.classList.toggle("next", tier.id === journey.next?.id);
      item.innerHTML = `<i></i><strong>${tier.name.toUpperCase()}</strong><small>${formatWholeNumber(tier.unlockScore)}</small>`;
      return item;
    }));
    const fill = document.querySelector("#tree-evolution-fill");
    fill.style.width = `${journey.percent}%`;
    document.querySelector("#tree-evolution-target").textContent =
      journey.next
        ? `NEXT UNLOCK: ${formatWholeNumber(journey.nextMilestone)} · PROGRESS: ${Math.floor(journey.percent)}%`
        : "ALL BRICKS UNLOCKED! · PROGRESS: 100%";
    if (!journey.next) fill.style.width = "100%";
  }
  if (params.has("breakfinityTest")) {
    window.breakfinityTestRenderTreeEvolution = renderTreeEvolution;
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
        closeUpgradeModal(false);
        selectedBranchId = branch.id;
        renderSkillTree();
      });
      return button;
    }));
  }

  function refreshSkillTree() {
    renderSkillTabs();
    renderSkillPathCards();
    upgradeBalance.textContent = displayCash(game.progress.currencyUnits);
  }

  function renderSkillTree() {
    refreshSkillTree();
  }

  function refreshSkillDiagnostics() {
    const allNodeIds = new Set(SKILL_BRANCHES
      .flatMap(branch => buildSkillBranch(branch.id))
      .map(node => node.id));
    const ownershipMatches = game.progress.purchasedNodeIds.every(id => allNodeIds.has(id)) &&
      new Set(game.progress.purchasedNodeIds).size === game.progress.purchasedNodeIds.length;
    const migration = `Migration: ${ownershipMatches ? "VALID" : "RECONCILIATION REQUIRED"}`;
    skillDiagnostics.textContent = [migration, ...SKILL_BRANCHES.map(branch => {
      const nodes = branchNodes(branch.id);
      const owned = nodes.filter(node => activeNodeIds(game.progress).includes(node.id));
      const available = nodes.filter(node => skillState(node) === "available");
      return [
        `${branch.name} levels: ${JSON.stringify(game.progress.levels[branch.id])}`,
        `  Purchased: ${owned.map(node => node.id).join(", ") || "none"}`,
        `  Available: ${available.map(node => node.id).join(", ") || "none"}`,
        ...nodes.map(node => `  ${node.id} <- [${node.prerequisites.join(", ") || "root"}] => ${node.effect}`)
      ].join("\n");
    }), `Migration report:
${game.progress.migrationReport.map((item, index) =>
  `  ${index + 1}. ${item.previous}\n     Previous: ${item.previousEffect}\n     New: ${item.next} — ${item.nextEffect}\n     Difference: ${item.difference}`
).join("\n") || "  No legacy migration required."}

Elemental balancing:
  Drop chance: ${POWER_UP_BALANCE.dropChance * 100}%
  Lightning: ${POWER_UP_BALANCE.lightning.damageMultiplier * 100}% direct damage to ${POWER_UP_BALANCE.lightning.targetCount} targets, ${POWER_UP_BALANCE.lightning.duration}s
  Flame: ${POWER_UP_BALANCE.flame.damageMultiplier}x base damage per second for ${POWER_UP_BALANCE.flame.duration}s
  Explosive: x${POWER_UP_BALANCE.explosive.directDamageMultiplier} direct damage and ${POWER_UP_BALANCE.explosive.damageMultiplier * 100}% damage to eight grid neighbours
  Molten Lead: penetrates bricks for ${POWER_UP_BALANCE.molten.duration}s

Phase 4.7 price report:
${SKILL_BRANCHES.flatMap(branch =>
  orderedSkillPaths(branch.id).flatMap(path => path.map(node =>
    `  ${branch.name} / ${node.name}: ${PREVIOUS_UPGRADE_COSTS[branch.id][node.path][node.level - 1]} -> ${node.cost} (x${PHASE_47_PRICE_ADJUSTMENTS[node.level - 1]})`
  ))
).join("\n")}

Brick health report:
  Previous: 5/10/20/40/80/160/320
  Current: ${BRICK_TIERS.map(tier => tier.health).join("/")}
  Drop audit: one guarded 10% roll per destroyed brick`].join("\n\n");
  }

  function openUpgrades() {
    closeUpgradeModal(false);
    upgradesOpen = true;
    keys.clear();
    gameShell.classList.add("upgrades-active");
    message.hidden = true;
    upgradeScreen.hidden = false;
    selectedBranchId = "power";
    document.querySelector("#close-upgrades").hidden = game.progress.preRunShopPending;
    refreshSkillTree();
    refreshUpgradeProgressButton();
    const initialFocus = game.progress.preRunShopPending
      ? startNextRun : document.querySelector("#close-upgrades");
    initialFocus.focus();
  }
  function closeUpgrades() {
    if (game.progress.preRunShopPending) return;
    closeUpgradeModal(false);
    upgradesOpen = false;
    gameShell.classList.remove("upgrades-active");
    upgradeScreen.hidden = true;
    const runComplete = game.state === "complete";
    gameShell.classList.toggle("run-complete", runComplete);
    message.hidden = !runComplete;
    summary.hidden = !runComplete;
    if (runComplete) openUpgradesButton.focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }
  document.querySelector("#upgrade-modal-close").addEventListener("click", () => closeUpgradeModal());
  document.querySelector("#upgrade-modal-cancel").addEventListener("click", () => closeUpgradeModal());
  upgradeModal.addEventListener("click", event => {
    if (event.target === upgradeModal) closeUpgradeModal();
  });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && !upgradeModal.hidden) {
      event.preventDefault();
      closeUpgradeModal();
    }
  });
  openUpgradesButton.addEventListener("click", openUpgrades);
  document.querySelector("#close-upgrades").addEventListener("click", closeUpgrades);

  function refreshUpgradeProgressButton() {
    const startingCampaign = game.progress.preRunShopPending === true;
    const canContinue = startingCampaign ||
      game.state === "complete" && !game.progress.campaignComplete;
    startNextRun.hidden = !canContinue;
    startNextRun.disabled = !canContinue;
    startNextRun.textContent = startingCampaign ? `START STAGE ${game.progress.stage}`
      : game.campaignCheckpoint === "stage-complete"
        ? `START STAGE ${game.progress.stage + 1}` : "START NEXT RUN";
  }

  function refreshEvolutionDiagnostics() {
    const unlocked = game.progress.unlockedBrickTiers;
    const next = nextBrickTier(unlocked);
    evolutionDiagnostics.textContent = [
      `Unlocked: ${unlocked.join(", ")}`,
      `Highest: ${highestUnlockedTier(unlocked).name}`,
      `Next threshold: ${next ? `${next.name} at ${next.unlockScore}` : "All unlocked"}`,
      `Total score: ${game.progress.totalScore}`,
      `Personal best: ${formatWholeNumber(game.progress.bestRunScore)}`,
      `Lifetime best combo: ${game.progress.lifetimeBestCombo}`,
      "Scoring validation:",
      `  Damage: ${game.damage}`,
      `  Base score: ${game.baseScore}`,
      `  Brick bonuses: ${game.brickScoreBonus}`,
      `  Combo bonuses: ${game.comboScoreBonus}`,
      `  Permanent multiplier: x${game.scoreMultiplier}`,
      `  Final run score: ${game.runScore}`,
      `  Saved total score: ${game.progress.totalScore}`,
      `  Active abilities: ${Array.from(game.activeAbilities.keys()).map(id => abilityDefinition(id).name).join(", ") || "none"}`
      ,
      "Campaign validation:",
      `  Campaign: ${game.progress.campaignNumber}`,
      `  Cycle: ${game.progress.cycle}`,
      `  Stage: ${game.progress.stage}`,
      `  Campaign score: ${formatWholeNumber(game.progress.campaignScore)}`,
      `  Lifetime total score: ${formatWholeNumber(game.progress.totalScore)}`,
      `  Runs completed in stage: ${game.progress.stageRunsCompleted}`,
      `  Completed run scores: ${game.progress.stageRunScores.map(formatWholeNumber).join(", ") || "none"}`,
      `  Stage score: ${formatWholeNumber(game.progress.stageScore)}`,
      `  Campaign score: ${formatWholeNumber(game.progress.campaignScore)}`,
      `  Stage target: ${formatWholeNumber(game.progress.stageTarget)}`,
      `  Legacy reward eligible: ${game.progress.legacyRewardEligible}`,
      `  Legacy rewards claimed: ${game.progress.legacyRewardsClaimed}`,
      `  Normal purchased nodes: ${game.progress.purchasedNodeIds.join(", ") || "none"}`,
      `  Permanent Legacy nodes: ${game.progress.permanentNodeIds.join(", ") || "none"}`,
      `  Claimed Legacy node history: ${game.progress.legacyClaimedNodeIds.join(", ") || "none"}`,
      `  Active combined nodes: ${activeNodeIds(game.progress).join(", ") || "none"}`,
      "  Current spawn probabilities:",
      ...campaignSpawnProbabilities(
        game.progress.unlockedBrickTiers,
        game.progress.stage,
        game.ballDamage
      ).map(entry => `    ${brickTier(entry.id).name}: ${entry.weight.toFixed(1)}%`)
    ].join("\n");
  }

  function showNextUnlock() {
    if (unlockNotificationActive || unlockQueue.length === 0) return;
    unlockNotificationActive = true;
    const tier = unlockQueue.shift();
    unlockNotice.style.setProperty("--unlock-color", tier.highlight);
    document.querySelector("#unlock-name").textContent = tier.name.toUpperCase();
    document.querySelector("#unlock-details").textContent =
      `${formatWholeNumber(tier.health)} HP · $${formatWholeNumber(tier.baseCurrency)} Base Cash`;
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
    startNextRun.disabled = !enabled || game.state !== "complete" || game.progress.campaignComplete;
  }

  function animateTotalScoreTransfer() {
    const token = ++scoreAnimationToken;
    const before = game.previousCampaignScore;
    const after = game.progress.campaignScore;
    const previousElement = document.querySelector("#total-score-previous");
    const valueElement = document.querySelector("#total-score-value");
    previousElement.textContent = formatWholeNumber(before);
    valueElement.textContent = formatWholeNumber(before);
    valueElement.classList.add("score-transferring");
    setSummaryActionsEnabled(false);
    const startedAt = performance.now();
    function advance(now) {
      if (token !== scoreAnimationToken) return;
      const progress = Math.min(1, (now - startedAt) / BREAKFINITY_CONFIG.scoreTransferDuration);
      valueElement.textContent = formatWholeNumber(scoreTransferValue(before, after, progress));
      if (progress < 1) {
        scoreAnimationFrame = requestAnimationFrame(advance);
        return;
      }
      scoreAnimationFrame = 0;
      valueElement.textContent = formatWholeNumber(after);
      valueElement.classList.remove("score-transferring");
      setSummaryActionsEnabled(true);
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
    if (game.activeAbilities.size === 0) {
      abilityStatus.hidden = true;
      shownAbility = "";
      return;
    }
    const active = Array.from(game.activeAbilities.entries())
      .map(([id, remaining]) => ({ ...abilityDefinition(id), remaining }));
    const ability = active.at(-1);
    const seconds = active.map(item => `${item.id}:${Math.ceil(item.remaining)}`).join("|");
    const key = seconds;
    if (shownAbility === key) return;
    shownAbility = key;
    abilityStatus.hidden = false;
    abilityStatus.style.setProperty("--ability-color", ability.color);
    const abilityName = document.querySelector("#ability-name");
    const abilityTime = document.querySelector("#ability-time");
    if (active.length > 2) {
      const compactNames = {
        flame: "FLM",
        explosive: "EXP",
        lightning: "LGT",
        molten: "MLT"
      };
      abilityName.textContent = active.map(item =>
        `${compactNames[item.id] || item.shortName} ${Math.ceil(item.remaining)}`
      ).join(" · ");
      abilityTime.hidden = true;
    } else {
      abilityName.textContent = active.map(item => item.shortName).join(" + ");
      abilityTime.textContent = active.map(item =>
        `${Math.ceil(item.remaining)}s`
      ).join(" / ");
      abilityTime.hidden = false;
    }
  }

  function refreshHeaderLiveStatus() {
    const cooldowns = game.multiballRegenerationCooldowns;
    const nearest = cooldowns.reduce((value, cooldown) =>
      Math.min(value, cooldown.remaining), Infinity);
    const respawnKey = Number.isFinite(nearest)
      ? `${Math.ceil(nearest)}:${cooldowns.length}`
      : "";
    if (respawnKey !== shownMultiballRespawn) {
      shownMultiballRespawn = respawnKey;
      multiballRespawnStatus.hidden = !respawnKey;
      if (respawnKey) {
        const pending = cooldowns.length > 1 ? ` (${cooldowns.length})` : "";
        multiballRespawnTime.textContent = `${Math.ceil(nearest)}s${pending}`;
      }
    }
    headerLiveStatus.dataset.active = String(
      !abilityStatus.hidden || !multiballRespawnStatus.hidden
    );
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

  function showMissedBallPenalty() {
    const seconds = game.pendingMissedBallPenalty;
    if (seconds === null) return;
    game.pendingMissedBallPenalty = null;
    window.clearTimeout(missedBallNoticeTimer);
    document.querySelector("#missed-ball-notice span").textContent = `-${seconds} SECONDS`;
    missedBallNotice.hidden = false;
    missedBallNoticeTimer = window.setTimeout(() => {
      missedBallNotice.hidden = true;
    }, 1200);
  }
  if (params.has("breakfinityTest")) {
    window.breakfinityTestShowMissedBallPenalty = showMissedBallPenalty;
    window.breakfinityTestRefreshStageProgress = refreshStageProgress;
    window.breakfinityTestRefreshHeaderLiveStatus = () => {
      refreshAbilityStatus();
      refreshHeaderLiveStatus();
    };
  }

  function showTargetAchievement() {
    if (!game.pendingStageTargetAchieved) return;
    game.pendingStageTargetAchieved = false;
    window.clearTimeout(targetAchievedTimer);
    controls.classList.add("target-achieved");
    targetAchievedNotice.hidden = false;
    targetAchievedTimer = window.setTimeout(() => {
      targetAchievedNotice.hidden = true;
    }, 1200);
  }

  function refreshStageProgress() {
    const score = game.state === "complete" && game.campaignCheckpointStage
      ? game.campaignCheckpointScore : game.liveStageScore;
    const stage = game.campaignCheckpointStage || game.progress.stage;
    const target = game.campaignCheckpointTarget || game.progress.stageTarget;
    const ratio = Math.max(0, Math.min(1, score / target));
    const runInStage = game.state === "complete"
      ? Math.min(5, (game.progress.stageRunsCompleted || (game.campaignCheckpoint ? 5 : 0)))
      : game.progress.stageRunsCompleted + 1;
    stageProgressFill.style.width = `${ratio * 100}%`;
    const progressLabel =
      `CYCLE ${game.progress.cycle} · STAGE ${stage} · RUN ${Math.max(1, runInStage)}/5`;
    const progressValue =
      `${formatWholeNumber(score)} / ${formatWholeNumber(target)}`;
    stageProgressLabel.textContent = progressLabel;
    stageProgressValue.textContent = progressValue;
    controls.classList.toggle(
      "progress-compact",
      progressLabel.length + progressValue.length > 48
    );
    controls.classList.toggle("target-achieved", game.stageTargetReached || score >= target);
  }

  function showLegacyChoices() {
    const choices = game.progress.pendingLegacyChoices;
    legacyReward.hidden = choices.length === 0;
    gameOverExplanation.hidden = choices.length === 0;
    if (choices.length) {
      const completedCycle = game.campaignCheckpointCycle || game.progress.cycle;
      const failedStage = game.campaignCheckpointStage || game.progress.stage;
      const nextStage = regressionStage(failedStage);
      document.querySelector("#game-over-stage-missed").textContent =
        `STAGE ${failedStage} TARGET MISSED`;
      document.querySelector("#game-over-regression-copy").textContent =
        `You reached Stage ${failedStage}. Your permanent Legacy upgrades and saved cash will carry forward.`;
      document.querySelector("#game-over-next-cycle").textContent =
        `NEXT CYCLE: CYCLE ${completedCycle + 1} · STARTING STAGE ${nextStage} · Choose your Legacy`;
      openUpgradesButton.hidden = true;
      startNextRun.hidden = true;
      startNextRun.disabled = true;
    }
    const nodes = new Map(["power", "endurance", "fortune", "abundance"]
      .flatMap(branch => buildSkillBranch(branch))
      .map(node => [node.id, node]));
    legacyChoices.replaceChildren(...choices.map(id => {
      const node = nodes.get(id);
      if (!node) return document.createElement("span");
      const branch = skillBranch(node.branch);
      const grantedNodes = [...nodes.values()]
        .filter(item => item.branch === node.branch && item.path === node.path && item.level <= node.level)
        .sort((left, right) => left.level - right.level);
      const permanentIds = new Set(game.progress.permanentNodeIds || []);
      const ownedNodes = grantedNodes.filter(item => permanentIds.has(item.id));
      const newNodes = grantedNodes.filter(item => !permanentIds.has(item.id));
      const tierLabel = item => ["I", "II", "III", "IV", "V"][item.level - 1];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "legacy-choice";
      button.dataset.legacyId = id;
      button.style.setProperty("--branch-color", branch.color);
      const title = document.createElement("strong");
      title.textContent = node.name.toUpperCase();
      const permanence = document.createElement("small");
      permanence.textContent = "PERMANENT LEGACY";
      const unlockLabel = document.createElement("span");
      unlockLabel.className = "legacy-unlocks";
      unlockLabel.textContent = `Unlocks: ${grantedNodes.map(item => item.name).join(" + ")}`;
      const ownedLabel = document.createElement("span");
      ownedLabel.className = "legacy-owned";
      ownedLabel.textContent = `Already owned: ${ownedNodes.length
        ? ownedNodes.map(tierLabel).join(" + ") : "None"}`;
      const newLabel = document.createElement("span");
      newLabel.className = "legacy-new";
      newLabel.textContent = `New permanent unlock: ${newNodes.map(tierLabel).join(" + ")}`;
      button.append(title, permanence, unlockLabel, ownedLabel, newLabel);
      button.addEventListener("click", () => {
        if (legacyRewardSelecting) return;
        legacyRewardSelecting = true;
        legacyChoices.querySelectorAll("button").forEach(choice => {
          choice.disabled = true;
        });
        if (!startCampaignFromReward(id)) {
          legacyRewardSelecting = false;
          legacyChoices.querySelectorAll("button").forEach(choice => {
            choice.disabled = false;
          });
        }
      });
      return button;
    }));
  }
  if (params.has("breakfinityTest")) {
    window.breakfinityTestShowLegacyChoices = showLegacyChoices;
    window.breakfinityTestRenderVictoryScreen = renderVictoryScreen;
  }

  function formatPlaytime(seconds) {
    const rounded = Math.max(0, Math.round(seconds));
    const minutes = Math.floor(rounded / 60);
    return `${minutes}:${String(rounded % 60).padStart(2, "0")}`;
  }

  function renderVictoryScreen() {
    const result = game.progress.completedCampaignResult;
    const stats = result || game.progress.campaignStats;
    if (!result || !stats) return;
    document.querySelector("#victory-cycle").textContent =
      `CYCLE ${result.cycle_number}`;
    document.querySelector("#victory-personal-best").hidden =
      !result.isPersonalBest;
    const labels = [
      ["Highest Stage", stats.highestStage],
      ["Runs Completed", stats.runsCompleted],
      ["Highest Run", formatWholeNumber(stats.highestRunScore)],
      ["Total Damage", formatWholeNumber(stats.totalDamage)],
      ["Bricks Destroyed", formatWholeNumber(stats.bricksDestroyed)],
      ["Best Combo", formatWholeNumber(stats.bestCombo)],
      ["Currency Earned", `$${formatWholeNumber(stats.currencyEarned)}`],
      ["Active Time", formatPlaytime(stats.playtimeSeconds)],
      ["Power-ups Collected", formatWholeNumber(stats.powerUpsCollected)]
    ];
    document.querySelector("#victory-stats").replaceChildren(...labels.map(
      ([label, value]) => {
        const row = document.createElement("div");
        const term = document.createElement("dt");
        const detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = String(value);
        row.append(term, detail);
        return row;
      }
    ));
    const scoreElement = document.querySelector("#victory-final-score");
    const token = ++victoryPresentationToken;
    const targetScore = result.campaignScore;
    scoreElement.textContent = "0";
    const started = performance.now();
    function animate(now) {
      if (token !== victoryPresentationToken) return;
      const progress = Math.min(1, (now - started) / 1000);
      scoreElement.textContent = formatWholeNumber(
        Math.round(targetScore * (1 - (1 - progress) ** 3))
      );
      if (progress < 1) requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
    victoryScreen.hidden = false;
    victoryScreen.focus({ preventScroll: true });
    const submission = game.progress.leaderboardSubmission;
    document.querySelector("#victory-new-campaign").hidden =
      !game.progress.campaignVictory;
    if (submission?.status === "submitted") {
      leaderboardName.value = submission.player_name || "";
      leaderboardCountry.value = submission.country_code || "GB";
      leaderboardName.disabled = true;
      leaderboardCountry.disabled = true;
      leaderboardSubmit.disabled = true;
      leaderboardSubmit.textContent = "SCORE SUBMITTED";
      game.progress = {
        ...game.progress,
        pendingCampaignResults: (game.progress.pendingCampaignResults || [])
          .filter(result =>
            result.submission_id !== payload.submission_id
          )
      };
      if (!persistProgress(game.progress)) {
        throw new Error("The score was submitted but pending recovery could not be cleared.");
      }
      leaderboardMessage.textContent = `Submitted · Rank ${submission.rank}`;
    }
    playVictorySound();
  }

  function playVictorySound() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      const started = context.currentTime;
      [0, 0.12, 0.24].forEach((delay, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = [523.25, 659.25, 783.99][index];
        gain.gain.setValueAtTime(0.0001, started + delay);
        gain.gain.exponentialRampToValueAtTime(0.08, started + delay + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, started + delay + 0.28);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(started + delay);
        oscillator.stop(started + delay + 0.3);
      });
      window.setTimeout(() => context.close(), 900);
    } catch (error) {
      console.info("Victory sound unavailable.", error);
    }
  }

  function leaderboardPayload() {
    const result = game.progress.completedCampaignResult;
    if (!result) return null;
    return {
      schema_version: 1,
      submission_id: result.submission_id,
      player_id: playerId(storage),
      player_name: leaderboardName.value.trim(),
      country_code: leaderboardCountry.value,
      campaign_score: result.campaignScore,
      cycle_number: result.cycle_number,
      highest_stage: result.highestStage,
      runs_completed: result.runsCompleted,
      highest_run_score: result.highestRunScore,
      total_damage: result.totalDamage,
      bricks_destroyed: result.bricksDestroyed,
      best_combo: result.bestCombo,
      currency_earned: result.currencyEarned,
      playtime_seconds: Math.round(result.playtimeSeconds),
      power_ups_collected: result.powerUpsCollected
    };
  }

  async function submitVictoryScore(event) {
    event.preventDefault();
    const existing = game.progress.leaderboardSubmission;
    if (existing?.status === "submitted") {
      leaderboardMessage.textContent =
        `Already submitted · Rank ${existing.rank}`;
      return;
    }
    const payload = leaderboardPayload();
    if (!validLeaderboardPayload(payload)) {
      leaderboardMessage.classList.add("error");
      leaderboardMessage.textContent =
        "Enter a 2–24 character name and select a country.";
      return;
    }
    leaderboardSubmit.disabled = true;
    leaderboardMessage.classList.remove("error");
    leaderboardMessage.textContent = "Submitting score...";
    try {
      const saved = await submitLeaderboardScore(payload);
      const updated = {
        ...game.progress,
        leaderboardSubmission: {
          status: "submitted",
          rank: saved.rank,
          player_id: payload.player_id,
          player_name: payload.player_name,
          country_code: payload.country_code
        }
      };
      if (!persistProgress(updated)) throw new Error("The score was submitted but could not be saved locally.");
      game.progress = updated;
      leaderboardMessage.textContent = `Submitted · Rank ${saved.rank}`;
      leaderboardName.disabled = true;
      leaderboardCountry.disabled = true;
      leaderboardSubmit.textContent = "SCORE SUBMITTED";
    } catch (error) {
      console.error("Could not submit Breakfinity leaderboard score.", error);
      if (params.has("breakfinityDebug")) {
        console.error("Breakfinity leaderboard diagnostics", {
          httpStatus: error.httpStatus || null,
          databaseCode: error.databaseCode || null,
          databaseHint: error.databaseHint || null,
          message: error.message,
          response: error.databaseResponse || null
        });
      }
      leaderboardMessage.classList.add("error");
      leaderboardMessage.textContent = params.has("breakfinityDebug")
        ? `Submission failed${error.httpStatus ? ` (HTTP ${error.httpStatus})` : ""}: ${error.databaseCode ? `${error.databaseCode} — ` : ""}${error.message}`
        : "Submission failed. Your result is saved; try again.";
    } finally {
      leaderboardSubmit.disabled =
        game.progress.leaderboardSubmission?.status === "submitted";
    }
  }

  async function renderLeaderboard() {
    leaderboardScreen.hidden = false;
    gameShell.classList.add("leaderboard-active");
    leaderboardOpen = true;
    keys.clear();
    previousTime = null;
    const status = document.querySelector("#leaderboard-status");
    status.textContent = "Loading scores...";
    const rows = document.querySelector("#leaderboard-rows");
    rows.replaceChildren();
    const pendingButton = document.querySelector("#submit-pending-result");
    const hasPending = (game.progress.pendingCampaignResults || []).length > 0;
    pendingButton.hidden = !hasPending;
    try {
      const entries = await fetchLeaderboard(100);
      status.textContent = entries.length
        ? `${entries.length} ranked campaign${entries.length === 1 ? "" : "s"}`
        : "No completed campaigns yet.";
      const currentId = game.progress.leaderboardSubmission?.player_id ||
        (storage.getItem("breakfinity.leaderboard.player.v1") || "");
      rows.replaceChildren(...entries.map(entry => {
        const row = document.createElement("tr");
        if (entry.player_id === currentId) row.classList.add("current-player");
        const values = [
          String(entry.rank),
          entry.player_name,
          countryFlag(entry.country_code),
          formatWholeNumber(entry.campaign_score),
          String(entry.cycle_number)
        ];
        values.forEach(value => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
        return row;
      }));
    } catch (error) {
      console.error("Could not load Breakfinity leaderboard.", error);
      status.textContent =
        "Leaderboard unavailable. Please retry after the database migration is applied.";
    }

    document.querySelector("#close-leaderboard").focus({ preventScroll: true });
  }

  function restorePendingVictoryResult() {
    const pending = [...(game.progress.pendingCampaignResults || [])].at(-1);
    if (!pending) return;
    game.progress = {
      ...game.progress,
      completedCampaignResult: pending,
      leaderboardSubmission: { status: "pending", rank: null }
    };
    if (!persistProgress(game.progress)) return;
    leaderboardOpen = false;
    leaderboardScreen.hidden = true;
    gameShell.classList.remove("leaderboard-active");
    victoryScreen.hidden = false;
    gameShell.classList.add("victory-active");
    document.querySelector("#victory-new-campaign").hidden = true;
    renderVictoryScreen();
  }

  function closeLeaderboard() {
    leaderboardOpen = false;
    leaderboardScreen.hidden = true;
    gameShell.classList.remove("leaderboard-active");
    previousTime = null;
    canvas.focus({ preventScroll: true });
  }

  function refreshRunSummaryProgress() {
    const displayCycle = game.campaignCheckpointCycle || game.progress.cycle;
    const displayStage = game.campaignCheckpointStage || game.progress.stage;
    const displayTarget = game.campaignCheckpointTarget || game.progress.stageTarget;
    const displayStageScore = game.campaignCheckpointScore || game.progress.stageScore;
    const displayRun = game.campaignCheckpoint ? 5 : game.progress.stageRunsCompleted;
    document.querySelector("#summary-stage-label").textContent =
      `CYCLE ${displayCycle} - STAGE ${displayStage} - RUN ${Math.max(1, displayRun)}/5`;
    document.querySelector("#summary-stage-score").textContent =
      `${formatWholeNumber(displayStageScore)} / ${formatWholeNumber(displayTarget)}`;
    const reached = displayStageScore >= displayTarget;
    const ratio = Math.min(100, Math.max(0, displayStageScore / displayTarget * 100));
    const stageProgress = document.querySelector("#summary-stage-progress");
    stageProgress.classList.toggle("target-achieved", reached);
    stageProgress.classList.toggle("target-missed", !reached &&
      displayRun >= 5 && game.state === "complete");
    document.querySelector("#summary-stage-progress-title").textContent =
      `STAGE ${displayStage} PROGRESS`;
    document.querySelector("#summary-stage-progress-values").textContent =
      `${formatWholeNumber(displayStageScore)} / ${formatWholeNumber(displayTarget)}`;
    document.querySelector("#summary-stage-progress-fill").style.width =
      `${ratio}%`;
    document.querySelector("#summary-stage-progress-state").textContent =
      reached ? "TARGET ACHIEVED!" :
        `${formatWholeNumber(displayTarget - displayStageScore)} remaining`;
  }
  if (params.has("breakfinityTest")) {
    window.breakfinityTestRefreshRunSummaryProgress = refreshRunSummaryProgress;
  }

  function renderLegacyOverview() {
    const permanentIds = new Set(game.progress.permanentNodeIds || []);
    legacyOverviewContent.replaceChildren(...SKILL_BRANCHES.map(branch => {
      const section = document.createElement("section");
      section.className = "legacy-overview-branch";
      section.style.setProperty("--branch-color", branch.color);
      const heading = document.createElement("h3");
      heading.textContent = branch.name;
      section.append(heading);
      const ownedPaths = orderedSkillPaths(branch.id)
        .map(path => path.filter(node => permanentIds.has(node.id)))
        .filter(path => path.length > 0);
      if (!ownedPaths.length) {
        const empty = document.createElement("p");
        empty.className = "legacy-overview-empty";
        empty.textContent = "No permanent nodes owned";
        section.append(empty);
        return section;
      }
      for (const ownedNodes of ownedPaths) {
        const path = document.createElement("div");
        path.className = "legacy-owned-path";
        const highest = ownedNodes.at(-1);
        const title = document.createElement("strong");
        title.textContent = pathName(ownedNodes);
        const tiers = document.createElement("span");
        tiers.textContent = `Owned tiers: ${ownedNodes.map(node =>
          ["I", "II", "III", "IV", "V"][node.level - 1]).join(" + ")}`;
        const highestLabel = document.createElement("span");
        highestLabel.className = "legacy-highest";
        highestLabel.textContent = `Highest: ${highest.name}`;
        const effect = document.createElement("span");
        effect.className = "legacy-effect";
        effect.textContent = `Granted effects: ${ownedNodes.map(node => node.effect).join("; ")}`;
        path.append(title, tiers, highestLabel, effect);
        section.append(path);
      }
      return section;
    }));
  }

  function openLegacyOverview() {
    renderLegacyOverview();
    legacyOverview.hidden = false;
    document.querySelector("#close-legacy-overview").focus({ preventScroll: true });
  }

  function closeLegacyOverview() {
    legacyOverview.hidden = true;
    document.querySelector("#view-owned-legacy").focus({ preventScroll: true });
  }

  document.querySelector("#view-owned-legacy").addEventListener("click", openLegacyOverview);
  document.querySelector("#close-legacy-overview").addEventListener("click", closeLegacyOverview);
  if (params.has("breakfinityTest")) {
    window.breakfinityTestOpenLegacyOverview = openLegacyOverview;
    window.breakfinityTestCloseLegacyOverview = closeLegacyOverview;
  }

  function startCampaignFromReward(legacyUpgradeId = null) {
    if (!game.progress.campaignComplete ||
        !game.progress.legacyRewardEligible ||
        !game.progress.pendingLegacyChoices.length) return false;
    clearScorePresentation();
    const updated = startNewCampaign(game.progress, legacyUpgradeId);
    if (!persistProgress(updated)) return false;
    game.progress = updated;
    game.reset();
    shownState = "";
    previousTime = null;
    keys.clear();
    message.hidden = false;
    summary.hidden = true;
    legacyReward.hidden = true;
    openUpgradesButton.hidden = false;
    openUpgradesButton.disabled = false;
    gameOverExplanation.hidden = true;
    controls.classList.remove("target-achieved");
    refreshStageProgress();
    openUpgrades();
    legacyRewardSelecting = false;
    return true;
  }

  function abandonCurrentCampaign() {
    const updated = abandonCampaign(game.progress);
    if (!persistProgress(updated)) return false;
    game.progress = updated;
    game.reset();
    shownState = "";
    previousTime = null;
    keys.clear();
    legacyReward.hidden = true;
    legacyOverview.hidden = true;
    refreshStageProgress();
    return true;
  }

  function resetGame() {
    clearScorePresentation();
    game.reset();
    previousTime = null;
    keys.clear();
    upgradesOpen = false;
    gameShell.classList.remove("upgrades-active");
    window.clearTimeout(missedBallNoticeTimer);
    window.clearTimeout(targetAchievedTimer);
    missedBallNotice.hidden = true;
    targetAchievedNotice.hidden = true;
    controls.classList.remove("target-achieved");
    upgradeScreen.hidden = true;
    shownState = "";
    developerMenu.open = false;
    legacyOverview.hidden = true;
    canvas.focus({ preventScroll: true });
  }
  developerMenu.hidden = !params.has("breakfinityDebug");
  developerMenu.addEventListener("toggle", () => {
    refreshEvolutionDiagnostics();
    refreshSkillDiagnostics();
  });
  document.querySelector("#reset-run").addEventListener("click", resetGame);
  document.querySelector("#reset-upgrades").addEventListener("click", () => {
    if (!window.confirm("Reset all upgrade purchases? Cash will be kept.")) return;
    const fresh = newProgress();
    const updated = {
      ...game.progress,
      levels: fresh.levels,
      purchasedNodeIds: [],
      legacyEffects: fresh.legacyEffects,
      migrationReport: fresh.migrationReport
    };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    if (!game.runStarted && game.state === "ready") game.reset();
    if (upgradesOpen) refreshSkillTree();
    refreshSkillDiagnostics();
    developerMenu.open = false;
  });
  document.querySelector("#reset-currency").addEventListener("click", () => {
    if (!window.confirm("Reset all saved cash? Upgrades will be kept.")) return;
    const updated = { ...game.progress, currencyUnits: 0 };
    if (!persistProgress(updated)) return;
    game.progress = updated;
    if (upgradesOpen) refreshSkillTree();
    developerMenu.open = false;
  });
  document.querySelector("#reset-all").addEventListener("click", () => {
    if (!window.confirm("Reset ALL Breakfinity progress, including skill nodes, cash, run count and brick evolution?")) return;
    const updated = newProgress();
    if (!persistProgress(updated)) return;
    game.progress = updated;
    resetGame();
  });
  document.querySelector("#reset-evolution").addEventListener("click", () => {
    if (!window.confirm("Reset all brick evolution unlocks, total score and personal best? Upgrades and cash will be kept.")) return;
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
    resetCampaignDialog.hidden = false;
    document.querySelector("#cancel-reset-campaign").focus();
  });
  document.querySelector("#cancel-reset-campaign").addEventListener("click", () => {
    resetCampaignDialog.hidden = true;
    document.querySelector("#new-game").focus();
  });
  document.querySelector("#confirm-reset-campaign").addEventListener("click", () => {
    resetCampaignDialog.hidden = true;
    if (!abandonCurrentCampaign()) return;
    resetGame();
  });
  function continueFromSkillTree() {
    const startingCampaign = game.progress.preRunShopPending === true;
    if (!upgradesOpen ||
        !startingCampaign && (game.state !== "complete" || game.progress.campaignComplete) ||
        startNextRun.disabled) return;
    startNextRun.disabled = true;
    clearScorePresentation();
    const updated = startingCampaign
      ? { ...game.progress, preRunShopPending: false }
      : advanceCampaignCheckpoint(game.progress);
    if (!persistProgress(updated)) {
      startNextRun.disabled = false;
      return;
    }
    game.progress = updated;
    game.reset();
    controls.classList.remove("target-achieved");
    targetAchievedNotice.hidden = true;
    previousTime = null;
    keys.clear();
    upgradesOpen = false;
    gameShell.classList.remove("upgrades-active", "run-complete");
    upgradeScreen.hidden = true;
    summary.hidden = true;
    message.hidden = false;
    shownState = "";
    refreshStageProgress();
    canvas.focus({ preventScroll: true });
  }
  startNextRun.addEventListener("click", continueFromSkillTree);

  leaderboardCountry.replaceChildren(...BREAKFINITY_COUNTRIES.map(([code, name]) => {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = `${countryFlag(code)} ${name}`.trim();
    return option;
  }));
  leaderboardCountry.value = "GB";
  leaderboardForm.addEventListener("submit", submitVictoryScore);
  document.querySelector("#open-leaderboard").addEventListener("click", renderLeaderboard);
  document.querySelector("#victory-view-leaderboard").addEventListener("click", renderLeaderboard);
  document.querySelector("#close-leaderboard").addEventListener("click", closeLeaderboard);
  document.querySelector("#submit-pending-result")
    .addEventListener("click", restorePendingVictoryResult);
  document.querySelector("#victory-new-campaign").addEventListener("click", () => {
    if (!game.progress.campaignVictory) return;
    const updated = startCampaignAfterVictory(game.progress);
    if (!persistProgress(updated)) return;
    game.progress = updated;
    victoryPresentationToken++;
    victoryScreen.hidden = true;
    gameShell.classList.remove("victory-active", "run-complete", "leaderboard-active");
    game.reset();
    shownState = "";
    previousTime = null;
    openUpgrades();
  });

  function movePaddleForPointer(clientX, element) {
    const rect = element.getBoundingClientRect();
    game.movePaddle((clientX - rect.left) * WIDTH / rect.width - game.paddleWidth / 2);
  }
  canvas.addEventListener("pointermove", event => {
    if (upgradesOpen || event.pointerType !== "mouse") return;
    movePaddleForPointer(event.clientX, canvas);
  });
  canvas.addEventListener("pointerup", event => {
    if (!upgradesOpen && event.pointerType === "touch") game.launch();
  });
  canvas.addEventListener("click", () => { if (!upgradesOpen) game.launch(); });
  for (const gameplaySurface of [canvas, controls]) {
    gameplaySurface.addEventListener("touchmove", event => {
      if (!upgradesOpen && event.cancelable) event.preventDefault();
    }, { passive: false });
    gameplaySurface.addEventListener("gesturestart", event => {
      if (!upgradesOpen) event.preventDefault();
    }, { passive: false });
    gameplaySurface.addEventListener("gesturechange", event => {
      if (!upgradesOpen) event.preventDefault();
    }, { passive: false });
    gameplaySurface.addEventListener("dblclick", event => {
      if (!upgradesOpen) event.preventDefault();
    });
  }
  controls.addEventListener("pointerdown", event => {
    if (upgradesOpen || pointer || event.pointerType === "mouse") return;
    pointer = { id: event.pointerId, x: event.clientX, startX: event.clientX };
    controls.setPointerCapture(event.pointerId);
  });
  controls.addEventListener("pointermove", event => {
    if (upgradesOpen) return;
    if (event.pointerType === "mouse") {
      movePaddleForPointer(event.clientX, controls);
      return;
    }
    if (!pointer || pointer.id !== event.pointerId) return;
    game.movePaddle(game.paddleX +
      (event.clientX - pointer.x) * WIDTH / canvas.getBoundingClientRect().width);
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
  window.addEventListener("resize", () => { previousTime = null; });
  window.visualViewport?.addEventListener("resize", () => { previousTime = null; });

  function frame(time) {
    if (document.hidden) {
      previousTime = null;
      requestAnimationFrame(frame);
      return;
    }
    const elapsed = previousTime === null ? 0 : (time - previousTime) / 1000;
    const dt = Math.min(elapsed, 0.05);
    previousTime = time;
    if (upgradesOpen || leaderboardOpen) {
      requestAnimationFrame(frame);
      return;
    }
    const direction = Number(keys.has("arrowright") || keys.has("d")) - Number(keys.has("arrowleft") || keys.has("a"));
    if (direction) game.movePaddle(game.paddleX + direction * WIDTH * dt);
    game.update(dt, elapsed);
    refreshAbilityStatus();
    refreshHeaderLiveStatus();
    showAbilityActivation();
    showMissedBallPenalty();
    showTargetAchievement();
    refreshStageProgress();
    if (shownState !== game.state) {
      shownState = game.state;
      message.hidden = upgradesOpen || game.state === "playing";
      const complete = game.state === "complete";
      gameShell.classList.toggle("run-complete", complete);
      title.textContent = complete
        ? game.campaignCheckpoint === "stage-complete" ? "STAGE COMPLETE"
          : game.campaignCheckpoint === "campaign-complete"
            ? `CYCLE ${game.campaignCheckpointCycle} COMPLETE`
            : "RUN COMPLETE"
        : "TAP TO START";
      hint.hidden = complete;
      summary.hidden = !complete;
      message.classList.toggle("message-complete", complete);
      if (complete) {
        if (game.campaignCheckpoint === "campaign-victory") {
          gameShell.classList.add("victory-active");
          renderVictoryScreen();
          summary.hidden = true;
          message.hidden = true;
          openUpgradesButton.hidden = true;
          keys.clear();
          return requestAnimationFrame(frame);
        }
        if (game.campaignCheckpoint === "campaign-complete") {
          const campaignBadge = document.createElement("small");
          campaignBadge.textContent = "TARGET MISSED · GAME OVER";
          title.append(campaignBadge);
        }
        renderTreeEvolution();
        unlockQueue.length = 0;
        unlockNotice.hidden = true;
        unlockNotificationActive = false;
        refreshRunSummaryProgress();
        document.querySelector("#run-complete-kicker").textContent =
          game.campaignCheckpoint === "stage-complete" ? "STAGE COMPLETE" :
            game.progress.campaignComplete ? "CAMPAIGN COMPLETE" : "RUN RESULTS";
        document.querySelector("#total-score-run").textContent = formatWholeNumber(game.runScore);
        document.querySelector("#summary-damage").textContent = formatWholeNumber(game.damage);
        document.querySelector("#summary-bricks").textContent = formatWholeNumber(game.bricksDestroyed);
        document.querySelector("#summary-combo").textContent = formatWholeNumber(game.bestCombo);
        document.querySelector("#summary-base-score").textContent = formatWholeNumber(game.baseScore);
        document.querySelector("#summary-brick-bonus").textContent = `+${formatWholeNumber(game.brickScoreBonus)}`;
        document.querySelector("#summary-combo-bonus").textContent = `+${formatWholeNumber(game.comboScoreBonus)}`;
        document.querySelector("#summary-power-up-bonus").textContent = `+${formatWholeNumber(game.powerUpScoreBonus)}`;
        document.querySelector("#summary-score-multiplier").textContent = `x${game.scoreMultiplier}`;
        const formattedRunScore = formatWholeNumber(game.runScore);
        document.querySelector("#summary-final-score").textContent = formattedRunScore;
        document.querySelector("#summary-final-score-secondary").textContent = formattedRunScore;
        if (game.isPersonalBest) {
          const badge = document.createElement("small");
          badge.textContent = "NEW PERSONAL BEST";
          title.append(badge);
        }
        document.querySelector("#summary-currency").textContent = displayCash(game.runCurrencyUnits);
        document.querySelector("#summary-duration").textContent = formatTime(game.runDuration);
        openUpgradesButton.hidden = game.progress.campaignComplete;
        legacyReward.hidden = true;
        if (game.progress.campaignComplete) {
          gameOverExplanation.hidden = false;
          showLegacyChoices();
        } else {
          gameOverExplanation.hidden = true;
        }
        refreshUpgradeProgressButton();
        animateTotalScoreTransfer();
        keys.clear();
      }
    }
    if (shownScore !== game.runScore) {
      shownScore = game.runScore;
      score.textContent = formatWholeNumber(game.runScore);
    }
    if (shownDamage !== game.damage) {
      shownDamage = game.damage;
      damage.textContent = formatWholeNumber(game.damage);
    }
    if (shownCurrency !== game.progress.currencyUnits) {
      shownCurrency = game.progress.currencyUnits;
      currency.textContent = displayCash(game.progress.currencyUnits);
    }
    const displayedTime = Math.ceil(game.timeRemaining);
    if (shownTime !== displayedTime) {
      shownTime = displayedTime;
      timeRemaining.textContent = formatTime(game.timeRemaining);
    }
    render(ctx, game, game.state === "complete" ? 0 : time);
    requestAnimationFrame(frame);
  }
  if (game.progress.campaignVictory && game.progress.campaignComplete) {
    gameShell.classList.add("run-complete", "victory-active");
    message.hidden = true;
    summary.hidden = true;
    shownState = "complete";
    renderVictoryScreen();
  } else if (game.progress.preRunShopPending) {
    openUpgrades();
  }
  requestAnimationFrame(frame);
}

mount();
