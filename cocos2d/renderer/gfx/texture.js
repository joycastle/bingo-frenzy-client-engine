import { enums } from './enums';
import { getTextureLevelBytes } from './texture-bytes';

/**
 * @type {WebGLTexture}
 */
const _nullWebGLTexture = null;

let _textureID = 0;

/**
 * @typedef {import("../gfx/device").default} Device
 */

export default class Texture {
  /**
   * @param {Device} device
   */
  constructor(device) {
    this._device = device;

    this._width = 4;
    this._height = 4;
    this._genMipmaps = false;
    this._compressed = false;

    this._anisotropy = 1;
    this._minFilter = enums.FILTER_LINEAR;
    this._magFilter = enums.FILTER_LINEAR;
    this._mipFilter = enums.FILTER_LINEAR;
    this._wrapS = enums.WRAP_REPEAT;
    this._wrapT = enums.WRAP_REPEAT;
    // wrapR available in webgl2
    // this._wrapR = enums.WRAP_REPEAT;
    this._format = enums.TEXTURE_FMT_RGBA8;

    this._target = -1;
    
    this._id = _textureID++;

    this._bytes = 0;
    this._counted = false;
  }

  /**
   * 当前纹理占用的显存字节数（估算，含 mipmap 与立方体各面）
   */
  get bytes() {
    return this._bytes;
  }

  /**
   * 按当前宽高、格式和 mipmap 重算显存字节数，并同步设备统计
   * @param {Number} faceCount
   * @param {Boolean} hasMipmaps
   */
  _updateBytes(faceCount, hasMipmaps) {
    let bytes = 0;
    let width = this._width;
    let height = this._height;
    while (true) {
      bytes += getTextureLevelBytes(this._format, width, height);
      if (!hasMipmaps || (width === 1 && height === 1)) break;
      width = Math.max(1, width >> 1);
      height = Math.max(1, height >> 1);
    }
    bytes *= faceCount;

    let stats = this._device._stats;
    stats.texture += bytes - this._bytes;
    if (!this._counted) {
      stats.textureCount++;
      this._counted = true;
    }
    this._bytes = bytes;
  }

  /**
   * @method destroy
   */
  destroy() {
    if (this._glID === _nullWebGLTexture) {
      console.error('The texture already destroyed');
      return;
    }

    let gl = this._device._gl;
    gl.deleteTexture(this._glID);

    let stats = this._device._stats;
    stats.texture -= this._bytes;
    if (this._counted) stats.textureCount--;
    this._bytes = 0;
    this._counted = false;
    this._glID = _nullWebGLTexture;
  }
}