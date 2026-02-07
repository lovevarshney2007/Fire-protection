import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useParams } from "react-router-dom";

export default function View() {
  const { roomId } = useParams();
  const videoRef = useRef(null);
  const [detectionImage, setDetectionImage] = useState(null);

  useEffect(() => {
    const socket = io("https://qr-firewatch.onrender.com");
    let pc;
    let remoteDescriptionSet = false;
    let iceQueue = [];

    pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    // When remote stream arrives
    pc.ontrack = (event) => {
      videoRef.current.srcObject = event.streams[0];
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("ice-candidate", {
          roomId,
          candidate: event.candidate,
        });
      }
    };

    socket.on("connect", () => {
      console.log("Viewer connected:", socket.id);
      socket.emit("join-room", roomId);
    });

    socket.on("offer", async (offer) => {
      await pc.setRemoteDescription(offer);
      remoteDescriptionSet = true;

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.emit("answer", { roomId, answer });

      // Process queued ICE
      iceQueue.forEach((candidate) =>
        pc.addIceCandidate(candidate)
      );
      iceQueue = [];
    });

    socket.on("ice-candidate", async (candidate) => {
      if (remoteDescriptionSet) {
        await pc.addIceCandidate(candidate);
      } else {
        iceQueue.push(candidate);
      }
    });

    // 🔥 Fire detection listener
    socket.on("fire-detection", (result) => {
      if (result?.image_base64) {
        setDetectionImage(
          `data:image/${result.format};base64,${result.image_base64}`
        );
      }
    });

    return () => {
      socket.disconnect();
      pc.close();
    };
  }, [roomId]);

  return (
    <div className="relative w-full h-screen bg-black flex items-center justify-center">
      
      {/* Live WebRTC Stream */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className="max-w-full max-h-full"
      />

      {/* 🔥 Detection Overlay */}
      {detectionImage && (
        <>
          <img
            src={detectionImage}
            alt="Detection"
            className="absolute top-0 left-0 w-full h-full object-contain"
          />

          <div className="absolute top-4 left-4 bg-red-600 text-white px-4 py-2 rounded-lg font-bold animate-pulse shadow-lg">
            🔥 FIRE DETECTED
          </div>
        </>
      )}
    </div>
  );
}
