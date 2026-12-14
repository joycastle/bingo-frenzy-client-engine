import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// 执行 cc.Class 的实际方法，替换设备绑定，不启动编辑器。
function methods(file, names, native, globals = {}) {
    const source = readFileSync(new URL('../cocos2d/' + file, import.meta.url), 'utf8');
    const body = names.map(name => {
        const start = source.indexOf('    ' + name + ' (');
        assert.notEqual(start, -1, name);
        return source.slice(start, source.indexOf('\n    }', start) + 6);
    });
    return runInNewContext('({' + body.join(',') + '})', {
        CC_JSB: native, CC_NATIVERENDERER: native, ...globals,
    });
}

const particles = 'particle/CCParticleSystem.js';

test('粒子在归还 assembler 前释放独立缓冲，未分配时也能销毁', () => {
    const { onDestroy } = methods(particles, ['onDestroy'], false);
    const calls = [];
    const assembler = { _buffer: { destroy() { calls.push('quad'); } }, _ia: {} };
    const component = {
        _assembler: assembler, _simulator: {}, _super() { calls.push('super'); },
    };
    onDestroy.call(component);
    assert.deepEqual(calls, ['quad', 'super']);
    assert.equal(assembler._buffer, null);
    assert.equal(assembler._ia, null);
    assert.equal(component._simulator._uvFilled, 0);
    onDestroy.call({ ...component, _assembler: null });
});

test('JSB 粒子解除原生模拟器持有的节点、材质和回调', () => {
    const { onDestroy } = methods(particles, ['onDestroy'], true);
    const calls = [];
    const component = { _assembler: {}, _super() { calls.push('super'); } };
    const simulator = component._simulator = { __particleSystem__: component };
    for (const name of ['setFinishedCallback', 'setStopCallback', 'setEffect', 'bindNodeProxy']) {
        simulator[name] = value => { assert.equal(value, null); calls.push(name); };
    }
    onDestroy.call(component);
    assert.equal(simulator.__particleSystem__, null);
    assert.deepEqual(calls.sort(), ['bindNodeProxy', 'setEffect', 'setFinishedCallback', 'setStopCallback', 'super']);
});

for (const native of [false, true]) {
    const platform = native ? 'JSB' : 'Web';
    test(platform + ' Mask 清理内部绘制数据，原生子句柄在归还 assembler 前解绑', () => {
        const mask = methods('core/components/CCMask.js', ['_removeGraphics', 'onDestroy'], native);
        const calls = [];
        mask._super = () => calls.push('super');
        mask._graphics = {
            clear(clean) { assert.equal(clean, true); calls.push('clear'); },
            destroy() { calls.push('destroy'); },
            _destroyImmediate() { calls.push('immediate'); },
        };
        if (native) {
            mask._clearGraphics = { clear(clean) { assert.equal(clean, true); calls.push('clearQuad'); } };
            mask._assembler = {
                setRenderSubHandle(v) { assert.equal(v, null); calls.push('render'); },
                setClearSubHandle(v) { assert.equal(v, null); calls.push('stencil'); },
            };
        }
        mask.onDestroy();
        assert.equal(mask._graphics, null);
        assert.equal(calls.at(-1), 'super');
        assert.deepEqual(calls.slice(0, -1).sort(), native
            ? ['clear', 'clearQuad', 'destroy', 'immediate', 'render', 'stencil']
            : ['clear', 'destroy', 'immediate']);
    });

    test(platform + ' RenderTexture 重建与销毁都释放附件，JSB RenderBuffer 没有 destroy', () => {
        const calls = [];
        const gfx = {
            RB_FMT_S8: 1,
            RenderBuffer: class {
                constructor() {
                    if (!native) this.destroy = () => calls.push('stencil');
                }
            },
            FrameBuffer: class {
                constructor(device, w, h, opts) { assert.ok(opts.stencil); }
                destroy() { calls.push('frame'); }
            },
        };
        const target = methods('core/assets/CCRenderTexture.js', ['initWithSize', '_destroyFrameBuffer', 'destroy'],
            native, { gfx, renderer: {} });
        target._resetUnderlyingMipmaps = target.emit = () => {};
        target._super = () => calls.push('texture');
        target.initWithSize(1920, 1334, 1);
        const old = target._depthStencilBuffer;
        target.initWithSize(960, 667, 1);
        assert.notEqual(target._depthStencilBuffer, old);
        target.destroy();
        assert.equal(target._framebuffer, null);
        assert.equal(target._depthStencilBuffer, null);
        assert.deepEqual(calls, native ? ['frame', 'texture', 'frame']
            : ['frame', 'stencil', 'texture', 'frame', 'stencil']);
    });
}
