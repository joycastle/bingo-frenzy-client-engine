import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 两个模块都没有 import，以 data URL 加载可避免无 type 字段的 package.json 触发模块类型警告。
async function load(relativePath) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
    return import('data:text/javascript,' + encodeURIComponent(source));
}

const { enums } = await load('../cocos2d/renderer/gfx/enums.js');
const { getTextureLevelBytes } = await load('../cocos2d/renderer/gfx/texture-bytes.js');

test('非压缩格式按每像素字节计算', () => {
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA8, 256, 128), 256 * 128 * 4);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGB8, 10, 10), 300);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_R5_G6_B5, 10, 10), 200);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_A8, 10, 10), 100);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA16F, 2, 2), 32);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA32F, 2, 2), 64);
});

test('块压缩格式按 4x4 块向上取整', () => {
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGB_ETC1, 5, 5), 4 * 8);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA_DXT5, 8, 8), 4 * 16);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGB_DXT1, 4, 4), 8);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA_ETC2, 4, 4), 16);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGB_ETC2, 4, 4), 8);
});

test('ASTC 与 PVRTC', () => {
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA_ASTC_8X8, 16, 16), 4 * 16);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_SRGBA_ASTC_12X10, 13, 11), 4 * 16);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA_PVRTC_4BPPV1, 8, 8), 32);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGBA_PVRTC_4BPPV1, 2, 2), 32);
    assert.equal(getTextureLevelBytes(enums.TEXTURE_FMT_RGB_PVRTC_2BPPV1, 16, 8), 32);
});

test('未知格式按 4 字节每像素估算', () => {
    assert.equal(getTextureLevelBytes(999, 2, 2), 16);
});
