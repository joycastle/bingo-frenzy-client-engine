import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

function createProfiler(device) {
    const events = new Map();
    const panels = {};
    const cc = {
        renderer: { device, drawCalls: 17 },
        game: { addPersistRootNode() {} },
        sys: { platform: 'test' },
        Camera: { _setupDebugCamera() {} },
        Label: { HorizontalAlign: {}, CacheMode: {} },
        Node: class {
            static BuiltinGroupIndex = {};
            constructor(name) { this.name = name; this.isValid = true; }
            addComponent() { return panels[this.name] = {}; }
        },
        Director: { EVENT_BEFORE_UPDATE: 1, EVENT_AFTER_UPDATE: 2, EVENT_AFTER_DRAW: 3 },
        director: {
            on: (id, callback) => events.set(id, callback),
            off: id => events.delete(id),
            isPaused: () => false,
            _lastUpdate: 0,
        },
        Class({ ctor, extends: Base = class {}, properties = {}, ...methods }) {
            class Counter extends Base {
                constructor(...args) { super(...args); ctor.apply(this, args); }
            }
            Object.assign(Counter.prototype, methods);
            Object.defineProperties(Counter.prototype, properties);
            return Counter;
        },
    };
    function load(name) {
        if (name === '../../platform/CCMacro') return {};
        const source = readFileSync(new URL('../cocos2d/core/utils/profiler/' + name + '.js', import.meta.url), 'utf8');
        const module = {};
        runInNewContext(source, { cc, module, require: load, performance });
        return module.exports;
    }
    const profiler = load('CCProfiler');
    function draw() {
        profiler.showStats();
        for (const callback of events.values()) callback();
        const names = panels['LEFT-PANEL'].string.trim().split('\n');
        const values = panels['RIGHT-PANEL'].string.trim().split('\n');
        assert.equal(names.length, values.length);
        assert.ok(!names.includes('WebGL') && !names.includes('Canvas'));
        return Object.fromEntries(names.map((name, i) => [name, values[i]]));
    }
    return { profiler, draw };
}

test('纹理面板与独立采样使用同一份计数和字节数，按 MiB 显示并刷新到零', () => {
    const stats = { textureCount: 407, texture: 304150000, vb: 12, ib: 34 };
    const { profiler, draw } = createProfiler({ _stats: stats });
    assert.equal(profiler.getStats().textureBytes, stats.texture);
    const rows = draw();
    assert.equal(rows['Draw Call'], '17');
    assert.equal(rows['Texture Count'], '407');
    assert.equal(rows['Texture (MiB)'], '290.06');
    stats.textureCount = stats.texture = 0;
    assert.equal(draw()['Texture Count'], '0');
    profiler.hideStats();
    assert.equal(draw()['Texture (MiB)'], '0.00');
});

test('Canvas 与无统计的旧 JSB 不显示占位值', () => {
    for (const device of [{ _stats: { drawcalls: 1 } }, {}]) {
        const { draw } = createProfiler(device);
        assert.equal(Object.keys(draw()).length, 5);
    }
});

test('旧 Native 包配新 JS，缺少纹理绑定时可独立采样、显示和重开面板', () => {
    const { profiler, draw } = createProfiler(Object.freeze({}));
    const sample = profiler.getStats();
    assert.equal(sample.textureCount, 0);
    assert.equal(sample.textureBytes, 0);
    assert.equal(sample.drawCalls, 17);
    const rows = draw();
    assert.equal(rows['Draw Call'], '17');
    assert.equal(Object.keys(rows).length, 5);
    profiler.hideStats();
    assert.equal(Object.keys(draw()).length, 5);
});

test('新 Native 通过设备原型上的只读属性提供纹理统计，每帧只读各一次', () => {
    let reads = 0;
    const device = Object.create({ _stats: {
        get textureCount() { ++reads; return 42; },
        get texture() { ++reads; return 1572864; },
    } });
    const { profiler, draw } = createProfiler(device);
    const rows = draw();
    assert.equal(reads, 2);
    assert.equal(rows['Texture Count'], '42');
    assert.equal(rows['Texture (MiB)'], '1.50');
    const sample = profiler.getStats();
    assert.equal(sample.textureBytes, 1572864);
    assert.equal(sample.indexBufferBytes, 0);
    assert.equal(sample.vertexBufferBytes, 0);
});
