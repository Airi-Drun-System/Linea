package com.vegasdev.linea;

// Optional native core. Missing ABI or library never prevents the existing player starting.
final class RustAudioCore {
    static final boolean AVAILABLE;
    static {
        boolean loaded;
        try { System.loadLibrary("linea_rust_core"); loaded = true; }
        catch (LinkageError | SecurityException ex) { loaded = false; }
        AVAILABLE = loaded;
    }
    private static native double[] nativeWaveform(byte[] data);
    static double[] waveform(byte[] data) {
        if (!AVAILABLE || data == null || data.length > 2 * 1024 * 1024) return null;
        try { return nativeWaveform(data); }
        catch (LinkageError | RuntimeException ex) { return null; }
    }
}
