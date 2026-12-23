import Foundation
import UIKit
import GameKit
import Capacitor

/// The screen of the app. It is the normal Capacitor screen, plus the Game Center connection below.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GameCenterPlugin())
    }
}

/// Lets the game sign in to Game Center, send a score and read a list.
@objc(GameCenterPlugin)
public class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GameCenterPlugin"
    public let jsName = "GameCenter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "submit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise)
    ]
    private var started = false
    private var waiting: CAPPluginCall?

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.started {
                call.resolve(self.status())
                return
            }
            self.started = true
            self.waiting = call
            // No Game Center button and no highlights on top of the game.
            GKAccessPoint.shared.showHighlights = false
            GKAccessPoint.shared.isActive = false
            GKLocalPlayer.local.authenticateHandler = { [weak self] viewController, error in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    if let viewController = viewController {
                        self.bridge?.viewController?.present(viewController, animated: true, completion: nil)
                        return
                    }
                    if let error = error {
                        CAPLog.print("bamdoku: game center: \(error.localizedDescription)")
                    }
                    self.notifyListeners("state", data: self.status())
                    self.waiting?.resolve(self.status())
                    self.waiting = nil
                }
            }
        }
    }

    private func status() -> [String: Any] {
        let isOn = GKLocalPlayer.local.isAuthenticated
        return ["on": isOn, "name": isOn ? GKLocalPlayer.local.alias : ""]
    }

    /// Opens one of Apple's own pages: your friends, or adding a friend.
    @objc func show(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard GKLocalPlayer.local.isAuthenticated else {
                call.reject("signed out")
                return
            }
            if call.getString("page") == "add", #available(iOS 26.0, *) {
                GKAccessPoint.shared.triggerForFriending(handler: nil)
            } else {
                GKAccessPoint.shared.trigger(state: .localPlayerFriendsList) { }
            }
            call.resolve()
        }
    }

    /// Sends a score, but only when the list that is open now is the one the score was won in.
    @objc func submit(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let score = call.getInt("score") else {
            call.reject("missing")
            return
        }
        let context = call.getInt("context") ?? 0
        let start = call.getDouble("start") ?? 0
        guard GKLocalPlayer.local.isAuthenticated else {
            call.reject("signed out")
            return
        }
        GKLeaderboard.loadLeaderboards(IDs: [id]) { boards, error in
            guard let board = boards?.first else {
                call.reject(error?.localizedDescription ?? "no list")
                return
            }
            let opened = (board.startDate?.timeIntervalSince1970 ?? 0) * 1000
            if abs(opened - start) > 120000 {
                call.resolve(["sent": false])
                return
            }
            board.submitScore(score, context: context, player: GKLocalPlayer.local) { error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["sent": true])
                }
            }
        }
    }

    /// The best 50 of a list. With "previous" it is the list that ended last.
    @objc func load(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("missing")
            return
        }
        let previous = call.getBool("previous") ?? false
        let scope: GKLeaderboard.PlayerScope = (call.getBool("friends") ?? false) ? .friendsOnly : .global
        guard GKLocalPlayer.local.isAuthenticated else {
            call.reject("signed out")
            return
        }
        GKLeaderboard.loadLeaderboards(IDs: [id]) { boards, error in
            guard let board = boards?.first else {
                call.reject(error?.localizedDescription ?? "no list")
                return
            }
            if previous {
                board.loadPreviousOccurrence { last, error in
                    guard let last = last else {
                        call.reject(error?.localizedDescription ?? "no list before")
                        return
                    }
                    GameCenterPlugin.entries(of: last, scope: scope, for: call)
                }
            } else {
                GameCenterPlugin.entries(of: board, scope: scope, for: call)
            }
        }
    }

    private static func entries(of board: GKLeaderboard, scope: GKLeaderboard.PlayerScope, for call: CAPPluginCall) {
        board.loadEntries(for: scope, timeScope: .allTime, range: NSRange(location: 1, length: 50)) { _, entries, _, error in
            guard let entries = entries else {
                call.reject(error?.localizedDescription ?? "no scores")
                return
            }
            let me = GKLocalPlayer.local.gamePlayerID
            var rows: [[String: Any]] = []
            for entry in entries {
                rows.append([
                    "at": entry.rank,
                    "score": entry.score,
                    "context": entry.context,
                    "name": entry.player.displayName,
                    "me": entry.player.gamePlayerID == me
                ])
            }
            let start = (board.startDate?.timeIntervalSince1970 ?? 0) * 1000
            call.resolve(["start": start, "rows": rows])
        }
    }
}
