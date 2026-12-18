// OpenBot for iOS: native shell around the shared web UI.
// Offline: runs a GGUF model on-device with llama.cpp (Metal), speech-to-text and text-to-speech on-device.
// Online: the web UI connects to the OpenBot hub on your PC so bots can use the PC / VMs / Chrome / Meet.
import SwiftUI
import WebKit
import Speech
import AVFoundation
import UserNotifications
import UIKit

@main
struct OpenBotApp: App {
    var body: some Scene { WindowGroup { WebHost().ignoresSafeArea() } }
}

struct WebHost: UIViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }
    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(context.coordinator, name: "ob")
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.isOpaque = false
        wv.backgroundColor = UIColor(red: 0.957, green: 0.961, blue: 0.969, alpha: 1)
        wv.scrollView.contentInsetAdjustmentBehavior = .never
        wv.scrollView.bounces = false
        if #available(iOS 16.4, *) { wv.isInspectable = true }
        context.coordinator.web = wv
        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") {
            wv.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        return wv
    }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

extension LlamaContext {
    func ob_setMaxLen(_ n: Int32) { n_len = n }
    func ob_reset() { is_done = false }
}

final class Bridge: NSObject, WKScriptMessageHandler, AVSpeechSynthesizerDelegate {
    weak var web: WKWebView?
    var llama: LlamaContext?
    var loadedName: String?
    var stopFlags = Set<Int>()
    let synth = AVSpeechSynthesizer()
    var ttsReply: Int?
    // speech recognition
    let audio = AVAudioEngine()
    var recReq: SFSpeechAudioBufferRecognitionRequest?
    var recTask: SFSpeechRecognitionTask?
    var sttReply: Int?
    var sttLast = ""
    var sttTimer: Timer?
    var level: Float = 0

    override init() { super.init(); synth.delegate = self }

    var modelsDir: URL {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("models")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    // ---- JS <-> native ----
    func send(_ js: String) { DispatchQueue.main.async { self.web?.evaluateJavaScript(js, completionHandler: nil) } }
    func json(_ v: Any) -> String {
        if let d = try? JSONSerialization.data(withJSONObject: ["v": v]), let s = String(data: d, encoding: .utf8) { return s }
        return "{\"v\":null}"
    }
    func reply(_ id: Int, _ v: Any) { send("OBNative._reply(\(id), \(json(v)).v, null)") }
    func fail(_ id: Int, _ e: String) { send("OBNative._reply(\(id), null, \(json(e)).v)") }
    func emit(_ ev: String, _ v: Any) { send("OBNative._emit(\(json(ev)).v, \(json(v)).v)") }

    func userContentController(_ uc: WKUserContentController, didReceive msg: WKScriptMessage) {
        guard let b = msg.body as? [String: Any], let op = b["op"] as? String else { return }
        let id = b["id"] as? Int ?? 0
        let a = b["args"] as? [String: Any] ?? [:]
        switch op {
        case "models": reply(id, listModels())
        case "deleteModel":
            if let n = a["name"] as? String { try? FileManager.default.removeItem(at: modelsDir.appendingPathComponent(n)) }
            if (a["name"] as? String) == loadedName { llama = nil; loadedName = nil }
            reply(id, true)
        case "download": download(id, a)
        case "load": load(id, a)
        case "generate": generate(id, a)
        case "stop": if let g = a["gen"] as? Int { stopFlags.insert(g) }; reply(id, true)
        case "listen": listen(id)
        case "stopListening": finishListening()
        case "level": reply(id, level)
        case "speak": speak(id, a)
        case "stopSpeaking": synth.stopSpeaking(at: .immediate); reply(id, true)
        case "notify": notify(a); reply(id, true)
        case "haptic": UIImpactFeedbackGenerator(style: .light).impactOccurred(); reply(id, true)
        case "http": http(id, a)
        case "openURL": if let s = a["url"] as? String, let u = URL(string: s) { DispatchQueue.main.async { UIApplication.shared.open(u) } }; reply(id, true)
        default: fail(id, "unknown op \(op)")
        }
    }

    // ---- models ----
    func listModels() -> [[String: Any]] {
        let files = (try? FileManager.default.contentsOfDirectory(at: modelsDir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.filter { $0.pathExtension.lowercased() == "gguf" }.map { u in
            let size = (try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            return ["name": u.lastPathComponent, "size": size, "loaded": u.lastPathComponent == loadedName]
        }
    }
    var downloads: [Int: (URLSessionDownloadTask, Timer)] = [:]
    func download(_ id: Int, _ a: [String: Any]) {
        guard let s = a["url"] as? String, let url = URL(string: s), let name = a["name"] as? String else { return fail(id, "bad url") }
        let dest = modelsDir.appendingPathComponent(name)
        let task = URLSession.shared.downloadTask(with: url) { tmp, resp, err in
            DispatchQueue.main.async { self.downloads[id]?.1.invalidate(); self.downloads[id] = nil }
            if let err = err { return self.fail(id, err.localizedDescription) }
            if let http = resp as? HTTPURLResponse, http.statusCode >= 400 { return self.fail(id, "HTTP \(http.statusCode)") }
            guard let tmp = tmp else { return self.fail(id, "no file") }
            try? FileManager.default.removeItem(at: dest)
            do { try FileManager.default.moveItem(at: tmp, to: dest); self.reply(id, name) } catch { self.fail(id, error.localizedDescription) }
        }
        let t = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in self.emit("download", ["name": name, "progress": task.progress.fractionCompleted]) }
        downloads[id] = (task, t)
        task.resume()
    }
    func load(_ id: Int, _ a: [String: Any]) {
        guard let name = a["name"] as? String else { return fail(id, "no name") }
        if name == loadedName, llama != nil { return reply(id, name) }
        let path = modelsDir.appendingPathComponent(name).path
        Task.detached {
            do {
                self.llama = nil
                let ctx = try LlamaContext.create_context(path: path)
                self.llama = ctx; self.loadedName = name
                self.reply(id, name)
            } catch { self.fail(id, "Could not load \(name): \(error)") }
        }
    }
    func generate(_ id: Int, _ a: [String: Any]) {
        guard let ctx = llama else { return fail(id, "No on-device model loaded. Pick one in Settings → On-device model.") }
        let prompt = a["prompt"] as? String ?? ""
        let maxTok = Int32(a["maxTokens"] as? Int ?? 700)
        Task.detached {
            await ctx.clear()
            await ctx.ob_reset()
            await ctx.ob_setMaxLen(8100)
            await ctx.completion_init(text: prompt)
            var n = 0
            while !(await ctx.is_done) {
                if self.stopFlags.contains(id) { break }
                let piece = await ctx.completion_loop()
                if !piece.isEmpty { self.emit("token", ["gen": id, "text": piece]) }
                n += 1
                if n >= Int(maxTok) { break }
            }
            self.stopFlags.remove(id)
            self.reply(id, true)
        }
    }

    // ---- web fetch for search / read_page (no CORS limits natively) ----
    func http(_ id: Int, _ a: [String: Any]) {
        guard let s = a["url"] as? String, let url = URL(string: s), url.scheme == "https" || url.scheme == "http" else { return fail(id, "bad url") }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", forHTTPHeaderField: "User-Agent")
        req.setValue("en-GB,en;q=0.9", forHTTPHeaderField: "Accept-Language")
        URLSession.shared.dataTask(with: req) { data, resp, err in
            if let err = err { return self.fail(id, err.localizedDescription) }
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            let d = data ?? Data()
            let text = String(data: d.prefix(2_000_000), encoding: .utf8) ?? String(decoding: d.prefix(2_000_000), as: UTF8.self)
            self.reply(id, ["status": status, "text": text])
        }.resume()
    }

    // ---- speech to text (on-device) ----
    func listen(_ id: Int) {
        SFSpeechRecognizer.requestAuthorization { st in
            guard st == .authorized else { return self.fail(id, "Speech recognition not allowed (Settings → OpenBot).") }
            AVAudioSession.sharedInstance().requestRecordPermission { ok in
                guard ok else { return self.fail(id, "Microphone not allowed (Settings → OpenBot).") }
                DispatchQueue.main.async { self.startRec(id) }
            }
        }
    }
    func startRec(_ id: Int) {
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: "en-US")), rec.isAvailable else { return fail(id, "Speech recognizer unavailable") }
        finishListening(silent: true)
        sttReply = id; sttLast = ""
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetooth])
        try? s.setActive(true, options: .notifyOthersOnDeactivation)
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        recReq = req
        let input = audio.inputNode
        let fmt = input.outputFormat(forBus: 0)
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: fmt) { buf, _ in
            req.append(buf)
            if let ch = buf.floatChannelData?[0] {
                var sum: Float = 0; let n = Int(buf.frameLength)
                for i in 0..<n { sum += ch[i] * ch[i] }
                self.level = n > 0 ? sqrt(sum / Float(n)) : 0
            }
        }
        audio.prepare()
        do { try audio.start() } catch { return fail(id, "Mic error: \(error.localizedDescription)") }
        recTask = rec.recognitionTask(with: req) { res, err in
            if let res = res {
                self.sttLast = res.bestTranscription.formattedString
                self.emit("partial", ["text": self.sttLast])
                DispatchQueue.main.async {
                    self.sttTimer?.invalidate()
                    self.sttTimer = Timer.scheduledTimer(withTimeInterval: 1.3, repeats: false) { _ in self.finishListening() }
                }
                if res.isFinal { self.finishListening() }
            } else if err != nil { self.finishListening() }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { if self.sttReply == id && self.sttLast.isEmpty { self.finishListening() } }
    }
    func finishListening(silent: Bool = false) {
        sttTimer?.invalidate(); sttTimer = nil
        if audio.isRunning { audio.stop(); audio.inputNode.removeTap(onBus: 0) }
        recReq?.endAudio(); recTask?.cancel(); recReq = nil; recTask = nil; level = 0
        if let id = sttReply { sttReply = nil; if !silent { reply(id, sttLast) } else { reply(id, "") } }
    }

    // ---- text to speech ----
    func speak(_ id: Int, _ a: [String: Any]) {
        let u = AVSpeechUtterance(string: a["text"] as? String ?? "")
        let voices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("en") }
        if !voices.isEmpty { u.voice = voices[(a["voice"] as? Int ?? 0) % voices.count] }
        u.rate = 0.52
        try? AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
        if let old = ttsReply { reply(old, false) }
        ttsReply = id
        synth.speak(u)
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { if let id = ttsReply { ttsReply = nil; reply(id, true) } }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { if let id = ttsReply { ttsReply = nil; reply(id, false) } }

    // ---- notifications ----
    func notify(_ a: [String: Any]) {
        let c = UNMutableNotificationContent()
        c.title = a["title"] as? String ?? "OpenBot"; c.body = a["body"] as? String ?? ""; c.sound = .default
        var trigger: UNNotificationTrigger? = nil
        if let at = a["at"] as? Double { let dt = at / 1000 - Date().timeIntervalSince1970; if dt > 1 { trigger = UNTimeIntervalNotificationTrigger(timeInterval: dt, repeats: false) } }
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: (a["id"] as? String) ?? UUID().uuidString, content: c, trigger: trigger))
    }
}
