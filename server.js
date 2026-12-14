const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');

const app = express();
const PORT = process.env.PORT || 3000;

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 250 * 1024 * 1024 } // 250 MB max
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post(
  '/api/render-mp4',
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'audio', maxCount: 1 }
  ]),
  (req, res) => {
    const videoFile = req.files?.video?.[0];
    const audioFile = req.files?.audio?.[0];

    if (!videoFile) {
      return res.status(400).json({ error: 'Missing recorded video stream.' });
    }

    const outPath = path.join(os.tmpdir(), `story_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);

    const cleanup = () => {
      [videoFile?.path, audioFile?.path, outPath].forEach((p) => {
        if (p && fs.existsSync(p)) {
          fs.unlink(p, () => {});
        }
      });
    };

    const args = ['-y', '-i', videoFile.path];

    if (audioFile) {
      args.push('-i', audioFile.path);
      args.push('-map', '0:v:0', '-map', '1:a:0');
    } else {
      args.push('-map', '0:v:0', '-map', '0:a?');
    }

    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '22',
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-movflags', '+faststart',
      outPath
    );

    const ff = spawn(ffmpegPath, args);
    let stderr = '';

    ff.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    ff.on('error', (err) => {
      cleanup();
      if (!res.headersSent) {
        res.status(500).json({ error: 'FFmpeg failed to start: ' + err.message });
      }
    });

    ff.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(outPath)) {
        cleanup();
        if (!res.headersSent) {
          return res.status(500).json({
            error: 'MP4 encoding failed',
            details: stderr.slice(-600)
          });
        }
        return;
      }

      res.download(outPath, 'in-this-town-invisible-rule.mp4', (err) => {
        cleanup();
        if (err && !res.headersSent) {
          res.status(500).end();
        }
      });
    });
  }
);

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
