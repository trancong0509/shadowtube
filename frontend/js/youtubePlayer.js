/**
 * Wrapper around the official YouTube IFrame Player API.
 * Handles async script readiness, smooth video switching, speed/volume controls,
 * and a high-frequency playback timer for accurate shadowing sentence sync.
 */
export class YouTubePlayerController {
  constructor(elementId, callbacks = {}) {
    this.elementId = elementId;
    this.callbacks = callbacks;
    this.player = null;
    this.ready = false;
    this.pendingVideoId = null;
    this.pendingAutoPlay = false;
    this.currentVideoId = null;
    this.isPlaying = false;
    this.tickTimer = null;
    this.apiReadyPromise = this._waitForYTApi();
  }

  _waitForYTApi() {
    return new Promise((resolve) => {
      if (window.YT && window.YT.Player) {
        resolve();
        return;
      }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === "function") prev();
        resolve();
      };
      // Safety polling in case script finished before hook attached
      const check = setInterval(() => {
        if (window.YT && window.YT.Player) {
          clearInterval(check);
          resolve();
        }
      }, 150);
    });
  }

  async loadVideo(videoId, autoPlay = false) {
    if (!videoId) return;
    await this.apiReadyPromise;

    if (!this.player) {
      this.currentVideoId = videoId;
      this.pendingAutoPlay = autoPlay;
      this.player = new window.YT.Player(this.elementId, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: autoPlay ? 1 : 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            this.ready = true;
            this._startTicker();
            if (this.pendingVideoId && this.pendingVideoId !== this.currentVideoId) {
              const vid = this.pendingVideoId;
              const ap = this.pendingAutoPlay;
              this.pendingVideoId = null;
              this._switchVideo(vid, ap);
            }
            this.callbacks.onReady?.(e);
          },
          onStateChange: (e) => {
            const YTState = window.YT?.PlayerState || {};
            this.isPlaying = e.data === YTState.PLAYING;
            const isBuffering = e.data === YTState.BUFFERING;
            const isEnded = e.data === YTState.ENDED;
            this.callbacks.onStateChange?.(e.data, this.isPlaying, isBuffering, isEnded);
          },
          onError: (e) => {
            this.callbacks.onError?.(e.data);
          },
        },
      });
      return;
    }

    if (!this.ready) {
      this.pendingVideoId = videoId;
      this.pendingAutoPlay = autoPlay;
      return;
    }

    if (this.currentVideoId !== videoId) {
      this._switchVideo(videoId, autoPlay);
    }
  }

  _switchVideo(videoId, autoPlay) {
    this.currentVideoId = videoId;
    if (autoPlay) {
      this.player.loadVideoById(videoId);
    } else {
      this.player.cueVideoById(videoId);
    }
  }

  _startTicker() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (!this.ready || !this.player || typeof this.player.getCurrentTime !== "function") {
        return;
      }
      const time = Number(this.player.getCurrentTime() || 0);
      const duration = Number(this.player.getDuration() || 0);
      this.callbacks.onTick?.(time, duration, this.isPlaying);
    }, 60);
  }

  play() {
    if (this.ready && this.player) this.player.playVideo();
  }

  pause() {
    if (this.ready && this.player) this.player.pauseVideo();
  }

  togglePlay() {
    if (!this.ready || !this.player) return;
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  seekTo(seconds, shouldPlay = false) {
    if (!this.ready || !this.player) return;
    const target = Math.max(0, Number(seconds) || 0);
    this.player.seekTo(target, true);
    if (shouldPlay) {
      this.player.playVideo();
    }
  }

  setPlaybackRate(rate) {
    if (this.ready && this.player && typeof this.player.setPlaybackRate === "function") {
      this.player.setPlaybackRate(Number(rate) || 1);
    }
  }

  getCurrentTime() {
    if (this.ready && this.player && typeof this.player.getCurrentTime === "function") {
      return Number(this.player.getCurrentTime() || 0);
    }
    return 0;
  }

  getDuration() {
    if (this.ready && this.player && typeof this.player.getDuration === "function") {
      return Number(this.player.getDuration() || 0);
    }
    return 0;
  }

  setVolume(val) {
    if (!this.ready || !this.player) return;
    const v = Math.max(0, Math.min(100, Number(val)));
    if (v > 0 && this.player.isMuted?.()) {
      this.player.unMute();
    }
    this.player.setVolume(v);
  }

  toggleMute() {
    if (!this.ready || !this.player) return false;
    if (this.player.isMuted()) {
      this.player.unMute();
      return false;
    }
    this.player.mute();
    return true;
  }

  isMuted() {
    if (!this.ready || !this.player) return false;
    return Boolean(this.player.isMuted?.());
  }
}
