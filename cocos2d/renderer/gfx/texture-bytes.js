// 按纹理格式估算单层显存字节数。格式编号对应 enums.js 中的 TEXTURE_FMT_*；
// 本文件不 import 任何模块，便于 Node 测试直接加载。

// 非压缩格式：每像素字节数，下标为格式编号
const BYTES_PER_PIXEL = {
  9: 1, 10: 1, 11: 2,             // A8, L8, L8_A8
  12: 2, 13: 2, 14: 2,            // R5_G6_B5, R5_G5_B5_A1, R4_G4_B4_A4
  15: 3, 16: 4,                   // RGB8, RGBA8
  17: 6, 18: 8, 19: 12, 20: 16,   // RGB16F, RGBA16F, RGB32F, RGBA32F
  21: 4, 22: 4, 23: 3, 24: 4,     // R32F, 111110F, SRGB, SRGBA
  25: 2, 26: 4, 27: 4,            // D16, D32, D24S8
};

// 4x4 块压缩格式：每块字节数
const BYTES_PER_4X4_BLOCK = {
  0: 8, 1: 8, 2: 16, 3: 16,       // DXT1 RGB/RGBA, DXT3, DXT5
  4: 8, 28: 8, 29: 16,            // ETC1, ETC2 RGB, ETC2 RGBA
};

// ASTC：块宽高，从 RGBA_ASTC_4X4(30) 与 SRGBA_ASTC_4X4(44) 起顺序相同，每块 16 字节
const ASTC_BLOCKS = [
  [4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6],
  [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12],
];

export function getTextureLevelBytes(format, width, height) {
  const bytesPerPixel = BYTES_PER_PIXEL[format];
  if (bytesPerPixel !== undefined) return width * height * bytesPerPixel;
  const blockBytes = BYTES_PER_4X4_BLOCK[format];
  if (blockBytes !== undefined) return Math.ceil(width / 4) * Math.ceil(height / 4) * blockBytes;
  if (format === 5 || format === 6) return Math.max(width, 16) * Math.max(height, 8) / 4; // PVRTC 2bpp
  if (format === 7 || format === 8) return Math.max(width, 8) * Math.max(height, 8) / 2;  // PVRTC 4bpp
  if (format >= 30 && format <= 57) {
    const [blockWidth, blockHeight] = ASTC_BLOCKS[(format - 30) % 14];
    return Math.ceil(width / blockWidth) * Math.ceil(height / blockHeight) * 16;
  }
  return width * height * 4;
}
