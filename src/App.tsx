import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import './index.css';

// ============================================================================
// 1. TYPES & PERSIAN HELPERS
// ============================================================================
type AppRoute =
  | 'home'
  | 'student-login'
  | 'teacher-login'
  | 'teacher-dashboard'
  | 'teacher-classes'
  | 'create-class'
  | 'teacher-students'
  | 'change-password'
  | 'classroom';

type UserRole = 'teacher' | 'student' | null;
type ClassroomViewMode = 'dark-grid' | 'light-presentation';
type InfoModalType = 'about' | 'guide' | 'privacy' | 'support' | 'settings' | null;

interface ClassSession {
  id: string;
  title: string;
  code: string;
  status: 'active' | 'ended';
  studentCount: number;
  schedule: string;
  buttonVariant: 'tertiary' | 'primary';
  teacherName: string;
  globalChatEnabled: boolean;
  createdAt: string;
}

interface RosterStudent {
  id: string;
  classId: string;
  classTitle?: string;
  classCode?: string;
  name: string;
  grade: string;
  micAllowed: boolean;
}

interface LiveParticipant {
  socketId: string;
  userId: string;
  name: string;
  role: 'teacher' | 'student';
  avatar?: string;
  micAllowed: boolean;
  micOn: boolean;
  cameraOn: boolean;
  handRaised: boolean;
  screenSharing: boolean;
  online: boolean;
}

interface ChatMessage {
  id: string;
  classId: string;
  senderName: string;
  senderRole: 'teacher' | 'student';
  text: string;
  time: string;
}

interface NotificationItem {
  id: string;
  title: string;
  time: string;
  unread: boolean;
}

function toPersianDigits(input: number | string): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(input).replace(/\d/g, (digit) => persianDigits[Number(digit)] ?? digit);
}

function formatDurationPersian(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return toPersianDigits(`${pad(hrs)}:${pad(mins)}:${pad(secs)}`);
}

const IMAGES = {
  teacherHeaderAvatar:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuD1e_tr-P1auOY-qyWWaRiqtpi3m1p5qdfqaF0f0z3t2GBVyCMohLwMcl1SvK9ogVMKiMqcaamGUb4mA1C5WjE6qRSZoiUeZJvZZgYB8HU2MS93e0fN17zQPcfxnSCbszftfMyFW4K4j3stlHjfouvCPdMnXBsjITqwjcB4b8vZOEEVLe2AtEdna7XKLUxTCVhL0b10WybE7XFHP0XTr5y1B-Mjo8A3uHLIqyBvNAu0',
  teacherFeaturedTile:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuCljGfswblhmBMa1si_XLfx4YtR6cpjUKrMf0762Iwz5keu1wSiZL_9RiMSyJ03tzTslPnrf_kXpmvYMTaho5iaD8cF1TTBGgj7Gkna2q0t65Hbwhfc62B3D9-Oct1wdivfRTDpmYIdbFZilAcJlkTqqiP94RfW3JRMDmB7x77u1ZEc_wFRGBnmUdO4cWE0Wfb7CCasPGdEHnGmy5b9pWEiljldl69B77IQluViAf6u',
  presentationSlide:
    'https://lh3.googleusercontent.com/aida-public/AB6AXuBwxAJB6gNio1gD6m5Sqwww5E1ZtGuYHneAysJS2KNXJoMW6KH22d-81w1G_jgU0SmgdxxojNURXVA82lleIfIqS2PxuAe8SyjbTv7uAlh72zwZDpSDeItRgrEIMqprwi6JyFyf2IjM9l7ZD7nq8V-LCRFkCOT1rSnn_1DbE14iTUakB57CQmbbsLpoVZaZ9ff0SLbeq1TsidtzdyI9-Qg_pcSG2P1CqWaBJDA9JJda',
};

const DEFAULT_STUDENT_PROFILES = [
  {
    id: 'sara-mohammadi',
    name: 'سارا محمدی',
    grade: 'پایه نهم',
    avatar:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuA-mEBsj-HGL-tvJb1yP7dh0Y92m44bLQFS3KWg-uEGXZJNpdxKyphLpMKtUE6unj-2KzO11PDkjAOGKERxcpCcoETCpv8WpNl9-FZwhMVle2GpGvXhxwxifTZbZjtnhUDZAbYX-lOsEV5-Nj-H0OSOmuhaCl3Q6d2qNziqcdIPsI2ksoORUFIm5XJXVr3fQClOyHUdvYi5Hwe0J_tS6VqhiqCH3AK3p7y4T62GOQUh',
  },
  {
    id: 'ali-rezaei',
    name: 'علی رضایی',
    grade: 'پایه نهم',
    avatar:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuCb3y-mpK9miCa12eFFMErO52lkVuIjQfnORXc58jCVQ3ICff3K1IiOD86N9QUVuGpm8wWPOUuSnAnC6yxPGTaML_41Id0HJL1DEwU0Q-497_cE-eqk23_6u54VF77y-8x4hiTvs3dS6mQenmAHXugbQ3qcS5128yhAh30RHug-Irg-bGI_WrPVpUU9jHbULS0gx9r5sxYsa6VMy2qEoTCAkm06mRFZh3WdssO_PCg0',
  },
  {
    id: 'negar-karimi',
    name: 'نگار کریمی',
    grade: 'پایه دهم',
    avatar:
      'https://lh3.googleusercontent.com/aida-public/AB6AXuCoYiRk4S-eA10M9kGNclPxFcJVxRpbqR8dyPRvfBUvrK4ckXUR6VZJArcchA2iAYtOFy1oX7kKxw-7F0R5_AIfGGsvc22yfGgBFfke37xFF4WinC_kc27Bmfm94f2N2CZYniQ8wur0nDRPkOWu6ID5q2skyzCIRbRP_pcPk1CEG75FMfWnDRwP794be3uwu1Asp77o8_0KnqpuHV-FrRh-idzzArAP-chNt84ttSbZ',
  },
];

// ============================================================================
// 2. API CLIENT
// ============================================================================
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || '').replace(/\/$/, '') || undefined;

interface ApiClassRow {
  id: string;
  title: string;
  code: string;
  teacher_id: number;
  teacher_name: string;
  status: 'active' | 'ended';
  schedule: string;
  global_chat_enabled: boolean;
  created_at: string;
  student_count?: number;
}

interface ApiStudentRow {
  id: string;
  class_id: string;
  name: string;
  grade: string;
  mic_allowed: boolean;
  classTitle?: string;
  classCode?: string;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'خطا در ارتباط با سرور');
  }
  return data as T;
}

function mapApiClass(row: ApiClassRow, idx = 0): ClassSession {
  return {
    id: row.id,
    title: row.title,
    code: row.code,
    status: row.status,
    studentCount: Number(row.student_count ?? 0),
    schedule: row.schedule,
    buttonVariant: idx % 2 === 0 ? 'tertiary' : 'primary',
    teacherName: row.teacher_name,
    globalChatEnabled: Boolean(row.global_chat_enabled),
    createdAt: row.created_at,
  };
}

function mapApiStudent(row: ApiStudentRow): RosterStudent {
  return {
    id: row.id,
    classId: row.class_id,
    classTitle: row.classTitle,
    classCode: row.classCode,
    name: row.name,
    grade: row.grade,
    micAllowed: Boolean(row.mic_allowed),
  };
}

// ============================================================================
// 3. REALTIME SOCKET.IO & WEBRTC HOOK
// ============================================================================
interface RoomRosterItem {
  id: string;
  name: string;
  grade: string;
  micAllowed: boolean;
}

function useClassroomRealtime({
  token,
  classId,
  role,
  onNotify,
}: {
  token: string | null;
  classId: string | null;
  role: UserRole;
  onNotify: (msg: string) => void;
}) {
  const [connected, setConnected] = useState(false);
  const [participants, setParticipants] = useState<LiveParticipant[]>([]);
  const [roster, setRoster] = useState<RoomRosterItem[]>([]);
  const [globalChatEnabled, setGlobalChatEnabled] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selfSocketId, setSelfSocketId] = useState<string | null>(null);

  const [micAllowed, setMicAllowed] = useState<boolean>(role === 'teacher');
  const [micOn, setMicOn] = useState<boolean>(false);
  const [cameraOn, setCameraOn] = useState<boolean>(false);
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [screenSharing, setScreenSharing] = useState<boolean>(false);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const socketRef = useRef<Socket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerStateRef = useRef<Map<string, { makingOffer: boolean; ignoreOffer: boolean }>>(
    new Map()
  );
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localScreenRef = useRef<MediaStream | null>(null);

  const cleanupPeer = useCallback((remoteSocketId: string) => {
    const pc = peersRef.current.get(remoteSocketId);
    if (pc) {
      pc.close();
      peersRef.current.delete(remoteSocketId);
    }
    peerStateRef.current.delete(remoteSocketId);
    setRemoteStreams((prev) => {
      if (!(remoteSocketId in prev)) return prev;
      const next = { ...prev };
      delete next[remoteSocketId];
      return next;
    });
  }, []);

  const syncTracksToPeers = useCallback((stream: MediaStream | null, screen: MediaStream | null) => {
    const activeVideoTrack = screen?.getVideoTracks()[0] || stream?.getVideoTracks()[0] || null;
    const activeAudioTrack = stream?.getAudioTracks()[0] || null;

    for (const pc of peersRef.current.values()) {
      const senders = pc.getSenders();
      const videoSender = senders.find((s) => s.track?.kind === 'video');
      const audioSender = senders.find((s) => s.track?.kind === 'audio');

      if (activeVideoTrack) {
        if (videoSender) {
          videoSender.replaceTrack(activeVideoTrack).catch(() => {});
        } else {
          pc.addTrack(activeVideoTrack, screen || stream!);
        }
      } else if (videoSender) {
        videoSender.replaceTrack(null).catch(() => {});
      }

      if (activeAudioTrack && activeAudioTrack.enabled) {
        if (audioSender) {
          audioSender.replaceTrack(activeAudioTrack).catch(() => {});
        } else if (stream) {
          pc.addTrack(activeAudioTrack, stream);
        }
      } else if (audioSender) {
        audioSender.replaceTrack(null).catch(() => {});
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (remoteSocketId: string) => {
      const existing = peersRef.current.get(remoteSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peersRef.current.set(remoteSocketId, pc);
      const state = { makingOffer: false, ignoreOffer: false };
      peerStateRef.current.set(remoteSocketId, state);

      const stream = localStreamRef.current;
      const screen = localScreenRef.current;
      const videoTrack = screen?.getVideoTracks()[0] || stream?.getVideoTracks()[0];
      const audioTrack = stream?.getAudioTracks()[0];

      if (videoTrack && (screen || stream)) {
        pc.addTrack(videoTrack, screen || stream!);
      }
      if (audioTrack && audioTrack.enabled && stream) {
        pc.addTrack(audioTrack, stream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc:ice-candidate', {
            toSocketId: remoteSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (remoteStream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [remoteSocketId]: new MediaStream(remoteStream.getTracks()),
          }));
        } else if (event.track) {
          setRemoteStreams((prev) => ({
            ...prev,
            [remoteSocketId]: prev[remoteSocketId]
              ? new MediaStream([...prev[remoteSocketId].getTracks(), event.track])
              : new MediaStream([event.track]),
          }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(remoteSocketId);
        }
      };

      pc.onnegotiationneeded = async () => {
        try {
          state.makingOffer = true;
          await pc.setLocalDescription();
          socketRef.current?.emit('webrtc:offer', {
            toSocketId: remoteSocketId,
            sdp: pc.localDescription,
          });
        } catch {
          // ignore transient negotiation errors
        } finally {
          state.makingOffer = false;
        }
      };

      return pc;
    },
    [cleanupPeer]
  );

  useEffect(() => {
    if (!token || !classId) return;

    let isDisposed = false;

    requestJson<{ iceServers: RTCIceServer[] }>('/api/webrtc/ice-config', {}, token)
      .then((cfg) => {
        if (!isDisposed && Array.isArray(cfg.iceServers) && cfg.iceServers.length > 0) {
          iceServersRef.current = cfg.iceServers;
        }
      })
      .catch(() => {});

    const socket = io(SOCKET_URL, {
      auth: { token, classId },
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setSelfSocketId(socket.id ?? null);
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('room:error', (p: { error?: string }) => {
      if (p?.error) onNotify(p.error);
    });

    socket.on('permission:denied', (p: { reason?: string }) => {
      if (p?.reason) onNotify(p.reason);
    });

    socket.on('permission:mic-updated', (p: { allowed?: boolean }) => {
      const allowed = Boolean(p?.allowed);
      setMicAllowed(allowed);
      if (!allowed) {
        setMicOn(false);
        const audioTrack = localStreamRef.current?.getAudioTracks()[0];
        if (audioTrack) audioTrack.enabled = false;
        syncTracksToPeers(localStreamRef.current, localScreenRef.current);
        onNotify('مدرس دسترسی میکروفون شما را بست');
      } else {
        onNotify('مدرس اجازه استفاده از میکروفون را به شما داد');
      }
    });

    socket.on(
      'room:state',
      (payload: {
        classInfo: { globalChatEnabled: boolean };
        participants: LiveParticipant[];
        roster: RoomRosterItem[];
      }) => {
        setParticipants(payload.participants || []);
        setRoster(payload.roster || []);
        setGlobalChatEnabled(Boolean(payload.classInfo?.globalChatEnabled));

        const me = payload.participants?.find((p) => p.socketId === socket.id);
        if (me) {
          setMicAllowed(me.micAllowed);
          setMicOn(me.micOn);
          setCameraOn(me.cameraOn);
          setHandRaised(me.handRaised);
          setScreenSharing(me.screenSharing);
        }
      }
    );

    socket.on('chat:history', (p: { messages: ChatMessage[] }) => setMessages(p.messages || []));

    socket.on('chat:message', (msg: ChatMessage) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    socket.on('room:peer-joined', async (payload: { socketId: string }) => {
      if (!payload?.socketId || payload.socketId === socket.id) return;
      const pc = createPeerConnection(payload.socketId);
      const state = peerStateRef.current.get(payload.socketId);
      if (pc.getSenders().length === 0 && !state?.makingOffer) {
        try {
          if (state) state.makingOffer = true;
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          await pc.setLocalDescription(offer);
          socket.emit('webrtc:offer', { toSocketId: payload.socketId, sdp: pc.localDescription });
        } catch {
          // handled by negotiation
        } finally {
          if (state) state.makingOffer = false;
        }
      }
    });

    socket.on(
      'webrtc:offer',
      async (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
        if (!payload?.fromSocketId || !payload?.sdp) return;
        const pc = createPeerConnection(payload.fromSocketId);
        const state = peerStateRef.current.get(payload.fromSocketId);
        const polite = Boolean(socket.id && socket.id < payload.fromSocketId);
        const offerCollision = Boolean(state?.makingOffer) || pc.signalingState !== 'stable';
        const ignoreOffer = !polite && offerCollision;
        if (state) state.ignoreOffer = ignoreOffer;
        if (ignoreOffer) return;

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc:answer', { toSocketId: payload.fromSocketId, sdp: pc.localDescription });
        } catch {
          // ignore
        }
      }
    );

    socket.on(
      'webrtc:answer',
      async (payload: { fromSocketId: string; sdp: RTCSessionDescriptionInit }) => {
        const pc = peersRef.current.get(payload.fromSocketId);
        if (!pc || !payload?.sdp) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        } catch {
          // ignore
        }
      }
    );

    socket.on(
      'webrtc:ice-candidate',
      async (payload: { fromSocketId: string; candidate: RTCIceCandidateInit }) => {
        const pc = peersRef.current.get(payload.fromSocketId);
        if (!pc || !payload?.candidate) return;
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch {
          // ignore
        }
      }
    );

    socket.on('room:peer-left', (p: { socketId: string }) => {
      if (p?.socketId) cleanupPeer(p.socketId);
    });

    return () => {
      isDisposed = true;
      socket.disconnect();
      socketRef.current = null;
      for (const sid of Array.from(peersRef.current.keys())) cleanupPeer(sid);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
        setLocalStream(null);
      }
      if (localScreenRef.current) {
        localScreenRef.current.getTracks().forEach((t) => t.stop());
        localScreenRef.current = null;
        setLocalScreenStream(null);
      }
      setConnected(false);
    };
  }, [token, classId, cleanupPeer, createPeerConnection, onNotify, syncTracksToPeers]);

  const ensureMediaStream = useCallback(async (wantAudio: boolean, wantVideo: boolean) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('مرورگر شما از دسترسی دوربین و میکروفون پشتیبانی نمی‌کند.');
    }
    const current = localStreamRef.current || new MediaStream();
    const needsAudio = wantAudio && current.getAudioTracks().length === 0;
    const needsVideo = wantVideo && current.getVideoTracks().length === 0;
    if (needsAudio || needsVideo) {
      const fresh = await navigator.mediaDevices.getUserMedia({
        audio: needsAudio,
        video: needsVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      fresh.getTracks().forEach((track) => current.addTrack(track));
      localStreamRef.current = current;
      setLocalStream(new MediaStream(current.getTracks()));
    }
    return current;
  }, []);

  const toggleMic = useCallback(async () => {
    if (role === 'student' && !micAllowed) {
      onNotify('ابتدا باید مجوز میکروفون را از مدرس دریافت کنید.');
      socketRef.current?.emit('media:update', { micOn: true });
      return;
    }
    const nextMic = !micOn;
    if (nextMic) {
      try {
        const stream = await ensureMediaStream(true, false);
        stream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        syncTracksToPeers(stream, localScreenRef.current);
      } catch {
        onNotify('دسترسی به میکروفون سیستم امکان‌پذیر نشد (وضعیت به سرور ارسال شد).');
      }
    } else if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      syncTracksToPeers(localStreamRef.current, localScreenRef.current);
    }
    setMicOn(nextMic);
    socketRef.current?.emit('media:update', { micOn: nextMic });
  }, [role, micAllowed, micOn, ensureMediaStream, syncTracksToPeers, onNotify]);

  const toggleCamera = useCallback(async () => {
    const nextCam = !cameraOn;
    if (nextCam) {
      try {
        const stream = await ensureMediaStream(false, true);
        stream.getVideoTracks().forEach((t) => {
          t.enabled = true;
        });
        setLocalStream(new MediaStream(stream.getTracks()));
        syncTracksToPeers(stream, localScreenRef.current);
      } catch {
        onNotify('دوربین یافت نشد یا دسترسی رد شد.');
        setCameraOn(false);
        socketRef.current?.emit('media:update', { cameraOn: false });
        return;
      }
    } else if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      setLocalStream(
        localStreamRef.current.getTracks().length > 0
          ? new MediaStream(localStreamRef.current.getTracks())
          : null
      );
      syncTracksToPeers(localStreamRef.current, localScreenRef.current);
    }
    setCameraOn(nextCam);
    socketRef.current?.emit('media:update', { cameraOn: nextCam });
  }, [cameraOn, ensureMediaStream, syncTracksToPeers, onNotify]);

  const toggleScreenShare = useCallback(async () => {
    if (role !== 'teacher') {
      onNotify('فقط مدرس مجاز به اشتراک‌گذاری صفحه نمایش است.');
      return;
    }
    if (screenSharing) {
      if (localScreenRef.current) {
        localScreenRef.current.getTracks().forEach((t) => t.stop());
        localScreenRef.current = null;
        setLocalScreenStream(null);
      }
      setScreenSharing(false);
      syncTracksToPeers(localStreamRef.current, null);
      socketRef.current?.emit('media:update', { screenSharing: false });
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenSharing(true);
      socketRef.current?.emit('media:update', { screenSharing: true });
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      localScreenRef.current = screen;
      setLocalScreenStream(screen);
      setScreenSharing(true);
      syncTracksToPeers(localStreamRef.current, screen);
      socketRef.current?.emit('media:update', { screenSharing: true });
      const videoTrack = screen.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          localScreenRef.current = null;
          setLocalScreenStream(null);
          setScreenSharing(false);
          syncTracksToPeers(localStreamRef.current, null);
          socketRef.current?.emit('media:update', { screenSharing: false });
        };
      }
    } catch {
      onNotify('اشتراک‌گذاری صفحه لغو شد.');
    }
  }, [role, screenSharing, syncTracksToPeers, onNotify]);

  const toggleHandRaise = useCallback(() => {
    const next = !handRaised;
    setHandRaised(next);
    socketRef.current?.emit('media:update', { handRaised: next });
  }, [handRaised]);

  const setStudentMicPermission = useCallback((targetUserId: string, allowed: boolean) => {
    socketRef.current?.emit('teacher:set-student-mic', { targetUserId, allowed });
  }, []);

  const muteAllStudents = useCallback(() => {
    socketRef.current?.emit('teacher:mute-all');
  }, []);

  const setGlobalChat = useCallback((enabled: boolean) => {
    socketRef.current?.emit('teacher:set-global-chat', { enabled });
  }, []);

  const sendChatMessage = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    socketRef.current?.emit('chat:send', { text: clean });
  }, []);

  return {
    connected,
    selfSocketId,
    participants,
    roster,
    globalChatEnabled,
    messages,
    micAllowed,
    micOn,
    cameraOn,
    handRaised,
    screenSharing,
    localStream,
    localScreenStream,
    remoteStreams,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    toggleHandRaise,
    setStudentMicPermission,
    muteAllStudents,
    setGlobalChat,
    sendChatMessage,
  };
}

// ============================================================================
// 4. APPLICATION CONTEXT
// ============================================================================
interface AppContextValue {
  route: AppRoute;
  navigate: (route: AppRoute) => void;
  role: UserRole;
  sessionToken: string | null;
  teacherName: string;
  teacherAuthenticated: boolean;
  mustChangePassword: boolean;
  studentName: string;
  classes: ClassSession[];
  rosterStudents: RosterStudent[];
  activeClass: ClassSession | null;
  classroomViewMode: ClassroomViewMode;
  setClassroomViewMode: (mode: ClassroomViewMode) => void;
  loginTeacher: (name: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logoutTeacher: () => void;
  refreshTeacherData: () => Promise<void>;
  updateTeacherPassword: (
    currentPass: string,
    newPass: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createNewClass: (title: string, schedule?: string) => Promise<ClassSession>;
  toggleClassStatus: (id: string) => Promise<void>;
  deleteClass: (id: string) => Promise<void>;
  addParticipant: (name: string, grade: string, classId: string) => Promise<void>;
  toggleRosterStudentMic: (classId: string, studentId: string, allowed: boolean) => Promise<void>;
  removeParticipant: (classId: string, studentId: string) => Promise<void>;
  enterClassroomAsTeacher: (classId?: string) => void;
  joinClassroomAsStudent: (
    studentName: string,
    code: string,
    avatar?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  leaveClassroom: () => void;
  notifications: NotificationItem[];
  markAllNotificationsRead: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  activeModal: InfoModalType;
  setActiveModal: (modal: InfoModalType) => void;
  darkModeUi: boolean;
  setDarkModeUi: (dark: boolean) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>('home');
  const [role, setRole] = useState<UserRole>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [teacherAuthenticated, setTeacherAuthenticated] = useState<boolean>(false);
  const [teacherName, setTeacherName] = useState<string>('دکتر سهراب کیانی');
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [studentName, setStudentName] = useState<string>('سارا محمدی');
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [rosterStudents, setRosterStudents] = useState<RosterStudent[]>([]);
  const [activeClass, setActiveClass] = useState<ClassSession | null>(null);
  const [classroomViewMode, setClassroomViewMode] = useState<ClassroomViewMode>('dark-grid');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<InfoModalType>(null);
  const [darkModeUi, setDarkModeUi] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkModeUi);
  }, [darkModeUi]);

  const pushNotification = useCallback((title: string) => {
    setNotifications((prev) => [
      { id: `notif-${Date.now()}`, title, time: 'هم‌اکنون', unread: true },
      ...prev.slice(0, 9),
    ]);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const refreshTeacherDataWithToken = useCallback(async (token: string) => {
    const [clsRes, stuRes] = await Promise.all([
      requestJson<{ classes: ApiClassRow[] }>('/api/teacher/classes', {}, token),
      requestJson<{ students: ApiStudentRow[] }>('/api/teacher/students', {}, token),
    ]);
    setClasses(clsRes.classes.map((row, idx) => mapApiClass(row, idx)));
    setRosterStudents(stuRes.students.map(mapApiStudent));
  }, []);

  const refreshTeacherData = useCallback(async () => {
    if (!sessionToken || role !== 'teacher') return;
    await refreshTeacherDataWithToken(sessionToken);
  }, [sessionToken, role, refreshTeacherDataWithToken]);

  const navigate = useCallback(
    (nextRoute: AppRoute) => {
      const protectedRoutes: AppRoute[] = [
        'teacher-dashboard',
        'teacher-classes',
        'create-class',
        'teacher-students',
        'change-password',
      ];
      if (protectedRoutes.includes(nextRoute) && !teacherAuthenticated) {
        setRoute('teacher-login');
        return;
      }
      setRoute(nextRoute);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [teacherAuthenticated]
  );

  const loginTeacher = async (name: string, password: string) => {
    try {
      const res = await requestJson<{
        token: string;
        teacher: { id: number; name: string; mustChangePassword: boolean };
      }>('/api/auth/teacher/login', {
        method: 'POST',
        body: JSON.stringify({ name, password }),
      });
      setSessionToken(res.token);
      setTeacherName(res.teacher.name);
      setMustChangePassword(res.teacher.mustChangePassword);
      setTeacherAuthenticated(true);
      setRole('teacher');
      await refreshTeacherDataWithToken(res.token);
      setRoute('teacher-dashboard');
      pushNotification(`ورود موفق به پنل ${res.teacher.name}`);
      if (res.teacher.mustChangePassword) {
        pushNotification('برای امنیت بیشتر، لطفاً رمز اولیه 8944 را تغییر دهید.');
      }
      showToast(`خوش آمدید ${res.teacher.name}`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'خطا در ورود مدرس' };
    }
  };

  const logoutTeacher = () => {
    setSessionToken(null);
    setTeacherAuthenticated(false);
    setRole(null);
    setClasses([]);
    setRosterStudents([]);
    setActiveClass(null);
    setRoute('home');
    showToast('از پنل مدرس خارج شدید');
  };

  const updateTeacherPassword = async (currentPassword: string, newPassword: string) => {
    if (!sessionToken) return { ok: false, error: 'نشست کاربری یافت نشد.' };
    try {
      await requestJson<{ ok: boolean; message: string }>(
        '/api/teacher/change-password',
        { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
        sessionToken
      );
      setMustChangePassword(false);
      pushNotification('رمز عبور حساب کاربری شما با موفقیت تغییر یافت.');
      showToast('رمز عبور با موفقیت تغییر یافت');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'خطا در تغییر رمز عبور' };
    }
  };

  const createNewClass = async (title: string, schedule?: string) => {
    if (!sessionToken) throw new Error('لطفاً ابتدا وارد پنل مدرس شوید.');
    const res = await requestJson<{ classSession: ApiClassRow }>(
      '/api/teacher/classes',
      { method: 'POST', body: JSON.stringify({ title, schedule: schedule || '' }) },
      sessionToken
    );
    const mapped = mapApiClass(res.classSession, 0);
    setClasses((prev) => [mapped, ...prev]);
    pushNotification(`کلاس «${mapped.title}» با کد ${mapped.code} ایجاد شد.`);
    showToast(`کلاس «${mapped.title}» با کد ${mapped.code} ساخته شد`);
    return mapped;
  };

  const toggleClassStatus = async (id: string) => {
    if (!sessionToken) return;
    const target = classes.find((c) => c.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'ended' : 'active';
    await requestJson<{ classSession: ApiClassRow }>(
      `/api/teacher/classes/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      sessionToken
    );
    await refreshTeacherData();
    showToast(nextStatus === 'ended' ? 'کلاس به پایان رسید' : 'کلاس مجدداً فعال شد');
  };

  const deleteClass = async (id: string) => {
    if (!sessionToken) return;
    await requestJson<{ ok: boolean }>(
      `/api/teacher/classes/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      sessionToken
    );
    setClasses((prev) => prev.filter((c) => c.id !== id));
    setRosterStudents((prev) => prev.filter((s) => s.classId !== id));
    showToast('کلاس از فهرست حذف شد');
  };

  const addParticipant = async (name: string, grade: string, classId: string) => {
    if (!sessionToken) return;
    await requestJson<{ student: ApiStudentRow }>(
      `/api/teacher/classes/${encodeURIComponent(classId)}/students`,
      { method: 'POST', body: JSON.stringify({ name, grade }) },
      sessionToken
    );
    await refreshTeacherData();
    showToast(`دانش‌آموز «${name}» اضافه شد`);
  };

  const toggleRosterStudentMic = async (classId: string, studentId: string, allowed: boolean) => {
    if (!sessionToken) return;
    await requestJson<{ ok: boolean; allowed: boolean }>(
      `/api/teacher/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}/mic`,
      { method: 'PATCH', body: JSON.stringify({ allowed }) },
      sessionToken
    );
    setRosterStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, micAllowed: allowed } : s))
    );
  };

  const removeParticipant = async (classId: string, studentId: string) => {
    if (!sessionToken) return;
    await requestJson<{ ok: boolean }>(
      `/api/teacher/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
      { method: 'DELETE' },
      sessionToken
    );
    setRosterStudents((prev) => prev.filter((s) => s.id !== studentId));
    setClasses((prev) =>
      prev.map((c) =>
        c.id === classId ? { ...c, studentCount: Math.max(0, c.studentCount - 1) } : c
      )
    );
    showToast('دانش‌آموز از لیست حذف شد');
  };

  const enterClassroomAsTeacher = (classId?: string) => {
    const target = classId
      ? classes.find((c) => c.id === classId) || classes[0]
      : classes.find((c) => c.status === 'active') || classes[0];
    if (!target) {
      showToast('کلاس فعالی برای ورود یافت نشد. ابتدا یک کلاس بسازید.');
      return;
    }
    setActiveClass(target);
    setRole('teacher');
    setClassroomViewMode('light-presentation');
    setRoute('classroom');
  };

  const joinClassroomAsStudent = async (name: string, code: string, avatar?: string) => {
    try {
      const res = await requestJson<{
        token: string;
        classSession: ApiClassRow;
        student: { id: string; name: string; micAllowed: boolean; avatar?: string };
      }>('/api/auth/student/join', {
        method: 'POST',
        body: JSON.stringify({ studentName: name, code, avatar }),
      });
      setSessionToken(res.token);
      setStudentName(res.student.name);
      setActiveClass(mapApiClass(res.classSession, 0));
      setRole('student');
      setTeacherAuthenticated(false);
      setClassroomViewMode('dark-grid');
      setRoute('classroom');
      showToast(`وارد کلاس «${res.classSession.title}» شدید`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'کد کلاس وارد شده معتبر نیست',
      };
    }
  };

  const leaveClassroom = () => {
    if (role === 'teacher' && teacherAuthenticated) {
      refreshTeacherData().catch(() => {});
      setRoute('teacher-dashboard');
    } else {
      setSessionToken(null);
      setRole(null);
      setActiveClass(null);
      setRoute('home');
    }
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        role,
        sessionToken,
        teacherName,
        teacherAuthenticated,
        mustChangePassword,
        studentName,
        classes,
        rosterStudents,
        activeClass,
        classroomViewMode,
        setClassroomViewMode,
        loginTeacher,
        logoutTeacher,
        refreshTeacherData,
        updateTeacherPassword,
        createNewClass,
        toggleClassStatus,
        deleteClass,
        addParticipant,
        toggleRosterStudentMic,
        removeParticipant,
        enterClassroomAsTeacher,
        joinClassroomAsStudent,
        leaveClassroom,
        notifications,
        markAllNotificationsRead,
        toastMessage,
        showToast,
        activeModal,
        setActiveModal,
        darkModeUi,
        setDarkModeUi,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

// ============================================================================
// 5. SHARED UI COMPONENTS
// ============================================================================
const AvatarImage: React.FC<{
  src?: string;
  alt: string;
  fallbackText: string;
  className?: string;
  fallbackClassName?: string;
}> = ({
  src,
  alt,
  fallbackText,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center font-semibold',
}) => {
  const [hasError, setHasError] = useState(false);
  if (!src || hasError) {
    return (
      <div className={fallbackClassName} aria-label={alt}>
        {fallbackText.slice(0, 1)}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setHasError(true)}
    />
  );
};

const SiteFooter: React.FC = () => {
  const { setActiveModal } = useApp();
  return (
    <footer className="w-full bg-surface-container-low dark:bg-inverse-surface mt-auto">
      <div className="flex flex-col md:flex-row justify-between items-center w-full px-6 py-4 max-w-7xl mx-auto gap-4">
        <p className="text-body-sm text-on-surface-variant dark:text-surface-variant">
          © ۲۰۲۵ کلاس‌یار. تمامی حقوق محفوظ است.
        </p>
        <nav className="flex flex-wrap items-center justify-center gap-6">
          {(
            [
              { id: 'about', label: 'درباره ما' },
              { id: 'guide', label: 'راهنمای استفاده' },
              { id: 'privacy', label: 'حریم خصوصی' },
              { id: 'support', label: 'تماس با پشتیبانی' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveModal(item.id)}
              className="text-label-md text-on-surface-variant dark:text-surface-variant hover:text-primary dark:hover:text-inverse-primary transition-colors"
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
    </footer>
  );
};

const TopNavBar: React.FC<{ variant?: 'home' | 'teacher'; onOpenMobileSidebar?: () => void }> = ({
  variant = 'home',
  onOpenMobileSidebar,
}) => {
  const {
    route,
    navigate,
    teacherAuthenticated,
    teacherName,
    notifications,
    markAllNotificationsRead,
    setActiveModal,
  } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => n.unread).length;
  const isTeacherRoute = [
    'teacher-dashboard',
    'teacher-classes',
    'create-class',
    'teacher-students',
    'change-password',
  ].includes(route);

  return (
    <header className="sticky top-0 z-30 w-full bg-surface-container-lowest dark:bg-inverse-surface shadow-sm dark:shadow-none">
      <div className="flex justify-between items-center w-full px-4 md:px-6 max-w-7xl mx-auto h-16">
        <div className="flex items-center gap-3">
          {variant === 'teacher' && onOpenMobileSidebar && (
            <button
              type="button"
              aria-label="باز کردن منو"
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-low transition-colors"
            >
              <span className="material-symbols-outlined">menu</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-title-lg font-bold text-primary dark:text-inverse-primary tracking-tight group shrink-0"
          >
            <span
              className={`w-9 h-9 ${
                variant === 'home' ? 'rounded-lg bg-primary group-hover:bg-primary-container' : 'rounded-xl bg-primary'
              } text-on-primary flex items-center justify-center shadow-sm transition-colors`}
            >
              <span className="material-symbols-outlined text-[20px] material-symbols-filled">
                {variant === 'home' ? 'video_camera_front' : 'school'}
              </span>
            </span>
            <span className="whitespace-nowrap">کلاس‌یار</span>
          </button>
        </div>

        <nav className="hidden md:flex items-center gap-6">
          {(
            [
              { id: 'home', label: 'صفحه اصلی', active: route === 'home' },
              { id: 'student-login', label: 'ورود دانش‌آموز', active: route === 'student-login' },
              { id: 'teacher-login', label: 'ورود مدرس', active: route === 'teacher-login' },
              {
                id: teacherAuthenticated ? 'teacher-dashboard' : 'teacher-login',
                label: 'داشبورد مدرس',
                active: isTeacherRoute,
              },
            ] as const
          ).map((nav, i) => (
            <button
              key={i}
              type="button"
              onClick={() => navigate(nav.id)}
              className={`text-label-lg whitespace-nowrap px-2.5 py-1.5 rounded-lg transition-all duration-200 ${
                nav.active
                  ? 'text-primary dark:text-inverse-primary font-bold border-b-2 border-primary rounded-none pb-1'
                  : 'text-on-surface-variant dark:text-surface-variant hover:bg-surface-container-low dark:hover:bg-surface-dim hover:text-on-surface'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 md:gap-3 shrink-0 relative">
          <button
            type="button"
            onClick={() => navigate(teacherAuthenticated ? 'create-class' : 'teacher-login')}
            className="hidden sm:inline-flex items-center gap-1.5 bg-primary hover:bg-primary-container text-on-primary text-label-lg px-4 py-2 rounded-lg shadow-sm transition-all duration-200 active:scale-95 whitespace-nowrap"
          >
            {variant === 'teacher' && (
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
            )}
            <span>ایجاد کلاس</span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="اعلان‌ها"
              onClick={() => {
                setNotifOpen((p) => !p);
                if (!notifOpen && unreadCount > 0) markAllNotificationsRead();
              }}
              className="p-2 rounded-lg text-on-surface-variant dark:text-surface-variant hover:bg-surface-container-low transition-colors relative"
            >
              <span className="material-symbols-outlined text-[22px]">notifications</span>
              {unreadCount > 0 && (
                <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-error"></span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute left-0 mt-2 w-72 bg-surface-container-lowest rounded-xl border border-outline-variant/50 shadow-xl p-3 z-50 space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-outline-variant/40">
                  <span className="text-title-md text-on-surface">اعلان‌ها</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-label-md text-primary hover:underline"
                  >
                    بستن
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant py-3 text-center">
                    اعلان جدیدی ثبت نشده است.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {notifications.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-lg bg-surface-container-low/70">
                        <p className="text-body-sm text-on-surface">{n.title}</p>
                        <span className="text-label-sm text-on-surface-variant block mt-1">
                          {n.time}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="تنظیمات"
            onClick={() => setActiveModal('settings')}
            className="p-2 rounded-lg text-on-surface-variant dark:text-surface-variant hover:bg-surface-container-low transition-colors"
          >
            <span className="material-symbols-outlined text-[22px]">settings</span>
          </button>

          {variant === 'teacher' && (
            <button
              type="button"
              onClick={() => navigate('teacher-dashboard')}
              title={teacherName}
              className="w-9 h-9 rounded-full overflow-hidden border border-outline-variant/60 shrink-0"
            >
              <AvatarImage
                src={IMAGES.teacherHeaderAvatar}
                alt="تصویر پروفایل مدرس"
                fallbackText={teacherName}
              />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

const TeacherShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { route, navigate, logoutTeacher, teacherName } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: AppRoute; label: string; icon: string }[] = [
    { id: 'teacher-dashboard', label: 'داشبورد', icon: 'dashboard' },
    { id: 'teacher-classes', label: 'کلاس‌های من', icon: 'video_camera_front' },
    { id: 'create-class', label: 'ایجاد کلاس', icon: 'add_circle' },
    { id: 'teacher-students', label: 'مدیریت دانش‌آموزان', icon: 'group' },
  ];

  const handleNav = (id: AppRoute) => {
    navigate(id);
    setMobileOpen(false);
  };

  return (
    <div className="bg-background text-on-background min-h-screen flex flex-col">
      <TopNavBar variant="teacher" onOpenMobileSidebar={() => setMobileOpen(true)} />
      <div className="flex-1 flex max-w-7xl w-full mx-auto relative">
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-on-surface/40 z-40 lg:hidden backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
        )}
        <aside
          className={`fixed lg:sticky top-0 lg:top-16 right-0 z-50 lg:z-20 h-screen lg:h-[calc(100vh-4rem)] w-64 shrink-0 bg-surface-container-low dark:bg-inverse-surface transform transition-transform duration-300 ease-out flex flex-col justify-between p-4 ${
            mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full overflow-hidden border border-outline-variant/60 shrink-0">
                  <AvatarImage
                    src={IMAGES.teacherHeaderAvatar}
                    alt="آواتار مدرس"
                    fallbackText={teacherName}
                  />
                </div>
                <div className="min-w-0">
                  <h2 className="text-title-md text-on-surface dark:text-inverse-on-surface truncate">
                    پنل مدرس
                  </h2>
                  <p className="text-body-sm text-on-surface-variant dark:text-surface-variant truncate">
                    {teacherName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="بستن منو"
                onClick={() => setMobileOpen(false)}
                className="lg:hidden p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleNav('create-class')}
              className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primary-container text-on-primary text-label-lg py-2.5 px-4 rounded-xl shadow-sm transition-all duration-200 active:scale-95"
            >
              <span className="material-symbols-outlined text-[20px]">add_circle</span>
              <span>کلاس جدید</span>
            </button>

            <nav className="space-y-1.5">
              {navItems.map((item) => {
                const isActive = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-label-lg transition-all duration-200 active:scale-95 ${
                      isActive
                        ? 'bg-surface-container-lowest text-primary font-bold shadow-xs'
                        : 'text-on-surface-variant dark:text-surface-variant hover:bg-surface-container hover:text-on-surface'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[20px] ${
                        isActive ? 'material-symbols-filled' : ''
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-outline-variant/40 space-y-1.5">
            <button
              type="button"
              onClick={() => handleNav('change-password')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-label-lg transition-all duration-200 active:scale-95 ${
                route === 'change-password'
                  ? 'bg-surface-container-lowest text-primary font-bold shadow-xs'
                  : 'text-on-surface-variant dark:text-surface-variant hover:bg-surface-container hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">lock_reset</span>
              <span>تغییر رمز عبور</span>
            </button>
            <button
              type="button"
              onClick={logoutTeacher}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-error hover:bg-error-container/50 transition-all duration-200 active:scale-95 text-label-lg"
            >
              <span className="material-symbols-outlined text-[20px]">logout</span>
              <span>خروج</span>
            </button>
          </div>
        </aside>
        <main className="flex-1 p-4 md:p-6 min-w-0">{children}</main>
      </div>
      <SiteFooter />
    </div>
  );
};

const GlobalOverlays: React.FC = () => {
  const { toastMessage, activeModal, setActiveModal, darkModeUi, setDarkModeUi } = useApp();
  const modalContent: Record<
    Exclude<InfoModalType, null | 'settings'>,
    { title: string; body: string; icon: string }
  > = {
    about: {
      title: 'درباره کلاس‌یار',
      icon: 'school',
      body: '«کلاس‌یار» یک سامانه بومی و سبک برای برگزاری کلاس‌های آنلاین تعاملی است. مدرسان می‌توانند در چند ثانیه کلاس جدید بسازند، کد ۶ رقمی اختصاصی دریافت کنند و دسترسی صوتی و متنی دانش‌آموزان را به‌صورت لحظه‌ای مدیریت نمایند.',
    },
    guide: {
      title: 'راهنمای استفاده سریع',
      icon: 'menu_book',
      body: '۱) مدرس با نام و رمز عبور (رمز اولیه: 8944) وارد پنل می‌شود و کلاس جدید می‌سازد.\n۲) کد ۶ رقمی ساخته‌شده را برای دانش‌آموزان ارسال می‌کند.\n۳) دانش‌آموز از بخش «ورود دانش‌آموز»، پروفایل خود را انتخاب کرده و با وارد کردن کد ۶ رقمی مستقیم وارد کلاس آنلاین می‌شود.',
    },
    privacy: {
      title: 'حریم خصوصی و امنیت',
      icon: 'verified_user',
      body: 'تمام جلسات کلاس‌یار با کد دعوت ۶ رقمی اختصاصی محافظت می‌شوند و کنترل کامل میکروفون، دوربین و گفتگوی متنی شرکت‌کنندگان در اختیار مدرس میزبان و سرور است.',
    },
    support: {
      title: 'تماس با پشتیبانی',
      icon: 'support_agent',
      body: 'پشتیبانی فنی کلاس‌یار همه‌روزه از ساعت ۸ تا ۲۰ آماده پاسخگویی به مدرسان و دانش‌آموزان گرامی است.\nتلفن تماس: ۰۲۱-۸۸۰۰۱۲۳۴\nایمیل پشتیبانی: support@kelasyar.ir',
    },
  };

  return (
    <>
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-6 z-[70] flex items-center gap-2.5 bg-inverse-surface text-inverse-on-surface px-4 py-3 rounded-xl shadow-lg text-label-lg border border-outline-variant/20"
        >
          <span className="material-symbols-outlined text-tertiary-fixed-dim text-[20px]">
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}

      {activeModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-xs"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant/50 shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]">
                    {activeModal === 'settings' ? 'settings' : modalContent[activeModal].icon}
                  </span>
                </div>
                <h3 className="text-title-lg text-on-surface">
                  {activeModal === 'settings' ? 'تنظیمات سامانه' : modalContent[activeModal].title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setActiveModal(null)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {activeModal === 'settings' ? (
              <div className="space-y-4 pt-1">
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40">
                  <div>
                    <p className="text-label-lg text-on-surface">حالت نمایش تاریک</p>
                    <p className="text-body-sm text-on-surface-variant">
                      تغییر تم ظاهری نوار بالایی و پاورقی
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={darkModeUi}
                    onClick={() => setDarkModeUi(!darkModeUi)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                      darkModeUi ? 'bg-primary' : 'bg-outline'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow transition duration-200 ${
                        darkModeUi ? '-translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-body-md text-on-surface-variant leading-relaxed whitespace-pre-line">
                {modalContent[activeModal].body}
              </p>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-label-lg hover:bg-primary-container transition-colors"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// ============================================================================
// 6. PAGES
// ============================================================================
const HomePage: React.FC = () => {
  const { navigate, teacherAuthenticated } = useApp();
  return (
    <div className="bg-background text-on-background min-h-screen flex flex-col">
      <TopNavBar variant="home" />
      <main className="flex-1 flex flex-col justify-center py-12 md:py-16 px-4 md:px-6">
        <div className="max-w-5xl mx-auto w-full space-y-12">
          <section className="text-center max-w-2xl mx-auto space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-md">
              <span className="w-2 h-2 rounded-full bg-primary"></span>
              <span>پلتفرم آموزش آنلاین و کلاس‌های تعاملی</span>
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg text-on-surface tracking-tight text-balance">
              آموزش آنلاین با کیفیت، ساده و بدون وقفه
            </h1>
            <p className="text-body-lg text-on-surface-variant leading-relaxed">
              «کلاس‌یار» محیطی امن، سریع و اختصاصی برای برگزاری کلاس‌های زنده، اشتراک‌گذاری صفحه و تعامل مستقیم بین مدرس و دانش‌آموزان است.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2 text-label-md text-on-surface-variant">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">verified_user</span>
                <span>ارتباط پایدار و امن</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">bolt</span>
                <span>ورود سریع بدون نیاز به نصب</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">groups</span>
                <span>مدیریت هوشمند شرکت‌کنندگان</span>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
            <div className="group bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/40 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-xl bg-primary-fixed text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[28px] material-symbols-filled">school</span>
                </div>
                <div className="space-y-2">
                  <h2 className="text-headline-sm text-on-surface">ورود دانش‌آموز</h2>
                  <p className="text-body-md text-on-surface-variant leading-relaxed">
                    با وارد کردن کد ۶ رقمی کلاس، مستقیماً به کلاس آنلاین بپیوندید، در گفتگوها مشارکت کنید و محتوای آموزشی را دنبال نمایید.
                  </p>
                </div>
              </div>
              <div className="pt-8">
                <button
                  type="button"
                  onClick={() => navigate('student-login')}
                  className="w-full inline-flex items-center justify-center gap-2 bg-primary-container hover:bg-primary text-on-primary text-label-lg h-11 px-5 rounded-lg shadow-sm transition-all duration-200 active:scale-95"
                >
                  <span>ورود به کلاس به عنوان دانش‌آموز</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                </button>
              </div>
            </div>

            <div className="group bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/40 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-xl bg-secondary-container text-on-primary-fixed flex items-center justify-center">
                  <span className="material-symbols-outlined text-[28px] material-symbols-filled">co_present</span>
                </div>
                <div className="space-y-2">
                  <h2 className="text-headline-sm text-on-surface">ورود معلم</h2>
                  <p className="text-body-md text-on-surface-variant leading-relaxed">
                    کلاس جدید ایجاد کنید، کد دعوت بسازید، صفحه نمایش خود را به اشتراک بگذارید و دسترسی‌های صوتی و متنی دانش‌آموزان را مدیریت کنید.
                  </p>
                </div>
              </div>
              <div className="pt-8">
                <button
                  type="button"
                  onClick={() => navigate(teacherAuthenticated ? 'teacher-dashboard' : 'teacher-login')}
                  className="w-full inline-flex items-center justify-center gap-2 bg-on-primary-fixed hover:bg-on-primary-fixed-variant text-on-primary text-label-lg h-11 px-5 rounded-lg shadow-sm transition-all duration-200 active:scale-95"
                >
                  <span>ورود به پنل مدرس</span>
                  <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
};

const StudentLoginPage: React.FC = () => {
  const { navigate, joinClassroomAsStudent } = useApp();
  const [selectedProfileId, setSelectedProfileId] = useState(DEFAULT_STUDENT_PROFILES[0].id);
  const [studentName, setStudentName] = useState(DEFAULT_STUDENT_PROFILES[0].name);
  const [classCode, setClassCode] = useState('482910');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleCodeChange = (val: string) => {
    const clean = val.replace(/[^\d]/g, '').slice(0, 6);
    setClassCode(clean);
    if (!clean) setErrorMsg('لطفاً کد ۶ رقمی کلاس را وارد کنید');
    else if (!/^\d{6}$/.test(clean)) setErrorMsg('کد کلاس وارد شده معتبر نیست');
    else setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      setErrorMsg('لطفاً نام و نام خانوادگی خود را وارد کنید');
      return;
    }
    if (!/^\d{6}$/.test(classCode.trim())) {
      setErrorMsg('کد کلاس وارد شده معتبر نیست');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    const prof = DEFAULT_STUDENT_PROFILES.find((p) => p.id === selectedProfileId);
    const avatar = prof && prof.name === studentName.trim() ? prof.avatar : undefined;
    const result = await joinClassroomAsStudent(studentName, classCode, avatar);
    setIsLoading(false);
    if (!result.ok) setErrorMsg(result.error || 'کد کلاس وارد شده معتبر نیست');
  };

  return (
    <div className="bg-background text-on-surface min-h-screen flex flex-col justify-center items-center p-4 md:p-6 relative overflow-x-hidden">
      <main className="w-full max-w-lg mx-auto">
        <div className="mb-4 flex justify-start">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container-lowest transition-all text-label-lg"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
            <span>بازگشت به صفحه اصلی</span>
          </button>
        </div>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 shadow-lg p-6 md:p-8">
          <header className="flex flex-col items-center text-center mb-8">
            <div className="w-14 h-14 rounded-xl bg-on-primary-fixed flex items-center justify-center shadow-sm mb-4">
              <span className="material-symbols-outlined text-on-primary text-[32px] material-symbols-filled">school</span>
            </div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-title-lg font-bold text-on-primary-fixed tracking-tight">کلاس‌یار</span>
              <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-sm">
                پورتال دانش‌آموز
              </span>
            </div>
            <h1 className="text-headline-md text-on-surface mt-1">ورود دانش‌آموز به کلاس</h1>
            <p className="text-body-md text-on-surface-variant mt-1">
              پروفایل خود را انتخاب کنید یا نام و کد ۶ رقمی کلاس را وارد نمایید
            </p>
          </header>

          <form className="space-y-6" onSubmit={handleSubmit} noValidate>
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-label-lg text-on-surface font-semibold">
                  انتخاب پروفایل دانش‌آموزی پیش‌فرض
                </label>
                <span className="text-label-md text-on-surface-variant">انتخاب سریع</span>
              </div>
              <div className="grid grid-cols-3 gap-3" role="radiogroup">
                {DEFAULT_STUDENT_PROFILES.map((profile) => {
                  const isActive = selectedProfileId === profile.id && studentName === profile.name;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(profile.id);
                        setStudentName(profile.name);
                      }}
                      className={`group relative flex flex-col items-center p-3 rounded-xl transition-all text-center ${
                        isActive
                          ? 'border-2 border-primary-container bg-primary-fixed/30'
                          : 'border border-outline-variant/60 bg-surface-container-low/50 hover:bg-surface-container-low'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute top-2 left-2 w-5 h-5 rounded-full bg-primary-container text-on-primary flex items-center justify-center">
                          <span className="material-symbols-outlined text-[14px]">check</span>
                        </span>
                      )}
                      <div className="w-14 h-14 rounded-full overflow-hidden mb-2 border border-outline-variant">
                        <AvatarImage src={profile.avatar} alt={profile.name} fallbackText={profile.name} />
                      </div>
                      <span className="text-label-lg truncate w-full text-on-surface">{profile.name}</span>
                      <span className="text-label-sm mt-0.5 text-on-surface-variant">{profile.grade}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-label-lg text-on-surface mb-2" htmlFor="student-name">
                نام و نام خانوادگی دانش‌آموز
              </label>
              <input
                id="student-name"
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="نام خود را وارد کنید..."
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant/70 text-on-surface text-body-md focus:bg-surface-container-lowest focus:border-primary-container focus:ring-2 focus:ring-primary-container/20 outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-label-lg text-on-surface" htmlFor="class-code">
                  کد ۶ رقمی کلاس
                </label>
                <span className="text-label-md text-on-surface-variant">
                  کد نمونه:{' '}
                  <button
                    type="button"
                    dir="ltr"
                    onClick={() => handleCodeChange('482910')}
                    className="text-primary font-semibold hover:underline"
                  >
                    482910
                  </button>
                </span>
              </div>
              <input
                id="class-code"
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                required
                value={classCode}
                onChange={(e) => handleCodeChange(e.target.value)}
                placeholder="مثلاً 482910"
                className={`w-full h-11 px-4 rounded-lg text-on-surface text-title-md tracking-[0.25em] text-center focus:outline-none focus:ring-2 tabular-nums ${
                  errorMsg
                    ? 'bg-error-container/25 border-2 border-error focus:ring-error/25'
                    : 'bg-surface-container-low border border-outline-variant/70 focus:bg-surface-container-lowest focus:border-primary-container focus:ring-primary-container/20'
                }`}
              />
              {errorMsg && (
                <p className="mt-2 text-error text-label-md flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px]">error</span>
                  <span>{errorMsg}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-12 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-title-md flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-70"
            >
              <span className="material-symbols-outlined text-[20px]">login</span>
              <span>{isLoading ? 'در حال اتصال به کلاس...' : 'ورود به کلاس'}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};

const TeacherLoginPage: React.FC = () => {
  const { navigate, loginTeacher, teacherName: defaultTeacherName } = useApp();
  const [name, setName] = useState(defaultTeacherName || 'دکتر سهراب کیانی');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim() || !password.trim()) {
      setErrorMsg('لطفاً نام معلم و رمز عبور را وارد کنید.');
      return;
    }
    setIsLoading(true);
    const result = await loginTeacher(name, password);
    setIsLoading(false);
    if (!result.ok) setErrorMsg(result.error || 'نام معلم یا رمز عبور صحیح نیست.');
  };

  return (
    <div className="bg-background text-on-surface min-h-screen flex flex-col justify-between">
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant/60 shadow-lg p-6 sm:p-8">
          <div className="flex flex-col items-center text-center mb-8">
            <div className="w-14 h-14 rounded-xl bg-primary-fixed flex items-center justify-center text-primary mb-4">
              <span className="material-symbols-outlined text-3xl material-symbols-filled">school</span>
            </div>
            <span className="text-title-md text-primary font-bold mb-1">کلاس‌یار</span>
            <h1 className="text-headline-md text-on-surface">ورود مدرس</h1>
            <p className="text-body-sm text-on-surface-variant mt-1">
              برای مدیریت کلاس‌های آنلاین وارد حساب کاربری اختصاصی خود شوید
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit} noValidate>
            <div>
              <label className="block text-label-lg text-on-surface mb-2" htmlFor="teacherName">
                نام معلم
              </label>
              <input
                id="teacherName"
                type="text"
                autoComplete="username"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="نام و نام خانوادگی خود را وارد کنید"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-body-md focus:bg-surface-container-lowest focus:border-primary-container focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-label-lg text-on-surface mb-2" htmlFor="password">
                رمز عبور
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور خود را وارد کنید"
                  className="w-full h-11 pr-4 pl-11 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-body-md focus:bg-surface-container-lowest focus:border-primary-container focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="نمایش یا مخفی کردن رمز عبور"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface"
                >
                  <span className="material-symbols-outlined text-xl block">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              <p className="text-label-md text-on-surface-variant mt-2 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-base text-primary">info</span>
                <span>
                  رمز عبور اولیه در اولین ورود:{' '}
                  <strong className="text-on-surface" dir="ltr">
                    8944
                  </strong>
                </span>
              </p>
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                <span className="material-symbols-outlined text-lg shrink-0">error</span>
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-11 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-label-lg shadow-sm transition-all disabled:opacity-60"
            >
              {isLoading ? 'در حال ورود...' : 'ورود به پنل مدیریت'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-outline-variant/50 text-center">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="inline-flex items-center gap-1.5 text-label-lg text-on-surface-variant hover:text-primary"
            >
              <span className="material-symbols-outlined text-lg">arrow_forward</span>
              <span>بازگشت به صفحه اصلی</span>
            </button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
};

const TeacherDashboardPage: React.FC = () => {
  const { classes, navigate, enterClassroomAsTeacher, showToast, teacherName, mustChangePassword } =
    useApp();
  const [filter, setFilter] = useState<'all' | 'active' | 'ended'>('all');

  const activeCount = classes.filter((c) => c.status === 'active').length;
  const endedCount = classes.filter((c) => c.status === 'ended').length;
  const totalStudents = classes.reduce((sum, c) => sum + c.studentCount, 0);
  const filteredClasses = classes.filter((c) => filter === 'all' || c.status === filter);

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    showToast(`کد اختصاصی ${code} با موفقیت کپی شد`);
  };

  return (
    <TeacherShell>
      <div className="space-y-6">
        {mustChangePassword && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-primary-fixed/60 border border-primary/20">
            <div className="flex items-center gap-2.5 text-on-primary-fixed">
              <span className="material-symbols-outlined text-primary">security</span>
              <p className="text-body-sm">
                شما هنوز از رمز عبور اولیه (8944) استفاده می‌کنید. برای امنیت حساب خود، رمز عبورتان را تغییر دهید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('change-password')}
              className="px-3.5 py-1.5 rounded-lg bg-primary text-on-primary text-label-md shrink-0 hover:bg-primary-container transition-colors"
            >
              تغییر رمز عبور
            </button>
          </div>
        )}

        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-surface-container-lowest p-5 md:p-6 rounded-xl border border-outline-variant/40 shadow-xs">
          <div className="space-y-1">
            <h1 className="text-headline-md text-on-surface">
              سلام {teacherName}، به داشبورد کلاس‌یار خوش آمدید
            </h1>
            <p className="text-body-md text-on-surface-variant">
              وضعیت کلاس‌های آنلاین، کدهای دعوت و دانش‌آموزان خود را از اینجا مدیریت کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('create-class')}
            className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary-container text-on-primary text-label-lg px-5 py-3 rounded-xl shadow-sm transition-all active:scale-95 shrink-0"
          >
            <span className="material-symbols-outlined text-[22px]">add_circle</span>
            <span>ساخت کلاس جدید</span>
          </button>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            { label: 'کلاس‌های فعال', value: `${toPersianDigits(activeCount)} کلاس`, icon: 'video_camera_front', color: 'bg-primary-fixed text-primary' },
            { label: 'کل دانش‌آموزان', value: `${toPersianDigits(totalStudents)} نفر`, icon: 'group', color: 'bg-secondary-container text-primary' },
            { label: 'کل کلاس‌های من', value: `${toPersianDigits(classes.length)} کلاس`, icon: 'schedule', color: 'bg-tertiary-fixed text-tertiary' },
            { label: 'کلاس‌های پایان‌یافته', value: `${toPersianDigits(endedCount)} کلاس`, icon: 'task_alt', color: 'bg-surface-container-high text-on-surface-variant' },
          ].map((stat, idx) => (
            <div key={idx} className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/40 flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-body-sm text-on-surface-variant">{stat.label}</p>
                <p className="text-headline-md text-on-surface tabular-nums">{stat.value}</p>
              </div>
              <div className={`w-12 h-12 rounded-xl ${stat.color} flex items-center justify-center`}>
                <span className="material-symbols-outlined text-[26px]">{stat.icon}</span>
              </div>
            </div>
          ))}
        </section>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 overflow-hidden">
          <div className="p-5 border-b border-outline-variant/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-headline-sm text-on-surface">کلاس‌های ساخته‌شده</h2>
              <p className="text-body-sm text-on-surface-variant">
                کد ۶ رقمی هر کلاس را کپی کرده و در اختیار دانش‌آموزان قرار دهید.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {(['all', 'active', 'ended'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-label-md transition-colors ${
                    filter === key
                      ? 'bg-primary-fixed text-on-primary-fixed'
                      : 'text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {key === 'all' ? 'همه' : key === 'active' ? 'فعال' : 'پایان‌یافته'}
                </button>
              ))}
            </div>
          </div>

          {filteredClasses.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-title-md text-on-surface">هنوز کلاسی در این بخش ثبت نشده است</p>
              <button
                type="button"
                onClick={() => navigate('create-class')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-label-lg"
              >
                <span className="material-symbols-outlined text-[18px]">add_circle</span>
                <span>ایجاد اولین کلاس</span>
              </button>
            </div>
          ) : (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredClasses.map((cls) => {
                const isActive = cls.status === 'active';
                return (
                  <article
                    key={cls.id}
                    className={`p-5 rounded-xl bg-surface-container-low/60 border border-outline-variant/50 flex flex-col justify-between gap-4 ${
                      isActive ? 'hover:border-primary/40' : 'opacity-90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-label-md ${
                            isActive
                              ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-tertiary' : 'bg-outline'}`}></span>
                          {isActive ? 'فعال' : 'پایان‌یافته'}
                        </span>
                        <h3 className="text-title-lg text-on-surface pt-1">{cls.title}</h3>
                      </div>
                      <span className="text-body-sm text-on-surface-variant bg-surface-container-lowest px-2.5 py-1 rounded-lg border border-outline-variant/40 tabular-nums shrink-0">
                        {toPersianDigits(cls.studentCount)} دانش‌آموز
                      </span>
                    </div>

                    <div className="flex items-center justify-between bg-surface-container-lowest px-3.5 py-2.5 rounded-lg border border-outline-variant/40">
                      <div className="flex items-center gap-2">
                        <span className="text-body-sm text-on-surface-variant">کد اختصاصی:</span>
                        <span className="text-title-md tracking-widest tabular-nums text-primary" dir="ltr">
                          {cls.code}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(cls.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-label-md text-primary hover:bg-primary-fixed/60"
                      >
                        <span className="material-symbols-outlined text-[16px]">content_copy</span>
                        <span>کپی</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-body-sm text-on-surface-variant">{cls.schedule}</span>
                      <button
                        type="button"
                        disabled={!isActive}
                        onClick={() => enterClassroomAsTeacher(cls.id)}
                        className={`inline-flex items-center gap-1.5 text-label-lg px-4 py-2 rounded-lg transition-all whitespace-nowrap ${
                          isActive
                            ? 'bg-primary hover:bg-primary-container text-on-primary'
                            : 'bg-surface-container-high text-on-surface-variant cursor-not-allowed opacity-60'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {isActive ? 'login' : 'lock'}
                        </span>
                        <span>ورود به کلاس آنلاین</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </TeacherShell>
  );
};

const MyClassesPage: React.FC = () => {
  const { classes, navigate, enterClassroomAsTeacher, toggleClassStatus, deleteClass, showToast } =
    useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'ended'>('all');

  const filtered = classes.filter(
    (cls) =>
      (filter === 'all' || cls.status === filter) &&
      (cls.title.includes(search.trim()) || cls.code.includes(search.trim()))
  );

  return (
    <TeacherShell>
      <div className="space-y-6">
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/40">
          <div>
            <h1 className="text-headline-md text-on-surface">کلاس‌های من</h1>
            <p className="text-body-sm text-on-surface-variant">
              مدیریت وضعیت برگزاری، کدهای دعوت و ورود مستقیم به جلسات آنلاین
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('create-class')}
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary-container text-on-primary text-label-lg px-4 py-2.5 rounded-xl shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]">add_circle</span>
            <span>ساخت کلاس جدید</span>
          </button>
        </section>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو بر اساس نام یا کد ۶ رقمی..."
              className="flex-1 max-w-sm h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/60 text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <div className="flex items-center gap-2">
              {(['all', 'active', 'ended'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-label-md ${
                    filter === key
                      ? 'bg-primary-fixed text-on-primary-fixed'
                      : 'text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {key === 'all' ? 'همه' : key === 'active' ? 'فعال' : 'پایان‌یافته'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filtered.map((cls) => {
              const isActive = cls.status === 'active';
              return (
                <div
                  key={cls.id}
                  className="p-4 rounded-xl bg-surface-container-low/60 border border-outline-variant/50 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-label-sm ${
                          isActive
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                            : 'bg-surface-container-high text-on-surface-variant'
                        }`}
                      >
                        {isActive ? 'فعال' : 'پایان‌یافته'}
                      </span>
                      <h3 className="text-title-md text-on-surface">{cls.title}</h3>
                    </div>
                    <div className="flex items-center gap-3 text-body-sm text-on-surface-variant flex-wrap">
                      <span>{cls.schedule}</span>
                      <span>•</span>
                      <span>{toPersianDigits(cls.studentCount)} دانش‌آموز</span>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cls.code).catch(() => {});
                          showToast(`کد ${cls.code} کپی شد`);
                        }}
                        className="text-primary hover:underline tabular-nums"
                      >
                        کد: {cls.code}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        toggleClassStatus(cls.id).catch((e) =>
                          showToast(e instanceof Error ? e.message : 'خطا')
                        )
                      }
                      className="px-3 py-2 rounded-lg border border-outline-variant/60 bg-surface-container-lowest text-on-surface-variant text-label-md"
                    >
                      {isActive ? 'اتمام کلاس' : 'فعال‌سازی مجدد'}
                    </button>
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => enterClassroomAsTeacher(cls.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-label-md"
                      >
                        <span className="material-symbols-outlined text-[18px]">login</span>
                        <span>ورود به کلاس</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="حذف کلاس"
                      onClick={() =>
                        deleteClass(cls.id).catch((e) =>
                          showToast(e instanceof Error ? e.message : 'خطا')
                        )
                      }
                      className="p-2 rounded-lg text-error hover:bg-error-container/50"
                    >
                      <span className="material-symbols-outlined text-[18px]">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </TeacherShell>
  );
};

const CreateClassPage: React.FC = () => {
  const { createNewClass, enterClassroomAsTeacher, classes, showToast } = useApp();
  const [className, setClassName] = useState('');
  const [schedule, setSchedule] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [createdClass, setCreatedClass] = useState<ClassSession | null>(classes[0] || null);
  const [copied, setCopied] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) {
      setInputError('لطفاً نام کلاس را وارد کنید.');
      return;
    }
    setInputError(null);
    setIsSubmitting(true);
    try {
      const created = await createNewClass(className, schedule);
      setCreatedClass(created);
      setClassName('');
      setSchedule('');
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'خطا در ساخت کلاس');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <TeacherShell>
      <div className="max-w-2xl mx-auto py-4 md:py-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-headline-md text-on-surface">ساخت کلاس جدید</h1>
          <p className="text-body-md text-on-surface-variant">
            نام کلاس خود را وارد کنید تا کد ۶ رقمی یکتا در پایگاه داده ثبت و صادر شود.
          </p>
        </div>

        <section className="bg-surface-container-lowest rounded-xl p-6 md:p-8 shadow-sm border border-outline-variant/40 space-y-6">
          <form className="space-y-5" onSubmit={handleSubmit} noValidate>
            <div>
              <label className="block text-label-lg text-on-surface mb-2" htmlFor="class-name-input">
                نام کلاس <span className="text-error">*</span>
              </label>
              <input
                id="class-name-input"
                type="text"
                value={className}
                onChange={(e) => {
                  setClassName(e.target.value);
                  if (e.target.value.trim()) setInputError(null);
                }}
                placeholder="مثلاً: ریاضی پیشرفته - پایه دوازدهم"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
              />
              {inputError && <p className="text-label-md text-error mt-1">{inputError}</p>}
            </div>

            <div>
              <label className="block text-label-lg text-on-surface mb-2" htmlFor="class-schedule-input">
                زمان برگزاری (اختیاری)
              </label>
              <input
                id="class-schedule-input"
                type="text"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                placeholder="مثلاً: دوشنبه و چهارشنبه • ساعت ۱۶:۳۰"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary-container"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 bg-primary-container hover:bg-primary text-on-primary rounded-lg text-label-lg flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[20px]">add_circle</span>
              <span>{isSubmitting ? 'در حال ایجاد کلاس...' : 'ساخت کلاس'}</span>
            </button>
          </form>

          {createdClass && (
            <div className="pt-6 border-t border-outline-variant/40 space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-title-md text-on-surface">کد اختصاصی کلاس آماده است</span>
                <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-label-md">
                  {createdClass.title}
                </span>
              </div>

              <div className="bg-surface-container-low rounded-xl p-6 text-center border border-outline-variant/50 space-y-2">
                <p className="text-label-md text-on-surface-variant">کد ورود ۶ رقمی دانش‌آموزان</p>
                <div dir="ltr" className="text-headline-lg tracking-[0.35em] text-primary font-extrabold select-all tabular-nums">
                  {createdClass.code}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(createdClass.code).catch(() => {});
                    setCopied(true);
                    showToast(`کد ${createdClass.code} کپی شد`);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="h-11 px-4 rounded-lg bg-secondary-container hover:bg-primary-fixed text-on-primary-fixed-variant text-label-lg flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {copied ? 'check' : 'content_copy'}
                  </span>
                  <span>{copied ? 'کپی شد!' : 'کپی کردن کد کلاس'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => enterClassroomAsTeacher(createdClass.id)}
                  className="h-11 px-4 rounded-lg bg-primary-container hover:bg-primary text-on-primary text-label-lg flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-[20px]">video_call</span>
                  <span>ورود مستقیم به کلاس</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </TeacherShell>
  );
};

const ManageStudentsPage: React.FC = () => {
  const {
    rosterStudents,
    classes,
    toggleRosterStudentMic,
    addParticipant,
    removeParticipant,
    refreshTeacherData,
  } = useApp();
  const [search, setSearch] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('all');
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState('پایه یازدهم');
  const [targetClassId, setTargetClassId] = useState(classes[0]?.id || '');

  useEffect(() => {
    if (!targetClassId && classes.length > 0) setTargetClassId(classes[0].id);
  }, [classes, targetClassId]);

  useEffect(() => {
    refreshTeacherData().catch(() => {});
  }, [refreshTeacherData]);

  const filtered = rosterStudents.filter(
    (p) =>
      p.name.includes(search.trim()) &&
      (selectedClassId === 'all' || p.classId === selectedClassId)
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !targetClassId) return;
    await addParticipant(newName, newGrade, targetClassId);
    setNewName('');
  };

  return (
    <TeacherShell>
      <div className="space-y-6">
        <section className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/40">
          <h1 className="text-headline-md text-on-surface">مدیریت دانش‌آموزان</h1>
          <p className="text-body-sm text-on-surface-variant">
            افزودن دانش‌آموز جدید، کنترل مجوز میکروفون و مشاهده فهرست کلاس‌ها
          </p>
        </section>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 p-5">
          <h2 className="text-title-md text-on-surface mb-4">افزودن دانش‌آموز به کلاس</h2>
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="نام و نام خانوادگی دانش‌آموز"
              className="h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/70 text-body-md text-on-surface"
            />
            <input
              type="text"
              value={newGrade}
              onChange={(e) => setNewGrade(e.target.value)}
              placeholder="پایه تحصیلی"
              className="h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/70 text-body-md text-on-surface"
            />
            <select
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
              className="h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/70 text-body-md text-on-surface"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={classes.length === 0}
              className="h-10 px-4 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-label-lg flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">person_add</span>
              <span>افزودن</span>
            </button>
          </form>
        </section>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام دانش‌آموز..."
              className="flex-1 max-w-sm h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/60 text-body-md text-on-surface"
            />
            <div className="flex items-center gap-2">
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/60 text-body-sm text-on-surface"
              >
                <option value="all">همه کلاس‌ها</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.title}
                  </option>
                ))}
              </select>
              <span className="text-label-md text-on-surface-variant tabular-nums whitespace-nowrap">
                {toPersianDigits(filtered.length)} نفر
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {filtered.map((student) => (
              <div
                key={student.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-container-low/50 border border-outline-variant/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full overflow-hidden shrink-0">
                    <AvatarImage alt={student.name} fallbackText={student.name} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-label-lg text-on-surface truncate">{student.name}</p>
                    <p className="text-label-sm text-on-surface-variant">
                      {student.grade} • {student.classTitle} ({student.classCode})
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      toggleRosterStudentMic(student.classId, student.id, !student.micAllowed)
                    }
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md ${
                      student.micAllowed
                        ? 'bg-tertiary text-on-tertiary'
                        : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {student.micAllowed ? 'mic' : 'mic_off'}
                    </span>
                    <span>{student.micAllowed ? 'میکروفون مجاز' : 'میکروفون بسته'}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="حذف دانش‌آموز"
                    onClick={() => removeParticipant(student.classId, student.id)}
                    className="p-2 rounded-lg text-error hover:bg-error-container/40"
                  >
                    <span className="material-symbols-outlined text-[18px]">person_remove</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </TeacherShell>
  );
};

const ChangePasswordPage: React.FC = () => {
  const { updateTeacherPassword, navigate, teacherName } = useApp();
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newPass !== confirmPass) {
      setErrorMsg('رمز عبور جدید و تکرار آن یکسان نیستند.');
      return;
    }
    setIsSubmitting(true);
    const res = await updateTeacherPassword(currentPass, newPass);
    setIsSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'خطا در تغییر رمز عبور');
      return;
    }
    setSuccessMsg(`رمز عبور حساب «${teacherName}» با موفقیت و به‌صورت امن در سرور تغییر یافت.`);
    setCurrentPass('');
    setNewPass('');
    setConfirmPass('');
  };

  return (
    <TeacherShell>
      <div className="max-w-xl mx-auto py-4 space-y-6">
        <div className="space-y-1">
          <h1 className="text-headline-md text-on-surface">تغییر رمز عبور معلم</h1>
          <p className="text-body-sm text-on-surface-variant">
            رمز عبور جدید فقط برای حساب کاربری «{teacherName}» به‌صورت هش‌شده ذخیره می‌شود و رمز سایر مدرسان را تغییر نمی‌دهد.
          </p>
        </div>

        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 p-6 space-y-5 shadow-xs">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-label-lg text-on-surface mb-1.5" htmlFor="curr-pass">
                رمز عبور فعلی (در اولین تغییر: 8944)
              </label>
              <input
                id="curr-pass"
                type="password"
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="رمز عبور فعلی را وارد کنید"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-body-md text-on-surface"
              />
            </div>
            <div>
              <label className="block text-label-lg text-on-surface mb-1.5" htmlFor="new-pass">
                رمز عبور جدید
              </label>
              <input
                id="new-pass"
                type="password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="حداقل ۴ کاراکتر"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-body-md text-on-surface"
              />
            </div>
            <div>
              <label className="block text-label-lg text-on-surface mb-1.5" htmlFor="conf-pass">
                تکرار رمز عبور جدید
              </label>
              <input
                id="conf-pass"
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="رمز عبور جدید را مجدداً وارد کنید"
                className="w-full h-11 px-4 rounded-lg bg-surface-container-low border border-outline-variant text-body-md text-on-surface"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-body-sm">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-body-sm">
                {successMsg}
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 h-11 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-label-lg disabled:opacity-60"
              >
                {isSubmitting ? 'در حال ذخیره...' : 'ذخیره رمز عبور جدید'}
              </button>
              <button
                type="button"
                onClick={() => navigate('teacher-dashboard')}
                className="h-11 px-5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-label-lg"
              >
                بازگشت
              </button>
            </div>
          </form>
        </section>
      </div>
    </TeacherShell>
  );
};

// ============================================================================
// 7. LIVE CLASSROOM PAGE (Dark Grid + Light Presentation & Control Drawer)
// ============================================================================
const VideoStream: React.FC<{
  stream: MediaStream | null | undefined;
  muted?: boolean;
  className?: string;
}> = ({ stream, muted = false, className = 'w-full h-full object-cover' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream]);
  return <video ref={videoRef} autoPlay playsInline muted={muted} className={className} />;
};

const ClassroomPage: React.FC = () => {
  const {
    role,
    sessionToken,
    teacherName,
    studentName,
    activeClass,
    classroomViewMode,
    setClassroomViewMode,
    leaveClassroom,
    showToast,
  } = useApp();

  const isTeacher = role === 'teacher';
  const {
    connected,
    selfSocketId,
    participants,
    roster,
    globalChatEnabled,
    messages,
    micAllowed,
    micOn,
    cameraOn,
    handRaised,
    screenSharing,
    localStream,
    localScreenStream,
    remoteStreams,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    toggleHandRaise,
    setStudentMicPermission,
    muteAllStudents,
    setGlobalChat,
    sendChatMessage,
  } = useClassroomRealtime({
    token: sessionToken,
    classId: activeClass?.id ?? null,
    role,
    onNotify: showToast,
  });

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [chatText, setChatText] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [lightPanelTab, setLightPanelTab] = useState<'access' | 'chat'>('access');
  const [mobileSideOpen, setMobileSideOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const chatListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setElapsedSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (chatListRef.current) {
      chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
    }
  }, [messages, classroomViewMode, lightPanelTab]);

  if (!activeClass) return null;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    sendChatMessage(chatText);
    setChatText('');
  };

  const handleCopyInviteCode = () => {
    navigator.clipboard?.writeText(activeClass.code).catch(() => {});
    showToast(`کد کلاس ${activeClass.code} کپی شد`);
  };

  const canSendChat = isTeacher || globalChatEnabled;
  const selfName = isTeacher ? teacherName : studentName;
  const activeMicUsers = participants.filter((p) => p.micOn && p.micAllowed);
  const liveTeacher = participants.find((p) => p.role === 'teacher');
  const liveStudents = participants.filter((p) => p.role === 'student');

  const getStreamForParticipant = (p: LiveParticipant | undefined): MediaStream | null => {
    if (!p) return null;
    return p.socketId === selfSocketId ? localStream : remoteStreams[p.socketId] || null;
  };

  const onlineByUserId = new Map<string, LiveParticipant>();
  for (const p of liveStudents) onlineByUserId.set(p.userId, p);

  const teacherControlList = roster
    .map((r) => {
      const live = onlineByUserId.get(r.id);
      return {
        userId: r.id,
        name: r.name,
        micAllowed: live ? live.micAllowed : r.micAllowed,
        micOn: live ? live.micOn : false,
        online: Boolean(live),
        avatar: live?.avatar,
      };
    })
    .filter((item) => item.name.includes(studentSearch.trim()));

  const teacherStream = getStreamForParticipant(liveTeacher);
  const teacherHasVideo = Boolean(
    liveTeacher?.cameraOn && teacherStream && teacherStream.getVideoTracks().length > 0
  );

  // VIEW 1: DARK VIDEO GRID & CHAT VIEW
  if (classroomViewMode === 'dark-grid') {
    return (
      <div className="bg-on-secondary-fixed text-inverse-on-surface h-screen flex flex-col overflow-hidden select-none">
        <header className="h-14 shrink-0 bg-on-primary-fixed/80 backdrop-blur-md px-4 md:px-6 flex items-center justify-between shadow-sm z-20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-on-primary text-[20px]">video_camera_front</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-title-md text-on-primary font-bold shrink-0">کلاس‌یار</span>
              <span className="text-secondary-fixed-dim/40">|</span>
              <h1 className="text-label-lg text-inverse-on-surface truncate max-w-[160px] sm:max-w-xs">
                {activeClass.title}
              </h1>
              <button
                type="button"
                onClick={handleCopyInviteCode}
                className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-on-secondary-fixed-variant/50 hover:bg-on-secondary-fixed-variant text-secondary-fixed text-label-sm tabular-nums"
              >
                <span dir="ltr">{activeClass.code}</span>
                <span className="material-symbols-outlined text-[13px]">content_copy</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setClassroomViewMode('light-presentation')}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-on-secondary-fixed-variant/60 hover:bg-primary-container text-inverse-on-surface text-label-sm"
            >
              <span className="material-symbols-outlined text-[15px]">present_to_all</span>
              <span>نمای ارائه و کنترل</span>
            </button>

            <div className="flex items-center gap-1.5 bg-error/20 text-error-container px-2.5 py-1 rounded-full">
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-error animate-pulse' : 'bg-outline'}`}></span>
              <span className="text-label-sm">{connected ? 'زنده' : 'در حال اتصال...'}</span>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 bg-on-secondary-fixed-variant/50 px-3 py-1 rounded-full text-secondary-fixed-dim">
              <span className="material-symbols-outlined text-[16px]">schedule</span>
              <span className="text-label-md tabular-nums" dir="ltr">
                {formatDurationPersian(elapsedSeconds)}
              </span>
            </div>
          </div>
        </header>

        <div className="flex-1 flex overflow-hidden relative">
          <main className="flex-1 flex flex-col p-3 md:p-4 overflow-y-auto dark-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4 my-auto max-w-6xl mx-auto w-full">
              {/* Teacher Video Card */}
              <div className="sm:col-span-2 lg:col-span-2 relative rounded-xl overflow-hidden bg-on-secondary-fixed-variant/40 border-2 border-tertiary-fixed-dim shadow-lg aspect-video">
                {teacherHasVideo ? (
                  <VideoStream stream={teacherStream} muted={liveTeacher?.socketId === selfSocketId} />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-on-primary-fixed/85">
                    {teacherStream &&
                      liveTeacher?.socketId !== selfSocketId &&
                      teacherStream.getAudioTracks().length > 0 && (
                        <VideoStream stream={teacherStream} muted={false} className="hidden" />
                      )}
                    <div className="w-20 h-20 rounded-full overflow-hidden ring-2 ring-primary-container bg-primary-container text-on-primary flex items-center justify-center text-headline-md font-bold">
                      <AvatarImage
                        src={IMAGES.teacherFeaturedTile}
                        alt={activeClass.teacherName}
                        fallbackText={activeClass.teacherName}
                      />
                    </div>
                    <span className="text-body-sm text-secondary-fixed-dim">
                      {liveTeacher ? 'دوربین مدرس خاموش است' : 'در انتظار اتصال مدرس...'}
                    </span>
                    {liveTeacher?.screenSharing && (
                      <button
                        type="button"
                        onClick={() => setClassroomViewMode('light-presentation')}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-container text-on-primary text-label-sm"
                      >
                        <span className="material-symbols-outlined text-[14px]">present_to_all</span>
                        <span>مشاهده اشتراک صفحه مدرس</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="absolute top-3 left-3">
                  <span className="bg-primary-container/90 text-on-primary px-2.5 py-1 rounded-full text-label-sm flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">school</span>
                    مدرس
                  </span>
                </div>

                {liveTeacher?.micOn && (
                  <div className="absolute top-3 right-3 bg-tertiary/90 text-on-tertiary px-2.5 py-1 rounded-full flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] animate-pulse">graphic_eq</span>
                    <span className="text-label-sm">در حال صحبت</span>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-on-secondary-fixed/90 via-on-secondary-fixed/50 to-transparent p-3 pt-8 flex items-center justify-between">
                  <span className="text-title-md text-on-primary">{activeClass.teacherName}</span>
                  <span
                    className={`material-symbols-outlined text-[20px] ${
                      liveTeacher?.micOn ? 'text-tertiary-fixed-dim material-symbols-filled' : 'text-error'
                    }`}
                  >
                    {liveTeacher?.micOn ? 'mic' : 'mic_off'}
                  </span>
                </div>
              </div>

              {/* Connected Student Video Cards */}
              {liveStudents.map((student) => {
                const isSelf = student.socketId === selfSocketId;
                const stream = getStreamForParticipant(student);
                const hasVideo = Boolean(
                  student.cameraOn && stream && stream.getVideoTracks().length > 0
                );
                return (
                  <div
                    key={student.socketId}
                    className={`relative rounded-xl overflow-hidden bg-on-secondary-fixed-variant/40 shadow-md aspect-video ${
                      student.handRaised ? 'border-2 border-primary-container' : 'border border-outline-variant/15'
                    }`}
                  >
                    {hasVideo ? (
                      <VideoStream stream={stream} muted={isSelf} />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-on-secondary-fixed-variant/50">
                        {stream && !isSelf && stream.getAudioTracks().length > 0 && (
                          <VideoStream stream={stream} muted={false} className="hidden" />
                        )}
                        <div className="w-14 h-14 rounded-full overflow-hidden bg-secondary text-on-primary flex items-center justify-center text-title-md border border-outline-variant/30">
                          <AvatarImage src={student.avatar} alt={student.name} fallbackText={student.name} />
                        </div>
                        <span className="text-label-sm text-secondary-fixed-dim">دوربین خاموش</span>
                      </div>
                    )}

                    {student.handRaised && (
                      <div className="absolute top-2.5 right-2.5 bg-primary-container/90 text-on-primary px-2 py-0.5 rounded-full flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">front_hand</span>
                        <span className="text-label-sm">اجازه صحبت</span>
                      </div>
                    )}

                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-on-secondary-fixed/90 via-on-secondary-fixed/40 to-transparent p-2.5 pt-6 flex items-center justify-between">
                      <span className="text-label-lg text-on-primary truncate">
                        {isSelf ? `${student.name} (شما)` : student.name}
                      </span>
                      <span
                        className={`material-symbols-outlined text-[18px] ${
                          student.micOn && student.micAllowed
                            ? 'text-tertiary-fixed-dim material-symbols-filled'
                            : 'text-error'
                        }`}
                      >
                        {student.micOn && student.micAllowed ? 'mic' : 'mic_off'}
                      </span>
                    </div>
                  </div>
                );
              })}

              {liveStudents.length === 0 && (
                <div className="rounded-xl border border-dashed border-outline-variant/30 bg-on-secondary-fixed-variant/20 aspect-video flex flex-col items-center justify-center gap-2 p-4 text-center">
                  <span className="material-symbols-outlined text-3xl text-secondary-fixed-dim">group</span>
                  <p className="text-body-sm text-secondary-fixed-dim">
                    هنوز دانش‌آموز دیگری وارد این جلسه نشده است. کد{' '}
                    <span dir="ltr" className="text-inverse-primary font-bold">
                      {activeClass.code}
                    </span>{' '}
                    را به اشتراک بگذارید.
                  </p>
                </div>
              )}
            </div>
          </main>

          {/* Right/Left Side Panel: Active Mic Users, Present Participants, Live Chat */}
          <aside
            className={`${
              mobileSideOpen ? 'flex absolute inset-y-0 left-0 z-30' : 'hidden lg:flex'
            } flex-col w-[340px] xl:w-[360px] max-w-[90vw] shrink-0 bg-on-primary-fixed/95 lg:bg-on-primary-fixed/60 backdrop-blur-md border-r border-outline-variant/15 overflow-hidden`}
          >
            <div className="flex-1 flex flex-col min-h-0 border-b border-outline-variant/15">
              <div className="px-4 py-3 flex items-center justify-between bg-on-secondary-fixed-variant/30">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-inverse-primary text-[20px]">group</span>
                  <h2 className="text-title-md text-on-primary">شرکت‌کنندگان</h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="bg-primary-container/30 text-inverse-primary px-2 py-0.5 rounded-full text-label-sm tabular-nums">
                    {toPersianDigits(participants.length)} نفر حاضر
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileSideOpen(false)}
                    className="lg:hidden p-1 rounded text-secondary-fixed-dim hover:text-on-primary"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-4 dark-scrollbar">
                {/* Active Mic Users */}
                <div>
                  <span className="text-label-md text-tertiary-fixed-dim flex items-center gap-1.5 px-1 mb-2">
                    <span className="w-2 h-2 rounded-full bg-tertiary-fixed-dim"></span>
                    افراد دارای میکروفون فعال ({toPersianDigits(activeMicUsers.length)})
                  </span>
                  {activeMicUsers.length === 0 ? (
                    <p className="text-label-sm text-secondary-fixed-dim/70 px-2">
                      هم‌اکنون میکروفون فعالی روشن نیست.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {activeMicUsers.map((p) => (
                        <li
                          key={p.socketId}
                          className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-tertiary/15 border border-tertiary-fixed-dim/20"
                        >
                          <span className="text-label-lg text-on-primary truncate">{p.name}</span>
                          <span className="material-symbols-outlined text-tertiary-fixed-dim text-[18px] material-symbols-filled">
                            mic
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Present Users */}
                <div>
                  <span className="text-label-md text-secondary-fixed-dim block px-1 mb-2">
                    فهرست افراد حاضر در کلاس
                  </span>
                  <ul className="space-y-1">
                    {participants.map((p) => (
                      <li
                        key={p.socketId}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-on-secondary-fixed-variant/30 gap-2"
                      >
                        <span className="text-body-md text-inverse-on-surface truncate">
                          {p.name}
                          {p.role === 'teacher' ? ' (مدرس)' : ''}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {p.handRaised && (
                            <span className="material-symbols-outlined text-inverse-primary text-[16px]">
                              front_hand
                            </span>
                          )}
                          {isTeacher && p.role === 'student' ? (
                            <button
                              type="button"
                              onClick={() => setStudentMicPermission(p.userId, !p.micAllowed)}
                              className={`px-2 py-0.5 rounded text-label-sm flex items-center gap-1 ${
                                p.micAllowed
                                  ? 'bg-tertiary text-on-tertiary'
                                  : 'bg-on-secondary-fixed-variant text-secondary-fixed-dim'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                {p.micAllowed ? 'mic' : 'mic_off'}
                              </span>
                              <span>{p.micAllowed ? 'مجاز' : 'مسدود'}</span>
                            </button>
                          ) : (
                            <span
                              className={`material-symbols-outlined text-[18px] ${
                                p.micOn && p.micAllowed ? 'text-tertiary-fixed-dim' : 'text-secondary-fixed-dim/50'
                              }`}
                            >
                              {p.micOn && p.micAllowed ? 'mic' : 'mic_off'}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Chat Panel */}
            <div className="h-[44%] flex flex-col min-h-[240px]">
              <div className="px-4 py-2.5 flex items-center justify-between bg-on-secondary-fixed-variant/30 gap-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-inverse-primary text-[20px]">chat</span>
                  <h2 className="text-title-md text-on-primary">گفتگوی متنی</h2>
                </div>
                {isTeacher ? (
                  <button
                    type="button"
                    onClick={() => setGlobalChat(!globalChatEnabled)}
                    className={`px-2 py-0.5 rounded-full text-label-sm ${
                      globalChatEnabled
                        ? 'bg-tertiary/25 text-tertiary-fixed-dim'
                        : 'bg-error/25 text-error-container'
                    }`}
                  >
                    {globalChatEnabled ? 'پیام دانش‌آموز: مجاز' : 'پیام دانش‌آموز: بسته'}
                  </button>
                ) : (
                  <span className={`text-label-sm ${globalChatEnabled ? 'text-secondary-fixed-dim' : 'text-error-container'}`}>
                    {globalChatEnabled ? 'عمومی' : 'فقط خواندنی'}
                  </span>
                )}
              </div>

              <div ref={chatListRef} className="flex-1 overflow-y-auto p-3 space-y-3 dark-scrollbar">
                {messages.map((msg) => {
                  const isMine = msg.senderName === selfName;
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl p-2.5 ${
                        isMine ? 'bg-primary-container/25 border border-primary-container/30' : 'bg-on-secondary-fixed-variant/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-label-md ${msg.senderRole === 'teacher' ? 'text-inverse-primary' : 'text-tertiary-fixed-dim'}`}>
                          {isMine ? `${msg.senderName} (شما)` : msg.senderName}
                        </span>
                        <span className="text-label-sm text-secondary-fixed-dim/60 tabular-nums">{msg.time}</span>
                      </div>
                      <p className="text-body-sm text-inverse-on-surface">{msg.text}</p>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSendChat} className="p-3 bg-on-primary-fixed/80 border-t border-outline-variant/15 flex items-center gap-2">
                <input
                  type="text"
                  disabled={!canSendChat}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={canSendChat ? 'پیام خود را بنویسید...' : 'ارسال پیام برای دانش‌آموزان غیرفعال است'}
                  className="flex-1 bg-on-secondary-fixed-variant/50 border border-outline-variant/20 rounded-lg px-3 py-2 text-body-sm text-on-primary placeholder-secondary-fixed-dim/60 focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  aria-label="ارسال پیام"
                  disabled={!canSendChat}
                  className="w-9 h-9 rounded-lg bg-primary-container hover:bg-primary text-on-primary flex items-center justify-center shrink-0 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px]">send</span>
                </button>
              </form>
            </div>
          </aside>
        </div>

        <footer className="h-20 shrink-0 bg-on-primary-fixed/90 backdrop-blur-md px-4 md:px-6 flex items-center justify-center z-20 shadow-lg">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={toggleMic}
              className="flex items-center gap-2 px-3.5 sm:px-4 h-11 rounded-full bg-on-secondary-fixed-variant/70 hover:bg-on-secondary-fixed-variant text-on-primary"
            >
              <span className={`material-symbols-outlined text-[22px] ${micOn && micAllowed ? 'text-tertiary-fixed-dim' : 'text-error'}`}>
                {micOn && micAllowed ? 'mic' : 'mic_off'}
              </span>
              <span className="hidden sm:inline text-label-lg">
                {!isTeacher && !micAllowed ? 'میکروفون (بدون مجوز)' : 'میکروفون'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleCamera}
              className="flex items-center gap-2 px-3.5 sm:px-4 h-11 rounded-full bg-on-secondary-fixed-variant/70 hover:bg-on-secondary-fixed-variant text-on-primary"
            >
              <span className={`material-symbols-outlined text-[22px] ${cameraOn ? 'text-tertiary-fixed-dim' : 'text-error'}`}>
                {cameraOn ? 'videocam' : 'videocam_off'}
              </span>
              <span className="hidden sm:inline text-label-lg">دوربین</span>
            </button>

            {isTeacher && (
              <button
                type="button"
                onClick={() => {
                  toggleScreenShare();
                  setClassroomViewMode('light-presentation');
                }}
                className="flex items-center gap-2 px-3.5 sm:px-4 h-11 rounded-full bg-on-secondary-fixed-variant/70 hover:bg-primary-container text-on-primary"
              >
                <span className="material-symbols-outlined text-[22px]">screen_share</span>
                <span className="hidden md:inline text-label-lg">اشتراک‌گذاری صفحه</span>
              </button>
            )}

            {!isTeacher && (
              <button
                type="button"
                onClick={toggleHandRaise}
                className={`flex items-center gap-2 px-3.5 sm:px-4 h-11 rounded-full ${
                  handRaised ? 'bg-primary-container text-on-primary' : 'bg-on-secondary-fixed-variant/70 text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[22px]">front_hand</span>
                <span className="hidden sm:inline text-label-lg">اجازه صحبت</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileSideOpen((p) => !p)}
              className="lg:hidden flex items-center gap-2 px-3.5 h-11 rounded-full bg-on-secondary-fixed-variant/70 text-on-primary"
            >
              <span className="material-symbols-outlined text-[22px]">group</span>
            </button>

            <button
              type="button"
              onClick={leaveClassroom}
              className="flex items-center gap-2 px-4 sm:px-5 h-11 rounded-full bg-error hover:bg-on-error-container text-on-error shadow-md"
            >
              <span className="material-symbols-outlined text-[20px]">call_end</span>
              <span className="text-label-lg">خروج از کلاس</span>
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // VIEW 2: LIGHT PRESENTATION + TEACHER ACCESS CONTROL DRAWER
  const screenPresenterStream = isTeacher
    ? localScreenStream
    : liveTeacher?.screenSharing
      ? teacherStream
      : null;

  return (
    <div className="bg-background text-on-surface antialiased h-screen overflow-hidden flex flex-col">
      <header className="bg-surface-container-lowest shadow-sm z-30 shrink-0">
        <div className="flex justify-between items-center w-full px-4 md:px-6 h-16">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center text-on-primary">
                <span className="material-symbols-outlined text-[20px]">school</span>
              </div>
              <span className="text-title-lg font-bold text-primary">کلاس‌یار</span>
            </div>
            <div className="hidden sm:flex items-center gap-3 min-w-0">
              <h1 className="text-title-md text-on-surface truncate max-w-xs">{activeClass.title}</h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container text-label-md shrink-0">
                <span className={`w-2 h-2 rounded-full ${connected ? 'bg-error animate-pulse' : 'bg-outline'}`}></span>
                {connected ? 'در حال برگزاری' : 'در حال اتصال...'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setClassroomViewMode('dark-grid')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-primary-fixed text-on-surface-variant hover:text-on-primary-fixed text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]">grid_view</span>
              <span>نمای شبکه ویدیو</span>
            </button>

            <span className="hidden md:inline-block text-label-md text-on-surface tabular-nums" dir="ltr">
              {formatDurationPersian(elapsedSeconds)}
            </span>

            <button
              type="button"
              onClick={handleCopyInviteCode}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary-fixed text-on-primary-fixed text-label-md tabular-nums"
            >
              <span dir="ltr">{activeClass.code}</span>
              <span className="material-symbols-outlined text-[15px]">content_copy</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden relative">
        <main className="flex-1 flex flex-col p-4 md:p-6 overflow-hidden">
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-4 min-h-0">
            <div className="lg:col-span-3 bg-inverse-surface rounded-xl overflow-hidden relative shadow-md flex items-center justify-center border border-outline-variant/20">
              {screenPresenterStream ? (
                <VideoStream
                  stream={screenPresenterStream}
                  muted={isTeacher}
                  className="w-full h-full object-contain bg-black"
                />
              ) : screenSharing ? (
                <AvatarImage
                  src={IMAGES.presentationSlide}
                  alt="صفحه اشتراک‌گذاری مدرس"
                  fallbackText={activeClass.title}
                  className="w-full h-full object-cover opacity-95"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-inverse-on-surface p-6 text-center">
                  <span className="material-symbols-outlined text-5xl text-inverse-primary">present_to_all</span>
                  <p className="text-title-lg">اشتراک‌گذاری صفحه فعال نیست</p>
                  <p className="text-body-sm text-secondary-fixed-dim">
                    {isTeacher
                      ? 'برای اشتراک‌گذاری صفحه نمایش خود، دکمه اشتراک‌گذاری صفحه را بزنید.'
                      : 'در انتظار اشتراک‌گذاری صفحه توسط مدرس...'}
                  </p>
                </div>
              )}

              <div className="absolute bottom-4 right-4 w-36 sm:w-48 aspect-video rounded-xl overflow-hidden shadow-lg ring-2 ring-primary-container bg-inverse-surface">
                {teacherHasVideo ? (
                  <VideoStream stream={teacherStream} muted={liveTeacher?.socketId === selfSocketId} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-on-primary-fixed text-on-primary text-title-lg font-bold">
                    {teacherStream &&
                      liveTeacher?.socketId !== selfSocketId &&
                      teacherStream.getAudioTracks().length > 0 && (
                        <VideoStream stream={teacherStream} muted={false} className="hidden" />
                      )}
                    {activeClass.teacherName.slice(0, 1)}
                  </div>
                )}
                <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-inverse-surface/75 text-inverse-on-surface text-label-sm flex items-center gap-1">
                  <span className={`w-1.5 h-1.5 rounded-full ${liveTeacher?.micOn ? 'bg-tertiary-fixed-dim' : 'bg-error'}`}></span>
                  <span>{isTeacher ? 'شما (میزبان)' : activeClass.teacherName}</span>
                </div>
              </div>
            </div>

            <div className="hidden lg:flex flex-col gap-3 overflow-y-auto custom-scrollbar pr-1">
              {liveStudents.map((student) => {
                const isSelf = student.socketId === selfSocketId;
                const stream = getStreamForParticipant(student);
                const hasVideo = Boolean(
                  student.cameraOn && stream && stream.getVideoTracks().length > 0
                );
                return (
                  <div
                    key={student.socketId}
                    className="rounded-xl overflow-hidden relative aspect-video shadow-sm shrink-0 bg-surface-container-low border border-outline-variant/40 flex flex-col items-center justify-center gap-2"
                  >
                    {hasVideo ? (
                      <VideoStream stream={stream} muted={isSelf} />
                    ) : (
                      <>
                        {stream && !isSelf && stream.getAudioTracks().length > 0 && (
                          <VideoStream stream={stream} muted={false} className="hidden" />
                        )}
                        <div className="w-12 h-12 rounded-full bg-secondary-container text-on-secondary-fixed flex items-center justify-center text-title-md">
                          {student.name.slice(0, 1)}
                        </div>
                      </>
                    )}
                    <div className="absolute bottom-2 right-2 left-2 flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-md bg-inverse-surface/75 text-inverse-on-surface text-label-sm">
                        {isSelf ? `${student.name} (شما)` : student.name}
                      </span>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center ${
                          student.micOn && student.micAllowed ? 'bg-tertiary text-on-tertiary' : 'bg-error text-on-error'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {student.micOn && student.micAllowed ? 'mic' : 'mic_off'}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex justify-center">
            <div className="bg-inverse-surface text-inverse-on-surface px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                title="میکروفون"
                onClick={toggleMic}
                className="w-11 h-11 rounded-full bg-surface-dim/20 hover:bg-surface-dim/30 flex items-center justify-center"
              >
                <span className={`material-symbols-outlined text-[22px] ${micOn && micAllowed ? 'text-tertiary-fixed-dim' : 'text-error'}`}>
                  {micOn && micAllowed ? 'mic' : 'mic_off'}
                </span>
              </button>
              <button
                type="button"
                title="دوربین"
                onClick={toggleCamera}
                className="w-11 h-11 rounded-full bg-surface-dim/20 hover:bg-surface-dim/30 flex items-center justify-center"
              >
                <span className={`material-symbols-outlined text-[22px] ${cameraOn ? 'text-tertiary-fixed-dim' : 'text-error'}`}>
                  {cameraOn ? 'videocam' : 'videocam_off'}
                </span>
              </button>
              {isTeacher && (
                <button
                  type="button"
                  title="اشتراک‌گذاری صفحه"
                  onClick={toggleScreenShare}
                  className={`w-11 h-11 rounded-full flex items-center justify-center ${
                    screenSharing ? 'bg-primary-container text-on-primary' : 'bg-surface-dim/20 hover:bg-surface-dim/30'
                  }`}
                >
                  <span className="material-symbols-outlined text-[22px]">present_to_all</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (drawerOpen && lightPanelTab === 'access') setDrawerOpen(false);
                  else {
                    setLightPanelTab('access');
                    setDrawerOpen(true);
                  }
                }}
                className="h-11 px-4 rounded-full bg-primary text-on-primary flex items-center gap-2 text-label-lg"
              >
                <span className="material-symbols-outlined text-[20px]">group</span>
                <span className="hidden sm:inline">دانش‌آموزان</span>
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-label-sm tabular-nums">
                  {toPersianDigits(participants.length)}
                </span>
              </button>
              <button
                type="button"
                title="گفتگو"
                onClick={() => {
                  if (drawerOpen && lightPanelTab === 'chat') setDrawerOpen(false);
                  else {
                    setLightPanelTab('chat');
                    setDrawerOpen(true);
                  }
                }}
                className="w-11 h-11 rounded-full bg-surface-dim/20 hover:bg-surface-dim/30 flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[22px]">chat</span>
              </button>
              <button
                type="button"
                onClick={leaveClassroom}
                className="h-11 px-4 rounded-full bg-error hover:bg-error/90 text-on-error flex items-center gap-2 text-label-lg"
              >
                <span className="material-symbols-outlined text-[20px]">call_end</span>
                <span className="hidden sm:inline">{isTeacher ? 'پایان کلاس' : 'خروج از کلاس'}</span>
              </button>
            </div>
          </div>
        </main>

        {drawerOpen && (
          <aside className="fixed sm:static inset-y-0 left-0 w-full sm:w-[380px] bg-surface-container-lowest border-r border-outline-variant/60 shadow-xl flex flex-col z-40 sm:z-20 shrink-0">
            <div className="px-5 py-4 border-b border-outline-variant/50 flex items-center justify-between">
              <div>
                <h2 className="text-title-md text-on-surface">
                  {lightPanelTab === 'access'
                    ? isTeacher
                      ? 'پنل کنترل دسترسی معلم'
                      : 'شرکت‌کنندگان و وضعیت کلاس'
                    : 'گفتگوی متنی کلاس'}
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  {lightPanelTab === 'access'
                    ? 'مدیریت لحظه‌ای صدا، تصویر و گفتگو'
                    : globalChatEnabled
                      ? 'ارسال پیام برای همه آزاد است'
                      : 'وضعیت فعلی: فقط خواندنی'}
                </p>
              </div>
              <button
                type="button"
                aria-label="بستن پنل"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {lightPanelTab === 'access' ? (
              <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-5">
                <section className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/40 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={toggleMic}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-label-lg ${
                      micOn && micAllowed ? 'bg-tertiary text-on-tertiary' : 'bg-error text-on-error'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {micOn && micAllowed ? 'mic' : 'mic_off'}
                    </span>
                    <span>{micOn && micAllowed ? 'میکروفون روشن' : 'میکروفون خاموش'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-label-lg ${
                      cameraOn ? 'bg-primary text-on-primary' : 'bg-error text-on-error'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      {cameraOn ? 'videocam' : 'videocam_off'}
                    </span>
                    <span>{cameraOn ? 'دوربین روشن' : 'دوربین خاموش'}</span>
                  </button>
                </section>

                {isTeacher && (
                  <section className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/60 flex items-center justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => setGlobalChat(!globalChatEnabled)}
                        className="text-label-lg text-on-surface block text-right"
                      >
                        اجازه ارسال پیام برای دانش‌آموزان
                      </button>
                      <span className={`text-body-sm block mt-0.5 ${globalChatEnabled ? 'text-tertiary' : 'text-error'}`}>
                        {globalChatEnabled ? 'وضعیت فعلی: فعال برای همه' : 'وضعیت فعلی: غیرفعال (فقط خواندنی)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={globalChatEnabled}
                      onClick={() => setGlobalChat(!globalChatEnabled)}
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                        globalChatEnabled ? 'bg-primary' : 'bg-outline'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-on-primary shadow transition ${
                          globalChatEnabled ? '-translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </section>
                )}

                <section className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/40 space-y-2">
                  <span className="text-label-lg text-on-surface block">
                    افراد دارای میکروفون فعال ({toPersianDigits(activeMicUsers.length)})
                  </span>
                  {activeMicUsers.length === 0 ? (
                    <p className="text-body-sm text-on-surface-variant">میکروفون فعالی روشن نیست.</p>
                  ) : (
                    activeMicUsers.map((u) => (
                      <div key={u.socketId} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-surface-container-lowest">
                        <span className="text-label-md text-on-surface">{u.name}</span>
                        <span className="material-symbols-outlined text-[16px] text-tertiary">mic</span>
                      </div>
                    ))
                  )}
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-title-md text-on-surface">
                      فهرست دانش‌آموزان ({toPersianDigits(teacherControlList.length)})
                    </h3>
                    {isTeacher && (
                      <button
                        type="button"
                        onClick={muteAllStudents}
                        className="text-label-md text-error hover:bg-error-container/40 px-2.5 py-1 rounded-lg flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[16px]">mic_off</span>
                        <span>بستن صدای همه</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="جستجوی نام دانش‌آموز..."
                    className="w-full h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/60 text-body-md text-on-surface"
                  />
                  <div className="space-y-2.5">
                    {teacherControlList.map((student) => (
                      <div
                        key={student.userId}
                        className="flex items-center justify-between p-3 rounded-xl bg-surface-container-lowest border border-outline-variant/50 gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-label-lg text-on-surface truncate">{student.name}</p>
                          <span className={`text-label-sm ${student.online ? 'text-tertiary' : 'text-on-surface-variant'}`}>
                            {student.online ? 'حاضر در کلاس' : 'آفلاین'}
                          </span>
                        </div>
                        {isTeacher ? (
                          <button
                            type="button"
                            onClick={() => setStudentMicPermission(student.userId, !student.micAllowed)}
                            className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-md ${
                              student.micAllowed
                                ? 'bg-tertiary text-on-tertiary'
                                : 'bg-surface-container-low text-on-surface-variant border border-outline-variant'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {student.micAllowed ? 'mic' : 'mic_off'}
                            </span>
                            <span>{student.micAllowed ? 'مجاز' : 'اجازه میکروفون'}</span>
                          </button>
                        ) : (
                          <span className={`material-symbols-outlined text-[18px] ${student.micOn && student.micAllowed ? 'text-tertiary' : 'text-on-surface-variant'}`}>
                            {student.micOn && student.micAllowed ? 'mic' : 'mic_off'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div ref={chatListRef} className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
                  {messages.map((msg) => {
                    const isMine = msg.senderName === selfName;
                    return (
                      <div
                        key={msg.id}
                        className={`p-3 rounded-xl border ${
                          isMine ? 'bg-primary-fixed/40 border-primary/20' : 'bg-surface-container-low border-outline-variant/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-label-md text-primary font-semibold">
                            {isMine ? `${msg.senderName} (شما)` : msg.senderName}
                          </span>
                          <span className="text-label-sm text-on-surface-variant tabular-nums">{msg.time}</span>
                        </div>
                        <p className="text-body-sm text-on-surface">{msg.text}</p>
                      </div>
                    );
                  })}
                </div>
                <form onSubmit={handleSendChat} className="p-4 border-t border-outline-variant/50 flex items-center gap-2">
                  <input
                    type="text"
                    disabled={!canSendChat}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder={canSendChat ? 'پیام خود را بنویسید...' : 'ارسال پیام توسط مدرس بسته شده است'}
                    className="flex-1 h-10 px-3 rounded-lg bg-surface-container-low border border-outline-variant/60 text-body-sm text-on-surface disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!canSendChat}
                    aria-label="ارسال پیام"
                    className="w-10 h-10 rounded-lg bg-primary hover:bg-primary-container text-on-primary flex items-center justify-center shrink-0 disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">send</span>
                  </button>
                </form>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 8. ROOT ROUTER & BOOTSTRAP
// ============================================================================
const RouterSwitch: React.FC = () => {
  const { route } = useApp();
  switch (route) {
    case 'home':
      return <HomePage />;
    case 'student-login':
      return <StudentLoginPage />;
    case 'teacher-login':
      return <TeacherLoginPage />;
    case 'teacher-dashboard':
      return <TeacherDashboardPage />;
    case 'teacher-classes':
      return <MyClassesPage />;
    case 'create-class':
      return <CreateClassPage />;
    case 'teacher-students':
      return <ManageStudentsPage />;
    case 'change-password':
      return <ChangePasswordPage />;
    case 'classroom':
      return <ClassroomPage />;
    default:
      return <HomePage />;
  }
};

export default function App() {
  return (
    <AppProvider>
      <RouterSwitch />
      <GlobalOverlays />
    </AppProvider>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
