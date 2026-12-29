package com.rahim.mathvideo;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.List;

/** Makes a normal MP4 (H.264 + AAC) frame by frame, so a slow phone only takes longer, it never drops frames. */
class Encoder {
    private static final int RATE = 44100;
    private final int w, h, fps;
    private final MediaCodec video, audio;
    private final MediaMuxer muxer;
    private final List<byte[]> sound = new ArrayList<>();
    private final List<MediaCodec.BufferInfo> soundInfo = new ArrayList<>();
    private MediaFormat soundFormat;
    private long samples, frames;
    private int videoTrack = -1, audioTrack = -1;
    private byte[] y, u, v;
    private boolean closed;

    Encoder(File out, int w, int h, int fps, int bitrate) throws IOException {
        this.w = w;
        this.h = h;
        this.fps = fps;
        MediaFormat f = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
        f.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        f.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        video = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        video.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        video.start();
        MediaFormat a = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 1);
        a.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        a.setInteger(MediaFormat.KEY_BIT_RATE, 128000);
        a.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
        audio = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
        audio.configure(a, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        audio.start();
        muxer = new MediaMuxer(out.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
    }

    /** 16-bit mono PCM. All sound must arrive before the first frame. */
    void sound(byte[] pcm) {
        int at = 0;
        while (at < pcm.length) {
            int i = audio.dequeueInputBuffer(10000);
            if (i >= 0) {
                ByteBuffer b = audio.getInputBuffer(i);
                b.clear();
                int n = Math.min(b.remaining() & ~1, pcm.length - at);
                b.put(pcm, at, n);
                audio.queueInputBuffer(i, 0, n, samples * 1000000L / RATE, 0);
                samples += n / 2;
                at += n;
            }
            drainSound(false);
        }
    }

    void soundEnd() {
        while (true) {
            int i = audio.dequeueInputBuffer(10000);
            if (i >= 0) {
                audio.queueInputBuffer(i, 0, 0, samples * 1000000L / RATE, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                break;
            }
            drainSound(false);
        }
        drainSound(true);
    }

    private void drainSound(boolean toEnd) {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long limit = System.currentTimeMillis() + 15000;
        while (true) {
            int i = audio.dequeueOutputBuffer(info, toEnd ? 10000 : 0);
            if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                soundFormat = audio.getOutputFormat();
            } else if (i >= 0) {
                if (info.size > 0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                    ByteBuffer b = audio.getOutputBuffer(i);
                    byte[] data = new byte[info.size];
                    b.position(info.offset);
                    b.get(data);
                    MediaCodec.BufferInfo copy = new MediaCodec.BufferInfo();
                    copy.set(0, info.size, info.presentationTimeUs, info.flags);
                    sound.add(data);
                    soundInfo.add(copy);
                }
                audio.releaseOutputBuffer(i, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
            } else if (i == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!toEnd) return;
                if (System.currentTimeMillis() > limit) throw new IllegalStateException("audio encoder stopped");
            }
        }
    }

    /** A JPEG of the next frame, or null to repeat the previous one. */
    void frame(byte[] jpeg) {
        if (jpeg != null) toYuv(BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length));
        long limit = System.currentTimeMillis() + 15000;
        int i;
        while ((i = video.dequeueInputBuffer(10000)) < 0) {
            drainVideo(false);
            if (System.currentTimeMillis() > limit) throw new IllegalStateException("video encoder stopped");
        }
        Image img = video.getInputImage(i);
        Image.Plane[] p = img.getPlanes();
        fill(p[0], y, w, h);
        fill(p[1], u, w / 2, h / 2);
        fill(p[2], v, w / 2, h / 2);
        video.queueInputBuffer(i, 0, w * h * 3 / 2, frames * 1000000L / fps, 0);
        frames++;
        drainVideo(false);
    }

    private void toYuv(Bitmap bmp) {
        if (bmp.getWidth() != w || bmp.getHeight() != h) bmp = Bitmap.createScaledBitmap(bmp, w, h, true);
        int[] top = new int[w], bottom = new int[w];
        if (y == null) {
            y = new byte[w * h];
            u = new byte[w * h / 4];
            v = new byte[w * h / 4];
        }
        for (int row = 0; row < h; row += 2) {
            bmp.getPixels(top, 0, w, 0, row, w, 1);
            bmp.getPixels(bottom, 0, w, 0, row + 1, w, 1);
            for (int x = 0; x < w; x++) {
                y[row * w + x] = luma(top[x]);
                y[(row + 1) * w + x] = luma(bottom[x]);
                if ((x & 1) == 0) {
                    int c = top[x], r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
                    int k = row / 2 * (w / 2) + x / 2;
                    u[k] = (byte) (((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128);
                    v[k] = (byte) (((112 * r - 94 * g - 18 * b + 128) >> 8) + 128);
                }
            }
        }
    }

    private static byte luma(int c) {
        return (byte) (((66 * ((c >> 16) & 255) + 129 * ((c >> 8) & 255) + 25 * (c & 255) + 128) >> 8) + 16);
    }

    private static void fill(Image.Plane plane, byte[] src, int width, int height) {
        ByteBuffer b = plane.getBuffer();
        int row = plane.getRowStride(), step = plane.getPixelStride();
        for (int j = 0; j < height; j++) {
            if (step == 1) {
                b.position(j * row);
                b.put(src, j * width, width);
            } else {
                for (int i = 0; i < width; i++) b.put(j * row + i * step, src[j * width + i]);
            }
        }
    }

    private void drainVideo(boolean toEnd) {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long limit = System.currentTimeMillis() + 15000;
        while (true) {
            int i = video.dequeueOutputBuffer(info, toEnd ? 10000 : 0);
            if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                videoTrack = muxer.addTrack(video.getOutputFormat());
                audioTrack = muxer.addTrack(soundFormat);
                muxer.start();
            } else if (i >= 0) {
                if (info.size > 0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                    ByteBuffer b = video.getOutputBuffer(i);
                    b.position(info.offset);
                    b.limit(info.offset + info.size);
                    muxer.writeSampleData(videoTrack, b, info);
                }
                video.releaseOutputBuffer(i, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
            } else if (i == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!toEnd) return;
                if (System.currentTimeMillis() > limit) throw new IllegalStateException("video encoder stopped");
            }
        }
    }

    void finish() {
        long limit = System.currentTimeMillis() + 15000;
        int i;
        while ((i = video.dequeueInputBuffer(10000)) < 0) {
            drainVideo(false);
            if (System.currentTimeMillis() > limit) throw new IllegalStateException("video encoder stopped");
        }
        video.queueInputBuffer(i, 0, 0, frames * 1000000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
        drainVideo(true);
        for (int k = 0; k < sound.size(); k++) {
            muxer.writeSampleData(audioTrack, ByteBuffer.wrap(sound.get(k)), soundInfo.get(k));
        }
        muxer.stop();
        close();
    }

    void close() {
        if (closed) return;
        closed = true;
        try { video.release(); } catch (Exception ignored) { }
        try { audio.release(); } catch (Exception ignored) { }
        try { muxer.release(); } catch (Exception ignored) { }
    }
}
