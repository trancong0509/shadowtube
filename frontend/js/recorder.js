/**
 * Lightweight browser microphone recorder so learners can record
 * their own shadowing attempt on each sentence and immediately replay it.
 */
export class VoiceRecorder {
  constructor() {
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.isRecording = false;
    this.recordings = new Map(); // sentenceIndex -> objectURL
  }

  async toggle(sentenceIndex, onStateChange) {
    if (this.isRecording) {
      this.stop();
      return;
    }
    await this.start(sentenceIndex, onStateChange);
  }

  async start(sentenceIndex, onStateChange) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Trình duyệt không hỗ trợ ghi âm micro.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(this.stream);
    this.isRecording = true;
    onStateChange?.({ recording: true, sentenceIndex });

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.mediaRecorder.onstop = () => {
      const blob = new Blob(this.chunks, { type: "audio/webm" });
      const prevUrl = this.recordings.get(sentenceIndex);
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      const url = URL.createObjectURL(blob);
      this.recordings.set(sentenceIndex, url);
      this._cleanupStream();
      this.isRecording = false;
      onStateChange?.({ recording: false, sentenceIndex, url });
    };

    this.mediaRecorder.start();
  }

  stop() {
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      this.mediaRecorder.stop();
    } else {
      this._cleanupStream();
      this.isRecording = false;
    }
  }

  _cleanupStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  getRecording(sentenceIndex) {
    return this.recordings.get(sentenceIndex) || null;
  }

  deleteRecording(sentenceIndex) {
    const url = this.recordings.get(sentenceIndex);
    if (url) {
      URL.revokeObjectURL(url);
      this.recordings.delete(sentenceIndex);
    }
  }

  clearAll() {
    this.stop();
    for (const url of this.recordings.values()) {
      URL.revokeObjectURL(url);
    }
    this.recordings.clear();
  }
}
