"use client";

import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };

/**
 * Scans QR codes with the camera. Uses the browser's barcode detector where it exists (Android Chrome)
 * and a JavaScript decoder elsewhere (iPhone Safari). Calls onCode for each new code seen.
 */
export function Scanner({
  onCode,
  onClose,
}: {
  onCode: (text: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let last = "";
    let lastAt = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const W = window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector };
    const detector = W.BarcodeDetector ? new W.BarcodeDetector({ formats: ["qr_code"] }) : null;

    const seen = (text: string) => {
      const now = Date.now();
      if (text === last && now - lastAt < 2500) return; // the same label still in view
      last = text;
      lastAt = now;
      onCode(text);
    };

    async function tick() {
      if (stop) return;
      const v = video.current;
      if (v && v.readyState >= 2 && ctx) {
        try {
          if (detector) {
            const found = await detector.detect(v);
            if (found[0]) seen(found[0].rawValue);
          } else {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (code?.data) seen(code.data);
          }
        } catch {
          // a frame that can't be read; try the next one
        }
      }
      setTimeout(tick, 250);
    }

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        void tick();
      })
      .catch(() =>
        setError(
          "The camera isn't available. Use your phone's camera app to scan labels, or tap items in the list.",
        ),
      );
    if (!navigator.mediaDevices) {
      Promise.resolve().then(() =>
        setError("This browser can't use the camera here. Tap items in the list instead."),
      );
    }

    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan a label"
      className="fixed inset-0 z-50 flex flex-col bg-black text-white"
    >
      <div className="flex items-center justify-between p-3">
        <p className="font-medium">Point at a product label</p>
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
      {error ? (
        <p className="p-5">{error}</p>
      ) : (
        <video
          ref={video}
          className="min-h-0 flex-1 object-cover"
          playsInline
          muted
          aria-label="Camera view"
        />
      )}
    </div>
  );
}
