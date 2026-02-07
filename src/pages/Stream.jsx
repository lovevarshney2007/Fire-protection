import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { useParams } from "react-router-dom";

export default function Stream() {
  const { roomId } = useParams();
  const videoRef = useRef(null);
  const intervalRef = useRef(null);

  useEffect(() => {
    const socket = io("https://qr-firewatch.onrender.com");
    let pc;
    let remoteDescriptionSet = false;
    let iceQueue = [];

    const start = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: true,
      });

      videoRef.current.srcObject = stream;

      pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", {
            roomId,
            candidate: event.candidate,
          });
        }
      };

      socket.on("answer", async (answer) => {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(answer);
          remoteDescriptionSet = true;

          iceQueue.forEach((candidate) =>
            pc.addIceCandidate(candidate)
          );
          iceQueue = [];
        }
      });

      socket.on("ice-candidate", async (candidate) => {
        if (remoteDescriptionSet) {
          await pc.addIceCandidate(candidate);
        } else {
          iceQueue.push(candidate);
        }
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.emit("offer", { roomId, offer });

      // 🔥 START ML LOOP AFTER VIDEO READY
      videoRef.current.onloadedmetadata = () => {
        startMLLoop(socket);
      };
    };

    const startMLLoop = (socket) => {
      if (intervalRef.current) return; // prevent duplicate loop

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");

      intervalRef.current = setInterval(async () => {
        if (!videoRef.current) return;
        if (!videoRef.current.videoWidth) return;

        const video = videoRef.current;

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        ctx.drawImage(video, 0, 0);

        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.6)
        );

        if (!blob) return;

        const formData = new FormData();
        formData.append("image", blob);

        try {
          const res = await fetch(
            "https://keryptonite-8k3u.vercel.app/api/fires/draw_boxes_fire",
            {
              method: "POST",
              body: formData,
            }
          );

          const data = await res.json();

          if (data.image_base64) {
            socket.emit("fire-detection", {
              roomId,
              result: data,
            });
          }
        } catch (err) {
          console.error("ML detection error:", err);
        }
      }, 4000); // 4 seconds safer
    };

    socket.on("connect", () => {
      socket.emit("join-room", roomId);
      start();
    });

    return () => {
      socket.disconnect();
      if (pc) pc.close();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [roomId]);

  return (
    <div className="w-full h-screen bg-black flex items-center justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="max-w-full max-h-full"
      />
    </div>
  );
}
