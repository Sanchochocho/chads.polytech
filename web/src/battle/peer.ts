import type { RtcSignal } from '@mogg/shared';

/**
 * WebRTC-сессия 1-на-1. Инициатор (challenger) создаёт offer; signaling идёт через Socket.IO.
 * При каждом новом rtcEpoch (кто-то заново подготовил камеру) инициатор пересоздаёт соединение.
 */
export class PeerSession {
  private pc: RTCPeerConnection | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  /** Номер поколения соединения: отложенные действия старого соединения игнорируются. */
  generation = 0;
  remoteStream: MediaStream | null = null;

  constructor(
    private readonly opts: {
      iceServers: RTCIceServer[];
      localStream: MediaStream;
      send: (data: RtcSignal) => void;
      onRemoteStream: (s: MediaStream | null) => void;
      onState: (s: RTCPeerConnectionState) => void;
    },
  ) {}

  private create() {
    this.close();
    this.generation += 1;
    const pc = new RTCPeerConnection({ iceServers: this.opts.iceServers });
    this.pc = pc;
    this.pendingIce = [];
    for (const t of this.opts.localStream.getTracks()) pc.addTrack(t, this.opts.localStream);
    pc.onicecandidate = (e) => {
      if (e.candidate) this.opts.send({ type: 'ice', candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      this.remoteStream = e.streams[0] ?? new MediaStream([e.track]);
      this.opts.onRemoteStream(this.remoteStream);
    };
    pc.onconnectionstatechange = () => {
      if (this.pc === pc) this.opts.onState(pc.connectionState);
    };
    return pc;
  }

  get state(): RTCPeerConnectionState | 'none' {
    return this.pc?.connectionState ?? 'none';
  }

  async startAsOfferer() {
    const pc = this.create();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.opts.send({ type: 'offer', sdp: offer.sdp! });
  }

  async handleSignal(data: RtcSignal) {
    if (data.type === 'offer') {
      const pc = this.create();
      await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
      await this.flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.opts.send({ type: 'answer', sdp: answer.sdp! });
    } else if (data.type === 'answer') {
      if (!this.pc || this.pc.signalingState !== 'have-local-offer') return;
      await this.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
      await this.flushIce();
    } else if (data.type === 'ice') {
      if (this.pc?.remoteDescription) await this.pc.addIceCandidate(data.candidate).catch(() => {});
      else this.pendingIce.push(data.candidate);
    }
  }

  private async flushIce() {
    const list = this.pendingIce;
    this.pendingIce = [];
    for (const c of list) await this.pc?.addIceCandidate(c).catch(() => {});
  }

  close() {
    if (this.pc) {
      this.pc.onconnectionstatechange = null;
      this.pc.ontrack = null;
      this.pc.onicecandidate = null;
      this.pc.close();
    }
    this.pc = null;
  }
}
