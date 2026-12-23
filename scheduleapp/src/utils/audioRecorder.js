import { Audio } from 'expo-av';

let recordingInstance = null;
let soundInstance = null;

export const startRecording = async () => {
  try {
    const { granted } = await Audio.requestPermissionsAsync();
    if (!granted) throw new Error('마이크 권한이 필요합니다.');

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
    });

    const { recording } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    );
    recordingInstance = recording;
    return true;
  } catch (e) {
    console.warn('startRecording failed', e?.message);
    throw e;
  }
};

export const stopRecording = async () => {
  if (!recordingInstance) return null;
  try {
    await recordingInstance.stopAndUnloadAsync();
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    const uri = recordingInstance.getURI();
    recordingInstance = null;
    return uri;
  } catch (e) {
    console.warn('stopRecording failed', e?.message);
    recordingInstance = null;
    return null;
  }
};

export const playAudio = async (uri, onFinish) => {
  try {
    await stopAudio();
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
    });
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: true }
    );
    soundInstance = sound;
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.didJustFinish) {
        sound.unloadAsync();
        soundInstance = null;
        if (onFinish) onFinish();
      }
    });
  } catch (e) {
    console.warn('playAudio failed', e?.message);
    throw e;
  }
};

export const stopAudio = async () => {
  if (!soundInstance) return;
  try {
    await soundInstance.stopAsync();
    await soundInstance.unloadAsync();
  } catch (_) {}
  soundInstance = null;
};

export const isRecording = () => recordingInstance !== null;
export const isPlaying = () => soundInstance !== null;
