import UIKit
import Capacitor
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    private var audioSessionGuard: Timer?

    // The WebView's default audio session follows the ring/silent switch, which leaves an
    // ear training app silent in silent mode. `.playback` opts out of the switch, and the
    // session has to be activated as well or the WebView's own configuration keeps
    // winning. Activating means opening the app stops whatever else was playing, which is
    // the intended trade for an app whose whole purpose is listening to pitches.
    //
    // Applying this once is not enough: WebKit reconfigures the session for itself when
    // the page's AudioContext starts, which happens after launch and after every
    // activation, so the category has to be re-asserted while the app is in front. See
    // `startAudioSessionGuard`.
    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
        } catch {
            print("[audio] failed to configure session: \(error)")
        }
    }

    // Re-applies the category whenever something else has changed it. The check is a cheap
    // property read; setCategory only runs when the value actually drifted.
    private func enforcePlaybackCategory() {
        let session = AVAudioSession.sharedInstance()
        guard session.category != .playback else {
            return
        }
        print("[audio] category drifted to \(session.category.rawValue) — reapplying .playback")
        configureAudioSession()
    }

    private func startAudioSessionGuard() {
        audioSessionGuard?.invalidate()
        audioSessionGuard = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            self?.enforcePlaybackCategory()
        }
    }

    private func stopAudioSessionGuard() {
        audioSessionGuard?.invalidate()
        audioSessionGuard = nil
    }

    // `.playback` is not mixable, so another app starting audio interrupts this one and
    // iOS hands the session back only when asked. Without this the WebView's
    // AudioContext stays parked and the app is silent after the user returns.
    @objc private func handleAudioSessionInterruption(_ notification: Notification) {
        guard
            let info = notification.userInfo,
            let rawType = info[AVAudioSessionInterruptionTypeKey] as? UInt,
            AVAudioSession.InterruptionType(rawValue: rawType) == .ended
        else {
            return
        }

        configureAudioSession()
    }

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        configureAudioSession()
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleAudioSessionInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance()
        )
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
        stopAudioSessionGuard()
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
        configureAudioSession()
        startAudioSessionGuard()
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
