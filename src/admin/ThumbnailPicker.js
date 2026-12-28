import React, { useEffect, useRef, useState } from "react";

const MAX_WIDTH = 1280;

// Draw the video's current frame to a JPEG File.
function grabFrame(video) {
  return new Promise((resolve, reject) => {
    const scale = Math.min(1, MAX_WIDTH / (video.videoWidth || MAX_WIDTH));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((video.videoWidth || 1280) * scale);
    canvas.height = Math.round((video.videoHeight || 720) * scale);
    try {
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(new File([blob], `thumbnail_${Date.now()}.jpg`, { type: "image/jpeg" }))
            : reject(new Error("Couldn't read the frame")),
        "image/jpeg",
        0.86
      );
    } catch (e) {
      // the video's server doesn't allow reading its pixels (CORS)
      reject(new Error("This video can't be captured here. Upload an image instead."));
    }
  });
}

// Grab a frame a little way into a video file, without showing anything.
function autoCapture(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    video.src = url;
    const done = (fn, arg) => {
      URL.revokeObjectURL(url);
      fn(arg);
    };
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(1.5, (video.duration || 3) / 3);
    };
    video.onseeked = () => grabFrame(video).then((f) => done(resolve, f), (e) => done(reject, e));
    video.onerror = () => done(reject, new Error("Couldn't read the video"));
  });
}

/**
 * Thumbnail for a project: upload an image, or pick a frame from the video.
 * value: the new File (or null). currentUrl: the saved thumbnail (edit mode).
 * videoSource: a File just chosen, or the saved video URL.
 */
export default function ThumbnailPicker({ value, onChange, currentUrl, removed, onRemovedChange, videoSource }) {
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const [preview, setPreview] = useState("");
  const [picking, setPicking] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [error, setError] = useState("");
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    if (!value) return setPreview("");
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  useEffect(() => {
    if (!videoSource) return setVideoUrl("");
    if (typeof videoSource === "string") return setVideoUrl(videoSource);
    const url = URL.createObjectURL(videoSource);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoSource]);

  // a new video with no thumbnail yet: take one automatically
  useEffect(() => {
    if (!(videoSource instanceof File) || value || (currentUrl && !removed)) return;
    let cancelled = false;
    autoCapture(videoSource)
      .then((file) => {
        if (!cancelled) {
          onChange(file);
          setAuto(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoSource]);

  const useFrame = async () => {
    setError("");
    try {
      onChange(await grabFrame(videoRef.current));
      onRemovedChange(false);
      setAuto(false);
      setPicking(false);
    } catch (e) {
      setError(e.message);
    }
  };

  const shown = preview || (!removed && currentUrl) || "";

  return (
    <div className="thumb-picker">
      <div className="thumb-preview">
        {shown ? (
          <img src={shown} alt="thumbnail preview" />
        ) : (
          <div className="thumb-empty">
            <span>🖼️</span>
            <small>No thumbnail. The site shows a generated cover.</small>
          </div>
        )}
        {preview && <span className="thumb-badge">{auto ? "Auto from video" : "New"}</span>}
      </div>

      <div className="thumb-actions">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files[0];
            if (file) {
              onChange(file);
              onRemovedChange(false);
              setAuto(false);
            }
            e.target.value = "";
          }}
        />
        <button type="button" className="admin-ghost-btn" onClick={() => inputRef.current.click()}>
          Upload image
        </button>
        {videoUrl && (
          <button type="button" className="admin-ghost-btn" onClick={() => setPicking((p) => !p)}>
            {picking ? "Close frame picker" : "Pick a frame from the video"}
          </button>
        )}
        {(value || (currentUrl && !removed)) && (
          <button
            type="button"
            className="admin-ghost-btn admin-ghost-btn--danger"
            onClick={() => {
              onChange(null);
              setAuto(false);
              if (currentUrl) onRemovedChange(true);
            }}
          >
            Remove
          </button>
        )}
        {removed && currentUrl && !value && (
          <button type="button" className="admin-ghost-btn" onClick={() => onRemovedChange(false)}>
            Undo remove
          </button>
        )}
      </div>

      {picking && videoUrl && (
        <div className="thumb-frame-picker">
          <video
            ref={videoRef}
            src={videoUrl}
            crossOrigin={typeof videoSource === "string" ? "anonymous" : undefined}
            controls
            muted
            preload="auto"
          />
          <div className="thumb-frame-row">
            <small>Pause or scrub to the frame you want.</small>
            <button type="button" className="custom-tag-add" onClick={useFrame}>
              Use this frame
            </button>
          </div>
        </div>
      )}
      {error && <small className="admin-error-text">{error}</small>}
    </div>
  );
}
