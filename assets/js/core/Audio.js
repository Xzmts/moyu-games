/**
 * Audio.js - 音效管理（空实现 / no-op）
 * 主理人裁决：全站不做音效，默认静音。
 * 这里保留接口结构，游戏代码可以安全调用 this.audio.play(...) 而不会报错，
 * 但不会产生任何声音。将来若要开启音效，只需在此文件内替换实现。
 */

class AudioManager {
  constructor() {
    this.muted = true; // 恒静音
  }

  // 首次用户手势时调用，预留音频上下文解锁位置
  unlock() {}

  play(name) {}

  stop(name) {}

  setMuted(v) {
    // 保持全站静音策略：无论传什么都维持静音
    this.muted = true;
    return this.muted;
  }

  toggle() {
    return this.muted;
  }
}

export const Audio = new AudioManager();
export default Audio;
