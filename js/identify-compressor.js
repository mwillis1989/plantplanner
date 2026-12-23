/**
 * Client-side image resizer & compressor for Insect (and future Plant) Identification.
 * Resizes longest edge to <= 1280px and encodes to WebP (with JPEG fallback).
 */
(function (global) {
  "use strict";

  const DEFAULT_MAX_DIM = 1280;
  const DEFAULT_QUALITY = 0.82;

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not decode image file."));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  }

  async function compressImageForIdentify(file, options) {
    const opts = options || {};
    const maxDim = opts.maxDimension || DEFAULT_MAX_DIM;
    const quality = opts.quality || DEFAULT_QUALITY;

    if (!file || !(file instanceof Blob)) {
      throw new Error("Invalid image file.");
    }

    const img = await loadImageFromFile(file);
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * maxDim) / width));
        width = maxDim;
      } else {
        width = Math.max(1, Math.round((width * maxDim) / height));
        height = maxDim;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }
    ctx.drawImage(img, 0, 0, width, height);

    // Prefer WebP for smaller outdoor mobile uploads; fallback to JPEG
    let blob = await canvasToBlob(canvas, "image/webp", quality);
    let mimeType = "image/webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
      mimeType = "image/jpeg";
    }
    if (!blob) {
      throw new Error("Image compression failed.");
    }

    return {
      blob,
      mimeType,
      width,
      height,
      byteSize: blob.size,
      ext: mimeType === "image/webp" ? "webp" : "jpg",
    };
  }

  global.WCPPIdentifyCompressor = {
    compressImageForIdentify,
  };
})(window);
