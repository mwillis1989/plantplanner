/**
 * Client-side photo light & sharpness check + branded 1080x1350 share card generator.
 */
(function (global) {
  function loadImageFromBlob(blobOrUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      var isObjUrl = typeof blobOrUrl !== "string";
      var url = isObjUrl ? URL.createObjectURL(blobOrUrl) : blobOrUrl;
      img.onload = function () {
        if (isObjUrl) URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function (err) {
        if (isObjUrl) URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  /** Analyze brightness and edge sharpness on a tiny 64x64 canvas. */
  async function checkPhotoQuality(file) {
    try {
      var img = await loadImageFromBlob(file);
      var size = 64;
      var canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);
      var data = ctx.getImageData(0, 0, size, size).data;
      var gray = new Float32Array(size * size);
      var sum = 0;
      for (var i = 0, p = 0; i < data.length; i += 4, p++) {
        var lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        gray[p] = lum;
        sum += lum;
      }
      var brightness = sum / (size * size);

      // Simple Laplacian variance for sharpness
      var lapSum = 0;
      var lapSq = 0;
      var count = 0;
      for (var y = 1; y < size - 1; y++) {
        for (var x = 1; x < size - 1; x++) {
          var idx = y * size + x;
          var lap =
            4 * gray[idx] -
            gray[idx - 1] -
            gray[idx + 1] -
            gray[idx - size] -
            gray[idx + size];
          lapSum += lap;
          lapSq += lap * lap;
          count++;
        }
      }
      var mean = lapSum / count;
      var variance = lapSq / count - mean * mean;
      var sharpness = Math.sqrt(Math.max(0, variance));

      var warnings = [];
      if (brightness < 48) {
        warnings.push("Too dark — move somewhere brighter for a clearer match.");
      } else if (brightness > 235) {
        warnings.push("Very bright — step into light shade so leaf or wing details stand out.");
      }
      if (sharpness < 11) {
        warnings.push("A little blurry — hold steady and tap to focus.");
      }
      return { ok: warnings.length === 0, warnings: warnings, brightness: brightness, sharpness: sharpness };
    } catch (_) {
      return { ok: true, warnings: [], brightness: 128, sharpness: 25 };
    }
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var words = String(text || "").split(/\s+/);
    var lines = [];
    var cur = "";
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = words[i];
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  }

  /** Build a 1080x1350 branded discovery card PNG blob for phone share sheet or download. */
  async function buildShareCardBlob(opts) {
    var W = 1080;
    var H = 1350;
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");

    // Background: soft sage
    ctx.fillStyle = "#eef4ef";
    ctx.fillRect(0, 0, W, H);

    // Top photo frame
    var pad = 56;
    var imgH = 740;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad, pad, W - pad * 2, imgH, 32);
    ctx.clip();
    ctx.fillStyle = "#d5e4d9";
    ctx.fillRect(pad, pad, W - pad * 2, imgH);
    if (opts.photoUrl) {
      try {
        var img = await loadImageFromBlob(opts.photoUrl);
        var scale = Math.max((W - pad * 2) / img.width, imgH / img.height);
        var dw = img.width * scale;
        var dh = img.height * scale;
        ctx.drawImage(img, pad + (W - pad * 2 - dw) / 2, pad + (imgH - dh) / 2, dw, dh);
      } catch (_) {}
    }
    ctx.restore();

    // Text card
    var y = pad + imgH + 58;
    ctx.fillStyle = "#23533a";
    ctx.font = "700 28px 'Nunito Sans', system-ui, sans-serif";
    ctx.fillText((opts.badge || "BC FIELD DISCOVERY").toUpperCase(), pad, y);

    y += 66;
    ctx.fillStyle = "#163324";
    ctx.font = "800 58px Georgia, serif";
    var nameLines = wrapLines(ctx, opts.commonName || "Field Discovery", W - pad * 2, 2);
    nameLines.forEach(function (line) {
      ctx.fillText(line, pad, y);
      y += 66;
    });

    if (opts.scientificName) {
      ctx.fillStyle = "#4a6354";
      ctx.font = "italic 34px Georgia, serif";
      ctx.fillText(opts.scientificName, pad, y);
      y += 52;
    }

    if (opts.hook) {
      ctx.fillStyle = "#1f3529";
      ctx.font = "400 32px 'Nunito Sans', system-ui, sans-serif";
      wrapLines(ctx, opts.hook, W - pad * 2, 3).forEach(function (line) {
        ctx.fillText(line, pad, y);
        y += 44;
      });
    }

    // Footer bar
    ctx.fillStyle = "#1b4332";
    ctx.fillRect(0, H - 108, W, 108);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 32px 'Nunito Sans', system-ui, sans-serif";
    ctx.fillText("West Coast Plant Project", pad, H - 44);
    ctx.fillStyle = "#b7e4c7";
    ctx.textAlign = "right";
    ctx.fillText("plantproject.ca", W - pad, H - 44);

    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob);
      }, "image/png");
    });
  }

  global.WCPPPhotoCheck = {
    checkPhotoQuality: checkPhotoQuality,
    buildShareCardBlob: buildShareCardBlob,
  };
})(window);
