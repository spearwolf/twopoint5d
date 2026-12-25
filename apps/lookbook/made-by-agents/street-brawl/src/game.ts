// The rules: what one tick of the simulation does.
import {Actor, type Troupe} from './actor';
import {clearPressed, held, wasPressed} from './input';
import {hasGround, move, TILE, WIDTH} from './level';

export const MAX_HP = 6;
const STRIKES: Record<string, {reach: number; damage: number}> = {
  punch: {reach: 140, damage: 1},
  kick: {reach: 170, damage: 2},
  'flying-kick': {reach: 170, damage: 2},
};
const BOT_STARTS = [14, 22, 37, 47, 52, 66, 75, 82, 90];

export interface Bot extends Actor {
  home: number;
  cooldown: number;
  dead: number; // seconds since the last blow, 0 while it lives
}

export function createGame(fighters: Troupe, robots: Troupe, fx: (kind: 'hit' | 'dust', x: number, y: number) => void) {
  const hero = new Actor(fighters, 'idle');
  const bots = BOT_STARTS.map((col, i) => {
    const bot = new Actor(robots, 'roll') as Bot;
    bot.home = col * TILE;
    bot.paletteRow = i % 4;
    return bot;
  });
  const struck = new Set<Bot>(); // one strike hits a bot once
  const state = {status: 'ready' as 'ready' | 'playing' | 'won' | 'lost', shake: 0, invulnerable: 0};
  let safeX = 0;

  function reset() {
    state.status = 'playing';
    state.shake = state.invulnerable = 0;
    hero.hp = MAX_HP;
    hero.facing = 1;
    hero.fade = 1;
    hero.flash = 0;
    hero.place((safeX = 2 * TILE), 0);
    hero.play('idle', true);
    for (const bot of bots) {
      bot.place(bot.home, 0);
      bot.hp = 3;
      bot.facing = -1;
      bot.dead = bot.flash = 0;
      bot.fade = 1;
      bot.cooldown = 1;
      bot.play('roll', true);
    }
  }
  reset();
  state.status = 'ready';

  function hurtHero(from: number) {
    hero.hp--;
    state.invulnerable = 1.1;
    state.shake = 0.2;
    hero.flash = 1;
    hero.vx = from < hero.x ? 260 : -260;
    hero.play('hit', true);
    fx('hit', hero.x, hero.y + 130);
    if (hero.hp <= 0) state.status = 'lost';
  }

  function tickHero(dt: number) {
    const playing = state.status === 'playing';
    const dir = playing ? Number(held('right')) - Number(held('left')) : 0;
    const attacking = hero.anim in STRIKES;
    const hurt = hero.anim === 'hit' && !hero.done;
    const wasOnGround = hero.onGround;

    if (playing && !hurt && !attacking) {
      const attack = wasPressed('kick') ? 'kick' : wasPressed('punch') ? 'punch' : undefined;
      if (dir) hero.facing = dir;
      if (wasPressed('jump') && hero.onGround) {
        hero.vy = 960;
        hero.onGround = false;
        fx('dust', hero.x, hero.y + 20);
      }
      if (attack) {
        hero.play(hero.onGround ? attack : 'flying-kick', true);
        struck.clear();
        hero.vx = hero.onGround ? 0 : hero.facing * 440;
      } else hero.vx = dir * 390;
    } else if (hurt) hero.vx *= 0.92;
    else if (attacking && hero.onGround) hero.vx *= 0.8;
    else if (!playing) hero.vx = 0;

    move(hero, hero.vx * dt, dt, 34);
    if (hero.onGround && hasGround(hero.x - 60) && hasGround(hero.x + 60) && hero.y === 0) safeX = hero.x;
    if (hero.y < -500) {
      // down a gap: back to the street, one point poorer
      hero.place(safeX, 0);
      hurtHero(safeX - 1);
      hero.vx = 0;
    }
    if (!wasOnGround && hero.onGround) {
      fx('dust', hero.x, hero.y + 20);
      if (hero.anim !== 'hit') {
        hero.vx = 0;
        hero.play('land', true);
      }
    }

    // which animation now
    if (state.status === 'won' && hero.onGround) hero.play('win');
    else if (state.status === 'lost') {
      if (hero.anim !== 'hit') hero.play('hit');
    } else if ((hero.anim in STRIKES || hurt) && !hero.done) return;
    else if (!hero.onGround) hero.play(hero.vy > 0 ? 'jump' : 'fall');
    else if (dir) hero.play('run');
    else if (hero.anim !== 'land' || hero.done) hero.play('idle');
  }

  function tickBot(bot: Bot, dt: number) {
    if (bot.dead) {
      bot.dead += dt;
      bot.fade = Math.max(0, 1 - Math.max(0, bot.dead - 0.9) * 2);
      return;
    }
    const playing = state.status === 'playing';
    const dx = hero.x - bot.x;
    const level = Math.abs(hero.y - bot.y) < 150;
    bot.cooldown -= dt;

    if (bot.anim === 'hit' || bot.anim === 'attack') {
      if (bot.anim === 'attack' && bot.striking && playing && state.invulnerable <= 0) {
        if (dx * bot.facing > -20 && dx * bot.facing < 180 && level) hurtHero(bot.x);
      }
      move(bot, bot.anim === 'hit' ? -bot.facing * 120 * dt : 0, dt, 60);
      if (bot.done) bot.play('roll');
      return;
    }

    let speed = 70; // patrol
    if (playing && Math.abs(dx) < 520 && level) {
      bot.facing = Math.sign(dx) || 1;
      speed = 170;
      if (Math.abs(dx) < 160) {
        speed = 0;
        if (bot.cooldown <= 0) {
          bot.play('attack', true);
          bot.cooldown = 1.8;
        }
      }
    } else if (Math.abs(bot.x - bot.home) > 180) bot.facing = Math.sign(bot.home - bot.x);

    const ahead = bot.x + bot.facing * 80;
    const atEdge = !hasGround(ahead) || ahead <= 0 || ahead >= WIDTH;
    const blocked = move(bot, atEdge ? 0 : bot.facing * speed * dt, dt, 60);
    if ((atEdge || blocked) && speed === 70) bot.facing *= -1;
  }

  function strike() {
    const attack = STRIKES[hero.anim];
    if (!attack || !hero.striking) return;
    for (const bot of bots) {
      const ahead = (bot.x - hero.x) * hero.facing;
      if (bot.dead || struck.has(bot) || ahead < -30 || ahead > attack.reach || Math.abs(bot.y - hero.y) > 170) continue;
      struck.add(bot);
      bot.hp -= attack.damage;
      bot.flash = 1;
      bot.facing = -hero.facing;
      state.shake = 0.1;
      fx('hit', bot.x - hero.facing * 40, Math.max(bot.y + 90, hero.y + 90));
      if (bot.hp > 0) bot.play('hit', true);
      else {
        bot.dead = 1e-6;
        bot.play('die', true);
      }
    }
    if (bots.every((b) => b.dead)) state.status = 'won';
  }

  function tick(dt: number) {
    if (state.status === 'ready') {
      hero.beginTick(dt);
      bots.forEach((b) => b.beginTick(dt));
      return;
    }
    state.shake = Math.max(0, state.shake - dt);
    state.invulnerable = Math.max(0, state.invulnerable - dt);
    hero.beginTick(dt);
    tickHero(dt);
    for (const bot of bots) {
      bot.beginTick(dt);
      tickBot(bot, dt);
    }
    if (state.status === 'playing') strike();
    hero.fade = state.status === 'playing' && state.invulnerable > 0 && Math.floor(state.invulnerable * 12) % 2 ? 0.45 : 1;
    clearPressed();
  }

  return {hero, bots, state, tick, reset};
}
