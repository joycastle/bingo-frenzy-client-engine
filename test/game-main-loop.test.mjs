import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../cocos2d/core/CCGame.js', import.meta.url), 'utf8');

// 运行真实 CCGame 模块，只替换浏览器调度和与主循环无关的引擎依赖。
function createGame({ frameRate = 59, native = false, hasRAF = true } = {}) {
    let now = 0;
    let timerId = 0;
    let rafId = 0;
    let resets = 0;
    const timers = new Map();
    const rafs = new Map();
    const draws = [];
    const preferredFrameRates = [];
    const window = {
        setTimeout(callback, delay) {
            const id = ++timerId;
            timers.set(id, { callback, due: now + delay });
            return id;
        },
        clearTimeout(id) { timers.delete(id); },
    };
    if (hasRAF) {
        window.requestAnimationFrame = callback => {
            const id = ++rafId;
            rafs.set(id, callback);
            return id;
        };
        window.cancelAnimationFrame = id => { rafs.delete(id); };
    }
    const director = {
        mainLoop(timestamp) { draws.push(timestamp ?? now); },
        _resetDeltaTime() { resets++; },
    };
    const dependencies = {
        './event/event-target': function EventTarget() {},
        '../audio/CCAudioEngine': {},
        './CCDebug': { setDisplayStats() {} },
        './renderer/index.js': {},
        '../core/renderer/utils/dynamic-atlas/manager': {},
    };
    const module = { exports: {} };
    runInNewContext(source, {
        module,
        require(name) {
            assert.ok(Object.hasOwn(dependencies, name), '未模拟的模块：' + name);
            return dependencies[name];
        },
        cc: { director, js: { addon: Object.assign } },
        window,
        performance: { now: () => now },
        CC_EDITOR: false,
        CC_JSB: native,
        CC_RUNTIME: false,
        jsb: { setPreferredFramesPerSecond(value) { preferredFrameRates.push(value); } },
    }, { filename: 'CCGame.js' });
    const game = module.exports;
    game.config = { frameRate, showFPS: false };
    game._prepared = true;
    game._setAnimFrame();
    game._runMainLoop();

    function advanceTimers(ms) {
        now += ms;
        for (const [id, timer] of [...timers]) {
            if (timer.due <= now && timers.delete(id)) timer.callback();
        }
    }
    function presentFrames(count) {
        for (let index = 0; index < count; index++) {
            // 17ms 的显示节拍让 59 FPS 的 timer 在下一次 rAF 前到期。
            advanceTimers(17);
            for (const [id, callback] of [...rafs]) {
                if (rafs.delete(id)) callback(now);
            }
        }
    }
    return { game, draws, preferredFrameRates, advanceTimers, presentFrames, get resets() { return resets; } };
}

for (const { name, beforeRAF } of [
    { name: 'timer 尚未触发', beforeRAF: false },
    { name: 'timer 已提交 rAF', beforeRAF: true },
]) {
    test('59 切到 60：' + name + '时，每个显示节拍只执行一次主循环', () => {
        const runtime = createGame();
        if (beforeRAF) runtime.advanceTimers(17);
        runtime.game.setFrameRate(60);
        runtime.presentFrames(60);
        assert.equal(runtime.draws.length, 60);
        assert.equal(new Set(runtime.draws).size, 60);
    });
}

for (const { frameRate, expectedDraws } of [
    { frameRate: 30, expectedDraws: 30 },
    { frameRate: 59, expectedDraws: 60 },
]) {
    test('rAF 已排队时切到 ' + frameRate + '，旧循环不会继续绘制或调度', () => {
        const runtime = createGame();
        runtime.advanceTimers(17);
        runtime.game.setFrameRate(frameRate);
        runtime.presentFrames(60);
        assert.equal(runtime.draws.length, expectedDraws);
        assert.equal(new Set(runtime.draws).size, expectedDraws);
    });
}

test('rAF 已排队时暂停，恢复后只有一条主循环', () => {
    const runtime = createGame();
    runtime.advanceTimers(17);
    runtime.game.pause();
    runtime.game.resume();
    assert.equal(runtime.resets, 1);
    runtime.presentFrames(60);
    assert.equal(runtime.draws.length, 60);
    assert.equal(new Set(runtime.draws).size, 60);
});

test('rAF 已排队时暂停，在恢复前不执行游戏帧', () => {
    const runtime = createGame();
    runtime.advanceTimers(17);
    runtime.game.pause();
    runtime.presentFrames(3);
    assert.equal(runtime.draws.length, 0);
    runtime.game.resume();
    runtime.presentFrames(60);
    assert.equal(runtime.draws.length, 60);
});

test('反复在 59 和 60 之间切换，不会累计主循环', () => {
    const runtime = createGame();
    for (let index = 0; index < 5; index++) {
        runtime.advanceTimers(17);
        runtime.game.setFrameRate(60);
        runtime.game.setFrameRate(59);
    }
    runtime.game.setFrameRate(60);
    runtime.presentFrames(60);
    assert.equal(runtime.draws.length, 60);
    assert.equal(new Set(runtime.draws).size, 60);
});

test('无 rAF 时仍使用 timer，切换与暂停恢复不重复执行', () => {
    const runtime = createGame({ hasRAF: false });
    runtime.game.setFrameRate(60);
    runtime.presentFrames(30);
    runtime.game.pause();
    runtime.presentFrames(3);
    assert.equal(runtime.draws.length, 30);
    runtime.game.resume();
    runtime.presentFrames(30);
    assert.equal(runtime.draws.length, 60);
});

test('原生平台继续设置期望帧率，并且每个回调只执行一帧', () => {
    const runtime = createGame({ frameRate: 60, native: true });
    runtime.game.setFrameRate(59);
    runtime.game.setFrameRate(60);
    runtime.presentFrames(60);
    assert.deepEqual(runtime.preferredFrameRates, [60, 59, 60]);
    assert.equal(runtime.draws.length, 60);
});
