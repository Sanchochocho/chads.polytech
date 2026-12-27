// Видеосвязь двух браузеров напрямую (WebRTC). Видео через сервер не проходит,
// сервер только передаёт короткие сообщения для установки связи (offer, answer, ice).
export class PeerSession {
  pc = null;
  waitingIce = [];
  startedAt = 0; // когда последний раз начинали соединяться
  generation = 0; // номер соединения: действия, отложенные для старого, пропускаем

  // options: iceServers, localStream, send(data), onRemoteStream(stream), onState(state)
  constructor(options) {
    this.options = options;
  }

  get state() {
    return this.pc?.connectionState ?? "none";
  }

  create() {
    this.close();
    this.generation += 1;
    this.startedAt = Date.now();
    const { iceServers, localStream, send, onRemoteStream, onState } = this.options;
    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    this.waitingIce = [];
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
    pc.onicecandidate = (event) => {
      if (event.candidate) send({ type: "ice", candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => onRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
    pc.onconnectionstatechange = () => {
      if (this.pc === pc) onState(pc.connectionState);
    };
    return pc;
  }

  // Начинает связь тот, кто отправил приглашение
  async start() {
    const pc = this.create();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.options.send({ type: "offer", sdp: offer.sdp });
  }

  async handleSignal(data) {
    if (data.type === "offer") {
      const pc = this.create();
      await pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
      await this.addWaitingIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.options.send({ type: "answer", sdp: answer.sdp });
    } else if (data.type === "answer") {
      if (this.pc?.signalingState !== "have-local-offer") return;
      await this.pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
      await this.addWaitingIce();
    } else if (data.type === "ice") {
      if (this.pc?.remoteDescription) await this.pc.addIceCandidate(data.candidate).catch(() => {});
      else this.waitingIce.push(data.candidate);
    }
  }

  async addWaitingIce() {
    const list = this.waitingIce;
    this.waitingIce = [];
    for (const candidate of list) await this.pc?.addIceCandidate(candidate).catch(() => {});
  }

  close() {
    if (!this.pc) return;
    this.pc.onconnectionstatechange = null;
    this.pc.ontrack = null;
    this.pc.onicecandidate = null;
    this.pc.close();
    this.pc = null;
  }
}
