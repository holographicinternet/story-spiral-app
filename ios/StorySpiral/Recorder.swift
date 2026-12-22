import AVFoundation

/// Records one part to an .m4a file. Recording carries on if the screen locks (background audio is on).
@MainActor
final class Recorder: NSObject {
    private var recorder: AVAudioRecorder?
    private let file = FileManager.default.temporaryDirectory.appendingPathComponent("part.m4a")

    func ready() async throws {
        guard await AVAudioApplication.requestRecordPermission() else { throw Trouble("The microphone is off.") }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
        try session.setActive(true)
    }
    func start(max: Double) throws {
        try? FileManager.default.removeItem(at: file)
        let r = try AVAudioRecorder(url: file, settings: [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC), AVSampleRateKey: 44_100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 96_000,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue])
        guard r.record(forDuration: max) else { throw Trouble("The recording couldn’t start. Try again.") }
        recorder = r
    }
    func stop() throws -> (data: Data, duration: Double) {
        guard let r = recorder else { throw Trouble("There’s no recording.") }
        r.stop(); recorder = nil; release()
        // measured from the file, so it's right even if a phone call ended the recording early
        let audio = try AVAudioFile(forReading: file)
        let duration = Double(audio.length) / audio.fileFormat.sampleRate
        let data = try Data(contentsOf: file)
        try? FileManager.default.removeItem(at: file)
        return (data, duration)
    }
    func cancel() {
        recorder?.stop(); recorder = nil
        try? FileManager.default.removeItem(at: file)
        release()
    }
    private func release() { try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default) }
}
