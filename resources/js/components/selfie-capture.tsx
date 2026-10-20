import { Camera, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * Time-in selfie for Start Shift.
 *
 * Opens the front camera in the page so it works on the till's laptop, where a
 * file input's `capture` hint is ignored. If the camera cannot be opened — no
 * permission, no camera, or a WebView without getUserMedia — it falls back to a
 * file input with capture="user", which opens the camera on phones.
 */
export function SelfieCapture({ value, onChange }: { value: File | null; onChange: (file: File | null) => void }) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [live, setLive] = useState(false);
    const [failed, setFailed] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);

    const stop = () => {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setLive(false);
    };

    const start = async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
            setFailed(true);
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
            streamRef.current = stream;
            setLive(true);
            setFailed(false);
            // The <video> renders once `live` is set; attach on the next tick.
            requestAnimationFrame(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.play().catch(() => {});
                }
            });
        } catch {
            setFailed(true);
        }
    };

    // Open the camera as soon as the step appears; always release it on close.
    useEffect(() => {
        if (!value) start();
        return stop;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!value) {
            setPreview(null);
            return;
        }
        const url = URL.createObjectURL(value);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [value]);

    const snap = () => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        // The preview is mirrored with CSS; the saved photo is drawn as the camera sees it.
        ctx.drawImage(video, 0, 0);
        canvas.toBlob(
            (blob) => {
                if (!blob) return;
                onChange(new File([blob], `time-in-${Date.now()}.jpg`, { type: 'image/jpeg' }));
                stop();
            },
            'image/jpeg',
            0.85,
        );
    };

    const retake = () => {
        onChange(null);
        start();
    };

    return (
        <div>
            <span className="mb-1 block text-xs font-medium text-gray-500">Time-in Selfie</span>
            <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-gray-900">
                {preview ? (
                    <img src={preview} alt="Your time-in selfie" className="h-full w-full object-cover" />
                ) : live ? (
                    <video ref={videoRef} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                ) : (
                    <p className="px-6 text-center text-sm text-gray-300">
                        {failed ? 'The camera could not be opened. Use the button below to take your selfie.' : 'Opening camera…'}
                    </p>
                )}
            </div>

            <div className="mt-3 flex gap-2">
                {preview ? (
                    <button type="button" onClick={retake} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-gray-300 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700">
                        <RotateCcw className="h-4 w-4" /> Retake
                    </button>
                ) : live ? (
                    <button type="button" onClick={snap} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                        <Camera className="h-4 w-4" /> Take Selfie
                    </button>
                ) : (
                    <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                        <Camera className="h-4 w-4" /> Take Selfie
                        <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            className="hidden"
                            onChange={(e) => onChange(e.target.files?.[0] ?? null)}
                        />
                    </label>
                )}
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Kept with this shift as proof of who timed in.</p>
        </div>
    );
}

export default SelfieCapture;
