import AVFoundation
import CoreMedia
import Speech

/// Writes out a recording on the phone itself with Apple's speech model. Nothing is sent anywhere.
/// The first time, iOS downloads the model for the phone's language.
enum Transcriber {
    static func words(in data: Data, named name: String) async throws -> [String: Any] {
        guard SpeechTranscriber.isAvailable, let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale.current) else {
            throw Trouble("This iPhone can’t write out speech in your language yet.")
        }
        let ext = (name as NSString).pathExtension
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext.isEmpty ? "m4a" : ext)
        try data.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }

        let transcriber = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [], attributeOptions: [.audioTimeRange])
        if let install = try await AssetInventory.assetInstallationRequest(supporting: [transcriber]) { try await install.downloadAndInstall() }

        // Each finished phrase comes with its place in the recording, so tapping a word plays from there.
        let gather = Task { () throws -> [(text: String, start: Double, length: Double)] in
            var phrases: [(text: String, start: Double, length: Double)] = []
            for try await result in transcriber.results where result.isFinal {
                let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                if !text.isEmpty { phrases.append((text, result.range.start.seconds, result.range.duration.seconds)) }
            }
            return phrases
        }
        let analyzer = SpeechAnalyzer(modules: [transcriber])
        do {
            if let end = try await analyzer.analyzeSequence(from: AVAudioFile(forReading: file)) { try await analyzer.finalizeAndFinish(through: end) }
            else { await analyzer.cancelAndFinishNow() }
        } catch { gather.cancel(); throw error }

        let phrases = try await gather.value, tidy = { (n: Double) in n.isFinite ? (n * 100).rounded() / 100 : 0 }
        return ["text": phrases.map(\.text).joined(separator: " "),
                "segments": phrases.map { ["t": tidy($0.start), "d": tidy($0.length), "text": $0.text] as [String: Any] }]
    }
}
