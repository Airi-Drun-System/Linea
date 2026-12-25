// Native preview-only PCM waveform. No filesystem or network access.
const BINS: usize = 200;
const MAX_BYTES: usize = 2 * 1024 * 1024;

// Wire format: 200 consecutive groups; each starts with a little-endian u32
// count, followed by that many little-endian f32 samples. Counts are checked.
pub fn waveform(data: &[u8]) -> Option<[f64; BINS]> {
    if data.len() > MAX_BYTES || data.len() < BINS * 4 { return None; }
    let mut at = 0usize;
    let mut result = [0.0f64; BINS];
    for bin in result.iter_mut() {
        let n = u32::from_le_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?) as usize;
        at += 4;
        let end = at.checked_add(n.checked_mul(4)?)?;
        let mut sum = 0.0;
        for bytes in data.get(at..end)?.chunks_exact(4) {
            let sample = f32::from_le_bytes(bytes.try_into().ok()?) as f64;
            if !sample.is_finite() { return None; }
            sum += sample * sample;
        }
        if n != 0 { *bin = (sum / n as f64).sqrt(); }
        at = end;
    }
    if at != data.len() { return None; }
    let max = result.iter().copied().fold(0.0, f64::max);
    if max > 0.0 {
        for value in result.iter_mut() { *value = (*value / max * 100.0).round() / 100.0; }
    }
    Some(result)
}

#[cfg(any(target_os = "android", feature = "jni-host-test"))]
#[no_mangle]
pub extern "system" fn Java_com_vegasdev_linea_RustAudioCore_nativeWaveform(
    env: jni::JNIEnv, _class: jni::objects::JClass, input: jni::objects::JByteArray
) -> jni::sys::jdoubleArray {
    use std::ptr::null_mut;
    let Ok(len) = env.get_array_length(&input) else { return null_mut(); };
    if len < 0 || len as usize > MAX_BYTES { return null_mut(); }
    let Ok(bytes) = env.convert_byte_array(input) else { return null_mut(); };
    let Some(peaks) = waveform(&bytes) else { return null_mut(); };
    let Ok(out) = env.new_double_array(BINS as i32) else { return null_mut(); };
    if env.set_double_array_region(&out, 0, &peaks).is_err() { return null_mut(); }
    out.into_raw()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn encode(groups: &[Vec<f32>; BINS]) -> Vec<u8> {
        let mut out = Vec::new();
        for group in groups {
            out.extend_from_slice(&(group.len() as u32).to_le_bytes());
            for sample in group { out.extend_from_slice(&sample.to_le_bytes()); }
        }
        out
    }
    #[test] fn silence() { assert_eq!(waveform(&encode(&std::array::from_fn(|_| vec![0.; 8]))), Some([0.; BINS])); }
    #[test] fn normalized_rms() {
        let mut groups = std::array::from_fn(|_| Vec::new());
        groups[0] = vec![1., -1.]; groups[1] = vec![0.5, -0.5]; groups[2] = vec![1., 0.];
        let result = waveform(&encode(&groups)).unwrap();
        assert_eq!((result[0], result[1], result[2], result[3]), (1., 0.5, 0.71, 0.));
    }
    #[test] fn reject_bad_input() {
        let mut bytes = encode(&std::array::from_fn(|_| vec![1.]));
        for end in 0..bytes.len() { assert!(waveform(&bytes[..end]).is_none()); }
        bytes.push(0); assert!(waveform(&bytes).is_none());
        bytes[..4].copy_from_slice(&u32::MAX.to_le_bytes()); assert!(waveform(&bytes).is_none());
        assert!(waveform(&vec![0; MAX_BYTES+1]).is_none());
    }
    #[test] fn reject_nonfinite() {
        let mut groups = std::array::from_fn(|_| Vec::new());
        groups[0] = vec![f32::NAN]; assert!(waveform(&encode(&groups)).is_none());
        groups[0] = vec![f32::INFINITY]; assert!(waveform(&encode(&groups)).is_none());
    }
}
